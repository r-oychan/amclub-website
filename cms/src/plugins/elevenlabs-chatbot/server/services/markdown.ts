/**
 * Render a populated Strapi entry to KB-friendly markdown.
 * Walks every component-typed and dynamic-zone attribute, dispatches to
 * the renderer registry, and stitches the output together.
 */

import { renderBlock } from './renderers';

type Strapi = { contentTypes: Record<string, unknown>; components: Record<string, unknown> };

interface AttrDef {
  type: string;
  component?: string;
  components?: string[];
  repeatable?: boolean;
}
interface SchemaLike {
  info?: { displayName?: string };
  attributes: Record<string, AttrDef>;
}

export interface RenderInput {
  strapi: Strapi;
  uid: string;
  entry: Record<string, unknown>;
  publicUrl?: string;
}

export function slugifyAnchor(input?: string | null, fallback?: string): string | undefined {
  const raw = (input ?? '').trim() || (fallback ?? '').trim();
  if (!raw) return undefined;

  const slug = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (slug) return slug;
  if (fallback && fallback !== input) return slugifyAnchor(fallback);
  return undefined;
}

export function renderEntryMarkdown({ strapi, uid, entry, publicUrl }: RenderInput): string {
  const schema = strapi.contentTypes[uid] as SchemaLike | undefined;
  if (!schema) throw new Error(`Unknown content type: ${uid}`);

  const rawTitle = (entry.title ?? entry.name ?? entry.question ?? entry.heading ?? schema.info?.displayName ?? uid) as string;
  const title = String(rawTitle).trim() || uid;
  // Source lines carry the page title as a markdown link so the agent (and
  // the chat widget's citation chips) can show "The 2nd Floor" instead of a
  // raw URL. Strip brackets from the title so it can't break the link syntax.
  const sourceLabel = title.replace(/[[\]]/g, '').trim();
  const sourceLine = publicUrl ? `Source: [${sourceLabel}](${publicUrl})` : null;
  const anchorCounts = new Map<string, number>();
  const nextAnchor = (headingText?: string | null): string | undefined => {
    const base = slugifyAnchor(headingText);
    if (!base) return undefined;
    const next = (anchorCounts.get(base) ?? 0) + 1;
    anchorCounts.set(base, next);
    return next === 1 ? base : `${base}-${next}`;
  };
  const sectionSource = (
    componentName?: string,
    item?: Record<string, unknown>,
    attrName?: string,
  ): string | null => {
    if (!publicUrl) return null;
    if (publicUrl.includes('#') || attrName === 'hero' || componentName === 'blocks.hero') {
      return sourceLine;
    }
    const rawHeading =
      typeof item?.heading === 'string'
        ? item.heading
        : typeof item?.title === 'string'
          ? item.title
          : undefined;
    const anchor = nextAnchor(rawHeading);
    if (!anchor) return sourceLine;
    const cleanHeading = (rawHeading ?? '').replace(/[[\]]/g, '').trim();
    const label =
      cleanHeading && cleanHeading.toLowerCase() !== sourceLabel.toLowerCase()
        ? `${sourceLabel} — ${cleanHeading}`
        : sourceLabel;
    return `Source: [${label}](${publicUrl}#${anchor})`;
  };
  const appendSection = (headingTitle: string, body: string, cite: string | null) => {
    lines.push(`## ${headingTitle}`, body);
    if (cite) lines.push('', cite);
    lines.push('');
  };

  const lines: string[] = [`# ${title}`, ''];
  if (sourceLine) {
    lines.push(`> ${sourceLine}`);
    lines.push('');
  }

  // Scalars worth emitting in the header summary block (above per-section
  // markdown). These tend to be short single-line attributes that the
  // chatbot cares about but the generic >30-char rule would drop.
  const SUMMARY_SCALAR_FIELDS = new Set([
    'name',
    'role',
    'memberType',
    'cuisineType',
    'dressCode',
    'category',
    'location',
    'locationLevel',
    'capacity',
    'website',
    'phone',
    'email',
  ]);
  const summaryRows: string[] = [];
  for (const [name, attr] of Object.entries(schema.attributes)) {
    const value = entry[name];
    if (value == null) continue;
    if (typeof value !== 'string') continue;
    if (
      attr.type !== 'string' &&
      attr.type !== 'text' &&
      attr.type !== 'email' &&
      attr.type !== 'uid' &&
      attr.type !== 'enumeration'
    ) continue;
    if (!SUMMARY_SCALAR_FIELDS.has(name)) continue;
    // Enum values are kebab-case slugs ("general-committee") — humanise them.
    const rendered = attr.type === 'enumeration' ? humanise(value.replace(/-/g, ' ')) : value;
    summaryRows.push(`- **${humanise(name)}:** ${rendered}`);
  }
  if (summaryRows.length > 0) {
    appendSection('Summary', summaryRows.join('\n'), sourceLine);
  }

  for (const [name, attr] of Object.entries(schema.attributes)) {
    const value = entry[name];
    if (value == null) continue;

    if (attr.type === 'component' && attr.component) {
      // Repeatable components arrive as arrays; iterate and render each.
      if (attr.repeatable && Array.isArray(value)) {
        const blocks: string[] = [];
        for (const item of value as Array<Record<string, unknown>>) {
          const md = renderBlock(attr.component, item, publicUrl);
          if (md) blocks.push(md);
        }
        if (blocks.length > 0) {
          appendSection(humanise(name), blocks.join('\n\n'), sourceLine);
        }
      } else {
        const item = value as Record<string, unknown>;
        const md = renderBlock(attr.component, item, publicUrl);
        // htmlBody IS the article body on the page — title the section "Body".
        if (md) {
          appendSection(
            name === 'htmlBody' ? 'Body' : humanise(name),
            md,
            sectionSource(attr.component, item, name),
          );
        }
      }
      continue;
    }

    if (attr.type === 'dynamiczone' && Array.isArray(value)) {
      for (const item of value as Array<Record<string, unknown>>) {
        const componentName = item.__component as string | undefined;
        if (!componentName) continue;
        const md = renderBlock(componentName, item, publicUrl);
        if (!md) continue;
        appendSection(
          humaniseComponent(componentName),
          md,
          sectionSource(componentName, item),
        );
      }
      continue;
    }

    // Long scalar text fields included verbatim if substantial. richtext is
    // Strapi's markdown-string field (event-space/venue descriptions use it) —
    // dropping it lost the most information-dense field on those types.
    if (
      (attr.type === 'string' || attr.type === 'text' || attr.type === 'richtext') &&
      typeof value === 'string' &&
      value.trim().length > 30 &&
      !SUMMARY_SCALAR_FIELDS.has(name) &&
      value.trim() !== title
    ) {
      appendSection(humanise(name), value, sourceLine);
    }

    if (attr.type === 'blocks' && Array.isArray(value)) {
      // News articles carry both `body` (blocks) and `htmlBody` (html-block);
      // the page renders ONLY htmlBody, and the blocks copy drifts stale.
      // Mirror the page: when htmlBody has content, it is the sole body.
      const htmlBody = entry.htmlBody as { html?: unknown } | null | undefined;
      if (name === 'body' && typeof htmlBody?.html === 'string' && htmlBody.html.trim()) continue;
      const flattened = flattenRichBlocks(value, publicUrl);
      if (flattened.trim()) {
        appendSection(humanise(name), flattened, sourceLine);
      }
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

interface RichNode {
  type?: string;
  format?: string;
  level?: number;
  text?: string;
  url?: string;
  children?: RichNode[];
}

function flattenRichBlocks(nodes: RichNode[], publicUrl?: string): string {
  const renderLink = (node: RichNode, innerText: string): string => {
    const href = node.url?.trim();
    if (!href || !URL.canParse(href, publicUrl)) return innerText;
    const url = new URL(href, publicUrl);
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return innerText;
    const label = innerText.trim();
    if (!label || label === url.href) return url.href;
    return `[${label.replace(/[[\]\\]/g, '\\$&')}](${url.href})`;
  };

  const renderInline = (node: RichNode): string => {
    if (typeof node.text === 'string') return node.text;
    const inner = joinInline(node.children ?? []);
    if (node.type === 'link') return renderLink(node, inner);
    return inner;
  };

  const joinInline = (children: RichNode[]): string => {
    let out = '';
    let prevWasLink = false;
    for (const child of children) {
      const part = renderInline(child);
      if (!part) continue;
      const currIsLink = child.type === 'link';
      const partStartsAsUrl = /^(?:https?:|mailto:|tel:)/i.test(part);
      if (
        out.length > 0 &&
        !/\s$/.test(out) &&
        !/^\s/.test(part) &&
        ((prevWasLink && (currIsLink || partStartsAsUrl)) ||
          (currIsLink && partStartsAsUrl && /[A-Za-z0-9/_#-]$/.test(out)))
      ) {
        out += ' ';
      }
      out += part;
      prevWasLink = currIsLink;
    }
    return out;
  };

  const renderBlockNode = (node: RichNode): string => {
    if (typeof node.text === 'string') return node.text.replace(/[ \t]+/g, ' ').trim();
    if (node.type === 'list') {
      const ordered = node.format === 'ordered';
      return (node.children ?? [])
        .map((item, idx) => {
          const line = joinInline(item.children ?? []).replace(/\s+/g, ' ').trim();
          if (!line) return '';
          return ordered ? `${idx + 1}. ${line}` : `- ${line}`;
        })
        .filter(Boolean)
        .join('\n');
    }
    if (node.type === 'heading') {
      const lvl = Math.min(Math.max(Number(node.level) || 3, 2), 6);
      const line = joinInline(node.children ?? []).replace(/\s+/g, ' ').trim();
      return line ? `${'#'.repeat(lvl)} ${line}` : '';
    }
    return joinInline(node.children ?? []).replace(/\s+/g, ' ').trim();
  };

  return nodes.map(renderBlockNode).filter(Boolean).join('\n\n').trim();
}

function humanise(camel: string): string {
  return camel.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();
}

function humaniseComponent(qualified: string): string {
  const parts = qualified.split('.');
  const name = parts[parts.length - 1] ?? qualified;
  return humanise(name.replace(/-/g, ' '));
}
