/**
 * Block-to-markdown renderer registry.
 *
 * Each renderer takes the populated component attrs and returns a markdown
 * snippet. Phase 2 plugin exposes this as `register(componentName, renderFn)`
 * — the registry shape here is intentionally compatible.
 */

type RendererFn = (attrs: Record<string, unknown>, publicUrl?: string) => string;

interface LinkAttrs {
  label?: string;
  href?: string;
  caption?: string;
}

const resolveHref = (href: string | undefined, publicUrl?: string): string | undefined => {
  const raw = href?.trim();
  if (!raw) return undefined;
  if (publicUrl && raw.startsWith('/') && !raw.startsWith('//')) {
    try {
      return new URL(raw, publicUrl).href;
    } catch {
      return raw;
    }
  }
  return raw;
};

const linkLine = (link: LinkAttrs | undefined | null, publicUrl?: string): string => {
  if (!link?.label) return '';
  const resolved = resolveHref(link.href, publicUrl);
  if (resolved) return `- ${link.label} → ${resolved}`;
  return `- ${link.label}`;
};

const linksList = (links: LinkAttrs[] | undefined | null, publicUrl?: string): string =>
  (links ?? []).map((l) => linkLine(l, publicUrl)).filter(Boolean).join('\n');

const heading = (text: string | undefined | null, level = 2): string =>
  text ? `${'#'.repeat(level)} ${text}\n` : '';

const para = (text: string | undefined | null): string =>
  text ? `${text}\n` : '';

const bulleted = (items: string[]): string =>
  items.filter(Boolean).map((s) => `- ${s}`).join('\n');

// HTML → markdown-ish text. shared.html-block carries the exact HTML the
// page displays (news articles render it verbatim), so the KB doc must be
// built from it too — anchors become [label](href) so the agent can hand
// back the real URLs, list items become bullets, headings become ##/###.
const HTML_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

const decodeEntities = (s: string): string =>
  s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => HTML_ENTITIES[name.toLowerCase()] ?? m);

export const htmlToMarkdown = (html: string, publicUrl?: string): string => {
  let s = html;
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
    const resolved = resolveHref(href, publicUrl) ?? href;
    const text = decodeEntities(label.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    return text ? `[${text}](${resolved})` : resolved;
  });
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl: string, text: string) => {
    const depth = Math.min(Number(lvl) + 1, 6);
    return `\n\n${'#'.repeat(depth)} ${text.replace(/<[^>]+>/g, '').trim()}\n\n`;
  });
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  s = s.replace(/<\/(p|div|ul|ol|li|blockquote|figure|table|tr)>/gi, '\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
  s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n');
  return s.trim();
};

const renderHtmlBlock: RendererFn = (a, publicUrl) =>
  typeof a.html === 'string' && a.html.trim() ? htmlToMarkdown(a.html, publicUrl) : '';

// ── Specific renderers ───────────────────────────────────────────────

const renderHero: RendererFn = (a, publicUrl) => {
  const slides = a.slides as Array<Record<string, unknown>> | undefined;
  if (slides && slides.length > 0) {
    const lines: string[] = [];
    slides.forEach((s, i) => {
      lines.push(`### Slide ${i + 1}`);
      if (s.title) lines.push(String(s.title));
      if (s.subtitle) lines.push(String(s.subtitle));
      const cta = s.cta as LinkAttrs | undefined;
      const c = linkLine(cta, publicUrl);
      if (c) lines.push(c);
    });
    return lines.join('\n\n');
  }
  return [
    para(a.heading as string | undefined),
    para(a.subheading as string | undefined),
    linkLine(a.cta as LinkAttrs | undefined, publicUrl),
  ].filter(Boolean).join('\n');
};

const renderTextBlock: RendererFn = (a, publicUrl) =>
  [
    heading(a.heading as string | undefined, 3),
    para(a.body as string | undefined),
    linkLine(a.cta as LinkAttrs | undefined, publicUrl),
  ].filter(Boolean).join('\n');

const renderAboutSection: RendererFn = (a, publicUrl) => {
  const stats = (a.stats as Array<{ label?: string; value?: string }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  if (stats.length) {
    lines.push('**Key stats**');
    lines.push(bulleted(stats.map((s) => `${s.value ?? ''}${s.value && s.label ? ' — ' : ''}${s.label ?? ''}`)));
  }
  if (a.funFactIntro) lines.push(`**${a.funFactIntro}**`);
  if (a.funFactBody) lines.push(String(a.funFactBody));
  const cta = linkLine(a.cta as LinkAttrs | undefined, publicUrl);
  if (cta) lines.push(cta);
  return lines.filter(Boolean).join('\n\n');
};

const renderCardGrid: RendererFn = (a, publicUrl) => {
  const cards = (a.cards as Array<{ heading?: string; description?: string; cta?: LinkAttrs }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  if (a.subheading) lines.push(para(a.subheading as string));
  const cardBlocks = cards
    .map((c) => {
      const itemLines: string[] = [];
      if (c.heading) itemLines.push(`**${c.heading}**`);
      if (c.description) itemLines.push(String(c.description));
      const cl = linkLine(c.cta, publicUrl);
      if (cl) itemLines.push(cl);
      return itemLines.join('\n');
    })
    .filter(Boolean);
  if (cardBlocks.length > 0) lines.push(cardBlocks.join('\n\n'));
  const cta = linkLine(a.cta as LinkAttrs | undefined, publicUrl);
  if (cta) lines.push(cta);
  return lines.filter(Boolean).join('\n');
};

const renderFeatureGrid: RendererFn = (a, publicUrl) => {
  const features = (a.features as Array<{ heading?: string; description?: string; cta?: LinkAttrs }> | undefined) ?? [];
  const listItems = a.listItems as string[] | undefined;
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  if (a.subheading) lines.push(para(a.subheading as string));
  if (a.body) lines.push(para(a.body as string));
  if (listItems && Array.isArray(listItems)) {
    lines.push(bulleted(listItems.map(String)));
  }
  const featureBlocks = features
    .map((f) => {
      const itemLines: string[] = [];
      if (f.heading) itemLines.push(`**${f.heading}**`);
      if (f.description) itemLines.push(String(f.description));
      const cl = linkLine(f.cta, publicUrl);
      if (cl) itemLines.push(cl);
      return itemLines.join('\n');
    })
    .filter(Boolean);
  if (featureBlocks.length > 0) lines.push(featureBlocks.join('\n\n'));
  const cta = linkLine(a.cta as LinkAttrs | undefined, publicUrl);
  if (cta) lines.push(cta);
  return lines.filter(Boolean).join('\n');
};

const renderCtaBanner: RendererFn = (a, publicUrl) =>
  [
    heading(a.heading as string | undefined, 3),
    para((a.body ?? a.description) as string | undefined),
    linksList(a.ctas as LinkAttrs[] | undefined, publicUrl),
  ].filter(Boolean).join('\n');

const renderFaqSection: RendererFn = (a) => {
  const items = (a.items as Array<{ question?: string; answer?: string }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  items.forEach((q) => {
    if (q.question) lines.push(`**Q: ${q.question}**`);
    if (q.answer) lines.push(`A: ${q.answer}`);
    lines.push('');
  });
  return lines.filter(Boolean).join('\n');
};

const renderStatsCounter: RendererFn = (a) => {
  const stats = (a.stats as Array<{ label?: string; value?: string }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  if (stats.length) {
    lines.push(bulleted(stats.map((s) => `${s.value ?? ''}${s.value && s.label ? ' — ' : ''}${s.label ?? ''}`)));
  }
  return lines.filter(Boolean).join('\n');
};

const renderTabs: RendererFn = (a) => {
  const tabs = (a.tabs as Array<{ label?: string; heading?: string; body?: string }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  tabs.forEach((t) => {
    if (t.label) lines.push(`**${t.label}**`);
    if (t.heading) lines.push(String(t.heading));
    if (t.body) lines.push(String(t.body));
    lines.push('');
  });
  return lines.filter(Boolean).join('\n');
};

const renderTeamGrid: RendererFn = (a) => {
  const members = (a.members as Array<{ name?: string; role?: string; bio?: string }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  members.forEach((m) => {
    if (m.name) lines.push(`**${m.name}**${m.role ? ` — ${m.role}` : ''}`);
    if (m.bio) lines.push(String(m.bio));
  });
  return lines.filter(Boolean).join('\n');
};

const renderTestimonialSlider: RendererFn = (a) => {
  const items = (a.items as Array<{ quote?: string; author?: string; role?: string }> | undefined) ?? [];
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  items.forEach((t) => {
    if (t.quote) lines.push(`> ${t.quote}`);
    if (t.author) lines.push(`— ${t.author}${t.role ? `, ${t.role}` : ''}`);
    lines.push('');
  });
  return lines.filter(Boolean).join('\n');
};

// ── Generic fallback for unregistered block components ───────────────

// Field names that are pure presentation/configuration — never emit them.
const SKIP_FIELDS = new Set([
  'id',
  '__component',
  'createdAt',
  'updatedAt',
  'publishedAt',
  'locale',
  'icon',
  'variant',
  'dark',
  'centered',
  'titlePosition',
  'subtitlePosition',
  'asideImagePosition',
  'titleColor',
  'subtitleColor',
  'overlayDarken',
  'autoPlayInterval',
  'isExternal',
  'bordered',
  'order',
  'cuisineIconSlug',
]);

const renderGeneric: RendererFn = (a, publicUrl) => {
  const lines: string[] = [];
  if (a.heading) lines.push(heading(a.heading as string, 3));
  if (a.label && a.label !== a.heading) lines.push(`*${a.label as string}*`);
  if (a.subheading) lines.push(para(a.subheading as string));
  if (a.body) lines.push(para(a.body as string));
  for (const [key, value] of Object.entries(a)) {
    if (SKIP_FIELDS.has(key)) continue;
    if (key === 'heading' || key === 'subheading' || key === 'body' || key === 'label') continue;
    if (typeof value === 'string' && value.length > 20) {
      lines.push(`**${humanise(key)}:** ${value}`);
    } else if (Array.isArray(value) && value.length > 0 && isLinkArray(value)) {
      // shared.link[] (e.g. governance.links, misc ctas) — emit the labels +
      // hrefs so the chatbot can hand back the URL, even when the host
      // component has no dedicated renderer.
      const list = linksList(value as LinkAttrs[], publicUrl);
      if (list) lines.push(list);
    }
  }
  return lines.filter(Boolean).join('\n');
};

// An array is a link list when every item is an object carrying a string
// label + href. Distinguishes shared.link[] from stats[] (label/value), etc.
const isLinkArray = (value: unknown[]): boolean =>
  value.every(
    (v) =>
      v != null &&
      typeof v === 'object' &&
      typeof (v as LinkAttrs).label === 'string' &&
      typeof (v as LinkAttrs).href === 'string',
  );

const humanise = (camel: string): string =>
  camel
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();

// ── Schedule rows (single row inside an Operating Hours Section) ─────

interface ScheduleRowAttrs {
  dayRange?: string;
  time?: string;
  lastOrder?: string;
  note?: string;
}

const formatScheduleRow = (r: ScheduleRowAttrs | undefined | null): string => {
  if (!r?.dayRange || !r?.time) return '';
  let line = `- ${r.dayRange}: ${r.time}`;
  if (r.lastOrder) line += ` (last order ${r.lastOrder})`;
  if (r.note) line += ` — ${r.note}`;
  return line;
};

const renderScheduleRow: RendererFn = (a) => formatScheduleRow(a as ScheduleRowAttrs);

// ── Operating Hours Section (titled block of schedule rows) ──────────

const renderOperatingHoursSection: RendererFn = (a) => {
  const lines: string[] = [];
  if (a.title) lines.push(heading(a.title as string, 3));
  const rows = (a.rows as ScheduleRowAttrs[] | undefined) ?? [];
  for (const r of rows) {
    const row = formatScheduleRow(r);
    if (row) lines.push(row);
  }
  return lines.filter(Boolean).join('\n');
};

// ── Location & Contact (single-row, short scalar fields) ─────────────

const renderLocationContact: RendererFn = (a) => {
  const lines: string[] = [];
  if (a.locationLevel) lines.push(`- **Location:** ${a.locationLevel as string}`);
  if (a.phone) lines.push(`- **Phone:** ${a.phone as string}`);
  if (a.email) lines.push(`- **Email:** ${a.email as string}`);
  return lines.join('\n');
};

// ── Registry ─────────────────────────────────────────────────────────

const registry: Record<string, RendererFn> = {
  'blocks.hero': renderHero,
  'blocks.text-block': renderTextBlock,
  'blocks.about-section': renderAboutSection,
  'blocks.card-grid': renderCardGrid,
  'blocks.three-col-grid': renderCardGrid,
  'blocks.feature-grid': renderFeatureGrid,
  'blocks.cta-banner': renderCtaBanner,
  'blocks.overlay-section': renderCtaBanner,
  'blocks.faq-section': renderFaqSection,
  'blocks.stats-counter': renderStatsCounter,
  'blocks.tabs-section': renderTabs,
  'blocks.team-grid': renderTeamGrid,
  'blocks.testimonial-slider': renderTestimonialSlider,
  'blocks.operating-hours-section': renderOperatingHoursSection,
  'blocks.location-contact': renderLocationContact,
  'shared.schedule-row': renderScheduleRow,
  'shared.html-block': renderHtmlBlock,
};

export function renderBlock(componentName: string, attrs: Record<string, unknown>, publicUrl?: string): string {
  const fn = registry[componentName] ?? renderGeneric;
  return fn(attrs, publicUrl);
}

export function listRegisteredBlocks(): string[] {
  return Object.keys(registry);
}
