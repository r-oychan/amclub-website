/**
 * Sync orchestrator. Walks page entries (or single-type singletons), renders
 * them to markdown, pushes to ElevenLabs KB, attaches to the agent, and
 * tracks state in the elevenlabs-doc collection so subsequent runs can skip
 * unchanged entries via a hash-based delta check.
 */

import crypto from 'node:crypto';
import * as client from './client';
import {
  PLUGIN_ID,
  SYNC_LOG_UID,
  getEffectiveAllowList,
  getPluginConfig,
  getResolvedAgentId,
  getSiteUrl,
  isFileExcluded,
  readRuntimeSettings,
} from '../utils';
import { buildDeepPopulate } from './populate';
import { renderEntryMarkdown, slugifyAnchor } from './markdown';
import { harvestFiles, type HarvestedFile } from './harvest';
import { ELEVENLABS_MAX_FILE_BYTES, extractPdfText, isPdf } from './pdf-text';

type Strapi = {
  contentTypes: Record<string, { kind?: 'singleType' | 'collectionType'; info?: { singularName?: string } }>;
  components: Record<string, unknown>;
  documents: (uid: string) => {
    findFirst: (opts?: { populate?: unknown; status?: string }) => Promise<unknown>;
    findOne: (opts: { documentId: string; populate?: unknown; status?: string }) => Promise<unknown>;
    findMany: (opts?: { populate?: unknown; status?: string; limit?: number; start?: number }) => Promise<unknown[]>;
  };
  db: { query: (uid: string) => DbQuery };
  log: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
  plugin: (id: string) => { config: <T>(key?: string) => T };
  store: (opts: { type: string; name: string }) => {
    get: (opts: { key: string }) => Promise<unknown>;
    set: (opts: { key: string; value: unknown }) => Promise<unknown>;
  };
};

interface DbQuery {
  findOne: (opts: { where: Record<string, unknown> }) => Promise<unknown>;
  findMany: (opts?: { where?: Record<string, unknown>; limit?: number; start?: number }) => Promise<unknown[]>;
  create: (opts: { data: Record<string, unknown> }) => Promise<unknown>;
  update: (opts: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<unknown>;
  delete: (opts: { where: Record<string, unknown> }) => Promise<unknown>;
  count: (opts?: { where?: Record<string, unknown> }) => Promise<number>;
}

interface SyncLogRow {
  id: number;
  sourceKind: 'page-entry' | 'media-file';
  contentType: string | null;
  entryId: number | null;
  mediaFileId: number | null;
  ownerContentType: string | null;
  ownerEntryId: number | null;
  elDocType: 'text' | 'file';
  elDocumentId: string;
  documentName: string;
  contentHash: string | null;
  syncedAt: string;
}

export interface SyncResult {
  documentName: string;
  status: 'created' | 'updated' | 'skipped' | 'deleted' | 'error';
  documentId?: string;
  error?: string;
}

// ── Helpers ──────────────────────────────────────────────────────────

function sha256(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function docPrefix(strapi: Strapi): string {
  return getPluginConfig(strapi as never).docNamePrefix;
}

function buildDocName(strapi: Strapi, uid: string, entry: Record<string, unknown> | null): string {
  const short = uid.replace(/^api::/, '').split('.')[0];
  const prefix = docPrefix(strapi);
  if (!entry) return `${prefix}${short}`;
  // Slugless entries (singletons, committee members, …) key on documentId,
  // which is stable across publishes. entry.id is the published ROW id and
  // changes on every publish — using it duplicated the doc each time the
  // entry was republished, and the stale generations stayed attached and
  // indexed until they exhausted the account's RAG quota.
  const slug = (entry.slug as string | undefined) ?? (entry.documentId as string | undefined) ?? `id-${entry.id}`;
  return `${prefix}${short}:${slug}`;
}

function isSingleType(strapi: Strapi, uid: string): boolean {
  return strapi.contentTypes[uid]?.kind === 'singleType';
}

async function getLogRowByName(strapi: Strapi, documentName: string): Promise<SyncLogRow | null> {
  const row = (await strapi.db.query(SYNC_LOG_UID).findOne({ where: { documentName } })) as SyncLogRow | null;
  return row ?? null;
}

async function deleteLogRow(strapi: Strapi, id: number): Promise<void> {
  await strapi.db.query(SYNC_LOG_UID).delete({ where: { id } });
}

async function upsertLogRow(strapi: Strapi, data: Omit<SyncLogRow, 'id'>): Promise<void> {
  const existing = await getLogRowByName(strapi, data.documentName);
  if (existing) {
    await strapi.db.query(SYNC_LOG_UID).update({ where: { id: existing.id }, data });
  } else {
    await strapi.db.query(SYNC_LOG_UID).create({ data });
  }
}

// ── Agent attachment ─────────────────────────────────────────────────

export async function refreshAgentKnowledgeBase(strapi: Strapi): Promise<void> {
  const agentId = getResolvedAgentId(strapi as never);
  if (!agentId) {
    strapi.log.warn(`[${PLUGIN_ID}] no agent id configured — skipping agent attachment`);
    return;
  }
  const allRows = (await strapi.db.query(SYNC_LOG_UID).findMany({})) as SyncLogRow[];
  const toLocator = (r: SyncLogRow): client.KnowledgeBaseLocator => ({
    id: r.elDocumentId,
    name: r.documentName,
    type: r.elDocType,
    usage_mode: 'auto',
  });
  let locators = allRows.map(toLocator);
  // Docs attached to the agent outside this plugin (no doc-name prefix, e.g.
  // the master FAQ repository) are not in the sync log — carry them over so
  // a sync doesn't silently detach them.
  const manual = await listManualAttachments(strapi, agentId, locators);
  try {
    await client.setAgentKnowledgeBase(strapi as never, agentId, [...manual, ...locators]);
  } catch (err) {
    // A single dead document id makes the whole PATCH 404. Verify each row
    // with a direct GET (authoritative — never the lagging search index),
    // drop rows whose doc is truly gone, and retry once with the survivors.
    strapi.log.warn(
      `[${PLUGIN_ID}] agent attach failed (${(err as Error).message.slice(0, 120)}) — validating sync-log rows`,
    );
    const alive: SyncLogRow[] = [];
    for (const r of allRows) {
      if (await client.docExists(strapi as never, r.elDocumentId)) {
        alive.push(r);
      } else {
        strapi.log.warn(
          `[${PLUGIN_ID}] dropping stale sync-log row "${r.documentName}" — remote doc ${r.elDocumentId} no longer exists`,
        );
        await deleteLogRow(strapi, r.id);
      }
    }
    locators = alive.map(toLocator);
    await client.setAgentKnowledgeBase(strapi as never, agentId, [...manual, ...locators]);
  }
  strapi.log.info(
    `[${PLUGIN_ID}] agent ${agentId} now references ${locators.length} synced + ${manual.length} manual doc(s)`,
  );
}

async function listManualAttachments(
  strapi: Strapi,
  agentId: string,
  synced: client.KnowledgeBaseLocator[],
): Promise<client.KnowledgeBaseLocator[]> {
  const prefix = docPrefix(strapi);
  const agent = await client.getAgent(strapi as never, agentId);
  const attached = agent.conversation_config?.agent?.prompt?.knowledge_base ?? [];
  return attached.filter((d) => !d.name.startsWith(prefix) && !synced.some((l) => l.id === d.id));
}

// ── Single-entry sync ────────────────────────────────────────────────

/**
 * Remove an entry from the ElevenLabs KB by uid + slug. Used by the
 * content-expiry cron (cms/src/index.ts) when an event/promotion passes
 * its date — Strapi still holds the entry (URL stays alive) but the KB
 * should drop it so the chatbot stops referencing expired info.
 * Idempotent: no-op when no log row exists for the doc name.
 */
export async function unsyncEntryBySlug(
  strapi: Strapi,
  uid: string,
  slug: string,
): Promise<SyncResult> {
  const docName = buildDocName(strapi, uid, { slug, id: 0 } as unknown as Record<string, unknown>);
  const existingRow = await getLogRowByName(strapi, docName);

  // Harvested media docs (menus, posters) belong to the expired entry and
  // must expire with it — otherwise the PDF outlives the event in the KB.
  const fileRows = (await strapi.db.query(SYNC_LOG_UID).findMany({
    where: { sourceKind: 'media-file', ownerContentType: uid },
  })) as SyncLogRow[];
  let dropped = 0;
  for (const row of fileRows) {
    if (!row.documentName.startsWith(`${docName}:file:`)) continue;
    try { await client.deleteDoc(strapi as never, row.elDocumentId); }
    catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to delete remote doc ${row.elDocumentId}: ${(err as Error).message}`); }
    await deleteLogRow(strapi, row.id);
    dropped += 1;
  }

  if (!existingRow && dropped === 0) return { documentName: docName, status: 'skipped' };

  if (existingRow) {
    try { await client.deleteDoc(strapi as never, existingRow.elDocumentId); }
    catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to delete remote doc ${existingRow.elDocumentId}: ${(err as Error).message}`); }
    await deleteLogRow(strapi, existingRow.id);
  }
  await refreshAgentKnowledgeBase(strapi);
  return { documentName: docName, status: 'deleted' };
}

export async function syncEntry(strapi: Strapi, uid: string, documentId?: string): Promise<SyncResult> {
  const allow = await getEffectiveAllowList(strapi as never);
  if (!allow.includes(uid)) {
    return { documentName: uid, status: 'error', error: `Content type not in sync allow-list: ${uid}` };
  }

  const populate = buildDeepPopulate(strapi, uid);
  let entry: Record<string, unknown> | null = null;

  if (isSingleType(strapi, uid)) {
    entry = (await strapi.documents(uid).findFirst({ populate, status: 'published' })) as Record<string, unknown> | null;
  } else if (documentId) {
    entry = (await strapi.documents(uid).findOne({ documentId, populate, status: 'published' })) as Record<string, unknown> | null;
  } else {
    return { documentName: uid, status: 'error', error: 'documentId required for collection entries' };
  }

  const docName = buildDocName(strapi, uid, entry);
  const existingRow = await getLogRowByName(strapi, docName);

  if (!entry) {
    if (existingRow) {
      try { await client.deleteDoc(strapi as never, existingRow.elDocumentId); }
      catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to delete remote doc ${existingRow.elDocumentId}: ${(err as Error).message}`); }
      await deleteLogRow(strapi, existingRow.id);
      await refreshAgentKnowledgeBase(strapi);
      return { documentName: docName, status: 'deleted' };
    }
    return { documentName: docName, status: 'skipped' };
  }

  const markdown = renderEntryMarkdown({ strapi, uid, entry, publicUrl: buildPublicUrl(strapi, uid, entry) });
  const hash = sha256(markdown);

  if (existingRow && existingRow.contentHash === hash) {
    // The page text is unchanged, but an attached file may have failed
    // before (no log row) — retry those. Synced files return early on their
    // own size/updatedAt hash, so this is cheap.
    if (await syncAttachedFiles(strapi, uid, entry)) await refreshAgentKnowledgeBase(strapi);
    return { documentName: docName, status: 'skipped', documentId: existingRow.elDocumentId };
  }

  if (existingRow) {
    try { await client.deleteDoc(strapi as never, existingRow.elDocumentId); }
    catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to delete prior doc ${existingRow.elDocumentId}: ${(err as Error).message}`); }
  }

  const created = await client.createTextDoc(strapi as never, { text: markdown, name: docName });

  await upsertLogRow(strapi, {
    sourceKind: 'page-entry',
    contentType: uid,
    entryId: (entry.id as number) ?? null,
    mediaFileId: null,
    ownerContentType: null,
    ownerEntryId: null,
    elDocType: 'text',
    elDocumentId: created.id,
    documentName: docName,
    contentHash: hash,
    syncedAt: new Date().toISOString(),
  });

  await syncAttachedFiles(strapi, uid, entry);
  await refreshAgentKnowledgeBase(strapi);
  await requestIndexSafe(strapi, created.id, docName);
  return { documentName: docName, status: existingRow ? 'updated' : 'created', documentId: created.id };
}

/**
 * Every created doc is brand-new to ElevenLabs (updates are delete +
 * recreate), so it starts unindexed and is invisible to RAG until an index
 * is requested. Fire the request right after upload; never fail the sync
 * over it — the settings-page "Build missing indexes" button is the
 * catch-up path.
 */
async function requestIndexSafe(strapi: Strapi, elDocumentId: string, docName: string): Promise<void> {
  try {
    await client.requestRagIndex(strapi as never, elDocumentId);
  } catch (err) {
    strapi.log.warn(`[${PLUGIN_ID}] rag-index request failed for ${docName}: ${(err as Error).message}`);
  }
}

/**
 * Walk every synced doc, report RAG index state, and (when build=true)
 * request indexing for any doc without a succeeded/in-progress index.
 * Backs the settings-page "Check indexes" / "Build missing indexes"
 * buttons.
 */
export async function auditRagIndexes(
  strapi: Strapi,
  build: boolean,
): Promise<{
  counts: Record<string, number>;
  unindexed: string[];
  failures: string[];
}> {
  const rows = (await strapi.db.query(SYNC_LOG_UID).findMany({})) as SyncLogRow[];
  const counts: Record<string, number> = { total: rows.length, indexed: 0, missing: 0, requested: 0, failed: 0 };
  const unindexed: string[] = [];
  const failures: string[] = [];
  for (const row of rows) {
    try {
      const indexes = await client.getRagIndex(strapi as never, row.elDocumentId);
      if (indexes.some((i) => i.status === 'succeeded')) {
        counts.indexed += 1;
        continue;
      }
      counts.missing += 1;
      unindexed.push(row.documentName);
      if (build) {
        await client.requestRagIndex(strapi as never, row.elDocumentId);
        counts.requested += 1;
      }
    } catch (err) {
      counts.failed += 1;
      failures.push(`${row.documentName}: ${(err as Error).message.slice(0, 160)}`);
    }
  }
  return { counts, unindexed, failures };
}

// ── PDF / file-doc syncing ───────────────────────────────────────────

/** Returns true when any file doc was created or removed. */
async function syncAttachedFiles(strapi: Strapi, ownerUid: string, entry: Record<string, unknown>): Promise<boolean> {
  let changed = false;
  const files = await harvestFiles(strapi as never, ownerUid, entry);
  const ownerEntryId = (entry.id as number) ?? null;
  const ownerDocName = buildDocName(strapi, ownerUid, entry);
  const fileNamesAfter = new Set<string>();
  const { excludedFilePatterns } = await readRuntimeSettings(strapi as never);

  for (const f of files) {
    // Denylisted files are skipped AND deliberately left out of
    // fileNamesAfter, so the stale-cleanup pass below removes any doc a
    // previous sync already pushed. That makes the denylist retroactive:
    // adding a pattern un-indexes the file on the next sync of its owner.
    if (isFileExcluded(f, excludedFilePatterns)) {
      strapi.log.info(`[${PLUGIN_ID}] skipping excluded file "${f.name}" (owner ${ownerDocName})`);
      continue;
    }
    try {
      const name = buildFileDocName(strapi, ownerUid, entry, f);
      fileNamesAfter.add(name);
      if (await syncOneFile(strapi, ownerUid, ownerEntryId, name, f)) changed = true;
    } catch (err) {
      strapi.log.warn(`[${PLUGIN_ID}] file ${f.name}: ${(err as Error).message}`);
    }
  }

  // Stale-file cleanup matches on the stable doc-name prefix, NOT
  // ownerEntryId — that column holds the published row id, which changes
  // on every publish, so prefix matching is what catches prior generations.
  const ownedRows = (await strapi.db.query(SYNC_LOG_UID).findMany({
    where: { sourceKind: 'media-file', ownerContentType: ownerUid },
  })) as SyncLogRow[];
  for (const row of ownedRows) {
    if (!row.documentName.startsWith(`${ownerDocName}:file:`)) continue;
    if (fileNamesAfter.has(row.documentName)) continue;
    try { await client.deleteDoc(strapi as never, row.elDocumentId); }
    catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to drop orphan ${row.elDocumentId}: ${(err as Error).message}`); }
    await deleteLogRow(strapi, row.id);
    changed = true;
  }
  return changed;
}

async function syncOneFile(
  strapi: Strapi,
  ownerUid: string,
  ownerEntryId: number | null,
  documentName: string,
  file: HarvestedFile,
): Promise<boolean> {
  const fileHash = `${file.size}:${file.updatedAt}`;
  const existing = await getLogRowByName(strapi, documentName);
  if (existing && existing.contentHash === fileHash) return false;

  if (existing) {
    try { await client.deleteDoc(strapi as never, existing.elDocumentId); }
    catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to delete prior file doc ${existing.elDocumentId}: ${(err as Error).message}`); }
  }

  const buffer = await fetchUploadBuffer(file.url);
  let created: { id: string };
  let elDocType: 'file' | 'text' = 'file';
  if (buffer.length > ELEVENLABS_MAX_FILE_BYTES) {
    // ElevenLabs rejects files over 20 MB. Image-heavy PDFs (Festive Guide,
    // 26.7 MB) still carry little text, so index that text instead.
    if (!isPdf(file)) throw new Error(`${(buffer.length / 1e6).toFixed(1)} MB exceeds ElevenLabs' 20 MB file limit`);
    const { pages, text } = await extractPdfText(buffer);
    if (!text.replace(/## Page \d+/g, '').trim()) throw new Error(`${(buffer.length / 1e6).toFixed(1)} MB PDF over the 20 MB limit has no extractable text`);
    created = await client.createTextDoc(strapi as never, {
      name: documentName,
      text: `# ${file.name}\n\nSource: ${publicFileUrl(strapi, file.url)}\n\n${text}`,
    });
    elDocType = 'text';
    strapi.log.info(`[${PLUGIN_ID}] file ${file.name}: ${(buffer.length / 1e6).toFixed(1)} MB is over the 20 MB limit, indexed ${pages} pages of extracted text instead`);
  } else {
    created = await client.createFileDoc(strapi as never, {
      file: buffer,
      filename: file.name,
      mime: file.mime,
      name: documentName,
    });
  }

  await upsertLogRow(strapi, {
    sourceKind: 'media-file',
    contentType: null,
    entryId: null,
    mediaFileId: file.id,
    ownerContentType: ownerUid,
    ownerEntryId,
    elDocType,
    elDocumentId: created.id,
    documentName,
    contentHash: fileHash,
    syncedAt: new Date().toISOString(),
  });
  await requestIndexSafe(strapi, created.id, documentName);
  return true;
}

function publicFileUrl(strapi: Strapi, url: string): string {
  return url.startsWith('http') ? url : `${getSiteUrl(strapi as never).replace(/\/$/, '')}${url}`;
}

async function fetchUploadBuffer(url: string): Promise<Buffer> {
  const absolute = url.startsWith('http') ? url : `http://localhost:${process.env.PORT ?? 1337}${url}`;
  const res = await fetch(absolute);
  if (!res.ok) throw new Error(`fetch ${absolute} → ${res.status}`);
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

function buildFileDocName(strapi: Strapi, ownerUid: string, entry: Record<string, unknown>, file: HarvestedFile): string {
  // Reuse buildDocName so the owner segment keys on slug/documentId —
  // an inline `id-${entry.id}` fallback here duplicated every attached
  // PDF on each republish (row ids change per publish).
  const baseName = file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  return `${buildDocName(strapi, ownerUid, entry)}:file:${baseName}`;
}

// Real SPA routes (frontend/src/App.tsx). The old guessed pattern
// (`/${type}/${slug}`) produced Source links to routes that don't exist —
// citation chips then navigated to a blank page.
const COLLECTION_ROUTES: Record<string, (slug: string) => string> = {
  restaurant: (s) => `/dining/${s}`,
  event: (s) => `/whats-on/${s}`,
  'news-article': (s) => `/home-sub/club-news/${s}`,
  'event-space': (s) => `/event-spaces/${s}`,
  'fitness-facility': (s) => `/fitness/${s}`,
  'kids-experience': (s) => `/kids/${s}`,
  'dining-promotion': (s) => {
    const anchor = slugifyAnchor(s);
    return anchor ? `/dining/dining-promotion#promo-${anchor}` : '/dining/dining-promotion';
  },
  'gallery-album': () => '/home-sub/gallery',
  'faq-item': (s) => {
    const anchor = slugifyAnchor(s);
    return anchor ? `/faq#${anchor}` : '/faq';
  },
  'committee-member': () => '/about',
  testimonial: () => '/home',
};
const SINGLETON_ROUTES: Record<string, string> = {
  'contact-us-page': '/home-sub/contact-us',
  'gallery-page': '/home-sub/gallery',
  'news-page': '/home-sub/news',
  'joining-fees-page': '/membership/joining-fees',
  'reciprocal-clubs-page': '/membership/reciprocal-clubs',
  'referral-page': '/membership/referal',
  'start-application-page': '/membership/start-application',
  'niche-group-membership-page': '/membership/niche-group-membership',
  'tac-connect-page': '/membership/tac-connect',
  footer: '/home',
};

function buildPublicUrl(strapi: Strapi, uid: string, entry: Record<string, unknown>): string {
  const base = getSiteUrl(strapi as never).replace(/\/$/, '');
  const slug = entry.slug as string | undefined;
  const short = uid.replace(/^api::/, '').split('.')[0];
  if (SINGLETON_ROUTES[short]) return `${base}${SINGLETON_ROUTES[short]}`;
  if (uid.endsWith('-page.' + uid.split('.').pop())) return `${base}/${short.replace(/-page$/, '')}`;
  if (short === 'faq-item') {
    const anchor = slugifyAnchor(slug || (entry.question as string | undefined));
    return anchor ? `${base}/faq#${anchor}` : `${base}/faq`;
  }
  const route = COLLECTION_ROUTES[short];
  if (route && slug) return `${base}${route(slug)}`;
  if (route) return `${base}${route('')}`;
  if (slug) return `${base}/${short}/${slug}`;
  return `${base}/${short}`;
}

// ── Bulk operations ──────────────────────────────────────────────────

export async function syncAllDelta(strapi: Strapi): Promise<SyncResult[]> {
  const allow = await getEffectiveAllowList(strapi as never);
  const results: SyncResult[] = [];
  for (const uid of allow) {
    try {
      if (isSingleType(strapi, uid)) {
        results.push(await safeSync(strapi, uid));
        continue;
      }
      // findMany is OUTSIDE safeSync — if the populate object Strapi
      // sees is rejected by query validation (most common cause of
      // "Cannot read properties of undefined (reading 'attributes')"
      // in the bulk path), the whole loop dies before any individual
      // sync runs. Wrap the per-uid block so one bad content type
      // produces an error row instead of taking the whole job down.
      const populate = buildDeepPopulate(strapi, uid);
      const entries = (await strapi.documents(uid).findMany({ populate, status: 'published' })) as Array<{
        documentId?: string;
        id?: number;
      }>;
      for (const e of entries) {
        if (!e.documentId) continue;
        results.push(await safeSync(strapi, uid, e.documentId));
      }
    } catch (err) {
      const e = err as Error;
      strapi.log.error(
        `[${PLUGIN_ID}] syncAllDelta failed for content type ${uid}: ${e.message}\n${e.stack ?? ''}`,
      );
      results.push({ documentName: uid, status: 'error', error: `findMany ${uid}: ${e.message}` });
    }
  }
  return results;
}

async function safeSync(strapi: Strapi, uid: string, documentId?: string): Promise<SyncResult> {
  try {
    return await syncEntry(strapi, uid, documentId);
  } catch (err) {
    // Log full stack to container logs so we can chase failures that the
    // admin UI only surfaces as a one-liner. The compact `error` field
    // returned in the SyncResult is what the admin sees.
    const e = err as Error;
    strapi.log.error(
      `[${PLUGIN_ID}] syncEntry failed for ${uid}${documentId ? ':' + documentId : ''}: ${e.message}\n${e.stack ?? ''}`,
    );
    return {
      documentName: `${uid}${documentId ? ':' + documentId : ''}`,
      status: 'error',
      error: e.message,
    };
  }
}

export async function clearAll(strapi: Strapi): Promise<{ deleted: number }> {
  const prefix = docPrefix(strapi);
  const remote = await client.listDocsByPrefix(strapi as never, prefix);
  let deleted = 0;
  for (const doc of remote) {
    try { await client.deleteDoc(strapi as never, doc.id); deleted += 1; }
    catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to delete ${doc.id}: ${(err as Error).message}`); }
  }
  const rows = (await strapi.db.query(SYNC_LOG_UID).findMany({})) as Array<{ id: number }>;
  for (const r of rows) await deleteLogRow(strapi, r.id);
  const agentId = getResolvedAgentId(strapi as never);
  if (agentId) {
    try {
      const manual = await listManualAttachments(strapi, agentId, []);
      await client.setAgentKnowledgeBase(strapi as never, agentId, manual);
    } catch (err) { strapi.log.warn(`[${PLUGIN_ID}] failed to clear agent KB: ${(err as Error).message}`); }
  }
  return { deleted };
}

export async function syncAllFull(strapi: Strapi): Promise<SyncResult[]> {
  await clearAll(strapi);
  return syncAllDelta(strapi);
}
