#!/usr/bin/env node
// Pre-deploy CMS data sync & placeholder cleanup for authoritative empty CMS sections:
//   1. Seeds the remaining unseeded live fields that previously relied on subpages.ts:
//      - event-spaces/bowling-alley  → operatingHoursSections + capacity
//      - event-spaces/thinkspace     → operatingHoursSections (from legacy `hours`)
//      - event-spaces/meeting-rooms  → operatingHoursSections (from legacy `hours`)
//   2. Seeds detail biography/lists onto aquatics-coaches (greg, zack, hariz, abdul, rodel):
//      - bioHtml, expertise, qualifications (leaves shortBio untouched so /fitness/aquatics
//        avatar grid cards stay compact).
//   3. Removes dummy empty-answer PLACEHOLDER_FAQ entries from:
//      - kids-experiences/the-quad-studios
//      - fitness-facilities/bowling-alley
//      (only when every FAQ item has an empty answer, so real editor content is never overwritten).
//
// SET-ONLY-IF-EMPTY for parts 1 & 2; idempotent and safe to re-run.
//
// Usage:
//   node --experimental-strip-types scripts/patch-2026-12-30-cms-authoritative-cleanup.mjs --env=uat [--dry-run]
//   node --experimental-strip-types scripts/patch-2026-12-30-cms-authoritative-cleanup.mjs --env=prod [--dry-run]

import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initEnv, api, findOneBySlug, isDryRun } from './seed-helpers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DRY = isDryRun();
const ctx = initEnv();

const { eventSpacesSubpages } = await import(join(ROOT, 'frontend/src/data/subpages.ts'));
const { coaches } = await import(join(ROOT, 'frontend/src/data/coaches.ts'));

const eventSpacesBySlug = Object.fromEntries(eventSpacesSubpages.map((s) => [s.slug, s]));

function parseLegacyDailyHours(hours) {
  if (!hours) return null;
  const m = String(hours).trim().match(/^(Daily)\s+(.+)$/i);
  if (m) {
    return [{ title: 'Opening Hours', rows: [{ dayRange: m[1], time: m[2].trim() }] }];
  }
  return [
    {
      title: 'Opening Hours',
      rows: String(hours)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((time) => ({ dayRange: '', time })),
    },
  ];
}

function hasAnswerBlocksText(answerBlocks) {
  if (!Array.isArray(answerBlocks) || answerBlocks.length === 0) return false;
  const walk = (node) => {
    if (!node || typeof node !== 'object') return false;
    if (typeof node.text === 'string' && node.text.trim().length > 0) return true;
    if (Array.isArray(node.children)) return node.children.some(walk);
    return false;
  };
  return answerBlocks.some(walk);
}

async function warmUp() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${ctx.BASE}/health`, { signal: AbortSignal.timeout(30000) });
      if (res.ok) return;
    } catch (err) {
      if (attempt === 3) throw err;
    }
  }
}

async function seedEventSpaces() {
  console.log('\n── 1. Event Spaces unseeded operatingHoursSections / capacity ──');
  for (const slug of ['bowling-alley', 'thinkspace', 'meeting-rooms']) {
    const sp = eventSpacesBySlug[slug];
    if (!sp) {
      console.log(`  ! ${slug} not in eventSpacesSubpages`);
      continue;
    }
    const existing = await findOneBySlug(ctx, 'event-spaces', slug);
    if (!existing) {
      console.log(`  ! event-spaces/${slug} not found in CMS`);
      continue;
    }
    const data = {};
    if (!existing.operatingHoursSections?.length) {
      const sections = sp.operatingHoursSections?.length
        ? sp.operatingHoursSections.map((sec) => ({
            title: sec.title ?? 'Opening Hours',
            rows: (sec.rows ?? []).map((r) => ({
              dayRange: r.dayRange ?? '',
              time: r.time ?? '',
              ...(r.lastOrder ? { lastOrder: r.lastOrder } : {}),
              ...(r.note ? { note: r.note } : {}),
            })),
          }))
        : parseLegacyDailyHours(sp.hours);
      if (sections?.length) data.operatingHoursSections = sections;
    }
    if (!existing.capacity && sp.capacity) {
      data.capacity = sp.capacity;
    }
    const fields = Object.keys(data);
    if (fields.length === 0) {
      console.log(`  ✓ event-spaces/${slug} already populated — skip`);
      continue;
    }
    if (DRY) {
      console.log(`  [dry] would set ${fields.join(', ')} on event-spaces/${slug}`);
      continue;
    }
    data.publishedAt = new Date().toISOString();
    await api(ctx, `/event-spaces/${existing.documentId}?status=published`, {
      method: 'PUT',
      body: { data },
    });
    console.log(`  ✓ event-spaces/${slug}: set ${fields.join(', ')}`);
  }
}

async function seedAquaticsCoaches() {
  console.log('\n── 2. Aquatics Coaches detail bioHtml / expertise / qualifications ──');
  const aquatics = coaches.filter((c) => c.section === 'aquatics');
  for (const c of aquatics) {
    const existing = await findOneBySlug(ctx, 'aquatics-coaches', c.slug);
    if (!existing) {
      console.log(`  ! aquatics-coaches/${c.slug} not found in CMS`);
      continue;
    }
    const data = {};
    if (!existing.bioHtml && c.bio) {
      data.bioHtml = c.bio;
    }
    if (!existing.expertise && c.expertise?.length) {
      data.expertise = c.expertise.join('\n');
    }
    if (!existing.qualifications && c.qualifications?.length) {
      data.qualifications = c.qualifications.join('\n');
    }
    const fields = Object.keys(data);
    if (fields.length === 0) {
      console.log(`  ✓ aquatics-coaches/${c.slug} already populated — skip`);
      continue;
    }
    if (DRY) {
      console.log(`  [dry] would set ${fields.join(', ')} on aquatics-coaches/${c.slug}`);
      continue;
    }
    data.publishedAt = new Date().toISOString();
    await api(ctx, `/aquatics-coaches/${existing.documentId}?status=published`, {
      method: 'PUT',
      body: { data },
    });
    console.log(`  ✓ aquatics-coaches/${c.slug}: set ${fields.join(', ')}`);
  }
}

async function clearPlaceholderFaqs() {
  console.log('\n── 3. Clear empty-answer PLACEHOLDER_FAQ entries ──');
  const targets = [
    { plural: 'kids-experiences', slug: 'the-quad-studios' },
    { plural: 'fitness-facilities', slug: 'bowling-alley' },
  ];
  for (const { plural, slug } of targets) {
    const existing = await findOneBySlug(ctx, plural, slug);
    if (!existing) {
      console.log(`  ! ${plural}/${slug} not found in CMS`);
      continue;
    }
    const faq = existing.faq;
    if (!Array.isArray(faq) || faq.length === 0) {
      console.log(`  ✓ ${plural}/${slug} faq already empty — skip`);
      continue;
    }
    const allEmpty = faq.every(
      (f) => !String(f.answer ?? '').trim() && !hasAnswerBlocksText(f.answerBlocks),
    );
    if (!allEmpty) {
      console.log(`  ✓ ${plural}/${slug} faq has non-empty answers (${faq.length} items) — preserving`);
      continue;
    }
    if (DRY) {
      console.log(`  [dry] would clear ${faq.length} empty-answer placeholder FAQs on ${plural}/${slug}`);
      continue;
    }
    await api(ctx, `/${plural}/${existing.documentId}?status=published`, {
      method: 'PUT',
      body: {
        data: {
          faq: [],
          publishedAt: new Date().toISOString(),
        },
      },
    });
    console.log(`  ✓ ${plural}/${slug}: cleared ${faq.length} empty-answer placeholder FAQs`);
  }
}

(async () => {
  await warmUp();
  await seedEventSpaces();
  await seedAquaticsCoaches();
  await clearPlaceholderFaqs();
  console.log('\n✓ Done.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
