export interface CrawlerRule { userAgent: string; allowPaths?: string; disallowPaths?: string }
export interface CrawlerSettings {
  allowIndexing?: boolean;
  sitemapEnabled?: boolean;
  llmsEnabled?: boolean;
  llmsTitle?: string;
  llmsSummary?: string;
  llmsGuidance?: string;
  excludedPaths?: string;
  robotsRules?: CrawlerRule[];
}
export interface DiscoveryPage { url: string; title: string; description?: string; modified?: string; group: string }

export interface DiscoveryVenueFact {
  name: string;
  url: string;
  category?: string;
  locationLevel?: string;
  dressCode?: string;
  phone?: string;
  email?: string;
  menuUrl?: string;
  description?: string;
  hours?: string[];
}

export interface DiscoveryEventFact {
  title: string;
  url: string;
  date?: string;
  time?: string;
  location?: string;
  description?: string;
}

export interface DiscoveryFaqFact {
  category: string;
  question: string;
  answer: string;
}

export interface DiscoveryServiceLink {
  label: string;
  url: string;
}

export interface DiscoveryOrderingSection {
  heading: string;
  url: string;
  description?: string;
  items: Array<{
    name?: string;
    description?: string;
    links: DiscoveryServiceLink[];
  }>;
}

export interface LlmsFullContext {
  settings: CrawlerSettings;
  pages: DiscoveryPage[];
  siteName: string;
  description?: string;
  origin?: string;
  contact?: { address?: string; phone?: string; email?: string };
  dining?: DiscoveryVenueFact[];
  orderingSections?: DiscoveryOrderingSection[];
  facilities?: DiscoveryVenueFact[];
  upcomingEvents?: DiscoveryEventFact[];
  faqs?: DiscoveryFaqFact[];
}

export const DEFAULT_AI_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'Claude-SearchBot',
  'Google-Extended',
  'Applebot-Extended',
  'GPTBot',
  'ClaudeBot',
] as const;

export const DEFAULT_CLUB_SUMMARY =
  'The American Club Singapore is a premier private family and social club at 10 Claymore Hill, Singapore, offering dining and retail outlets, fitness and wellness facilities, youth programs, private event spaces, and community events.';

export const lines = (value?: string): string[] => (value ?? '').split(/\r?\n/).map((v) => v.trim()).filter(Boolean);

export function siteOrigin(value?: string): string {
  if (!value) throw new Error('PUBLIC_SITE_URL must be configured');
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PUBLIC_SITE_URL must be an HTTP(S) origin without credentials, path or query');
  }
  return url.origin;
}

export function localUrl(path: string, origin: string): string | undefined {
  if (!path.startsWith('/') || path.startsWith('//') || /[\r\n\\]/.test(path)) return undefined;
  const url = new URL(path, origin);
  if (url.origin !== origin || url.search || url.hash) return undefined;
  return url.href;
}

export function canonicalUrl(value: string | undefined, path: string, origin: string): string | undefined {
  if (!value?.trim()) return localUrl(path, origin);
  try {
    const url = new URL(value, origin);
    // Cross-site canonicals do not belong in this site's sitemap or llms index.
    return url.origin === origin && !url.username && !url.password && !url.search && !url.hash ? url.href : undefined;
  } catch { return undefined; }
}

export function excluded(url: string, settings: CrawlerSettings): boolean {
  const path = new URL(url).pathname;
  return lines(settings.excludedPaths).some((rule) => rule.startsWith('/') && (rule.endsWith('/') ? path.startsWith(rule) : path === rule));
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

export function plainText(value?: string): string {
  return (value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function blocksToPlainText(value: unknown, origin?: string): string {
  if (!value) return '';
  if (typeof value === 'string') return plainText(value);
  if (!Array.isArray(value)) return '';

  const resolveLink = (href: unknown): string | undefined => {
    if (typeof href !== 'string' || !href.trim()) return undefined;
    const raw = href.trim();
    if (!URL.canParse(raw, origin)) return undefined;
    const url = new URL(raw, origin);
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) || url.username || url.password) {
      return undefined;
    }
    return url.href;
  };

  const renderInline = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const rec = node as Record<string, unknown>;
    if (typeof rec.text === 'string') return rec.text;
    const inner = joinInline(Array.isArray(rec.children) ? rec.children : []);
    if (rec.type === 'link') {
      const resolved = resolveLink(rec.url);
      if (!resolved) return inner;
      const label = plainText(inner);
      if (!label || label === resolved) return resolved;
      return `${label} (${resolved})`;
    }
    return inner;
  };

  const joinInline = (children: unknown[]): string => {
    let out = '';
    let prevWasLink = false;
    for (const child of children) {
      const part = renderInline(child);
      if (!part) continue;
      const rec = (child && typeof child === 'object' ? child : {}) as Record<string, unknown>;
      const currIsLink = rec.type === 'link';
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

  const blockParts: string[] = [];
  for (const block of value) {
    if (!block || typeof block !== 'object') continue;
    const rec = block as Record<string, unknown>;
    if (rec.type === 'list' && Array.isArray(rec.children)) {
      const items = rec.children
        .map((item) => {
          const itemRec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return plainText(joinInline(Array.isArray(itemRec.children) ? itemRec.children : []));
        })
        .filter(Boolean);
      if (items.length > 0) blockParts.push(items.join('; '));
    } else {
      const line = plainText(renderInline(rec));
      if (line) blockParts.push(line);
    }
  }
  return plainText(blockParts.join(' '));
}

export function truncateWords(value?: string, maxLength = 240): string {
  const clean = plainText(value);
  if (clean.length <= maxLength) return clean;
  const slice = clean.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLength * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,:;.\s-]+$/, '')}...`;
}

const escapeMarkdownChars = (value: string) => value.replace(/[\\`*_{}\[\]<>]/g, '\\$&');
const markdown = (value: string) => escapeMarkdownChars(plainText(value));
const mdUrl = (url: string) => url.replace(/\(/g, '%28').replace(/\)/g, '%29');
const URL_TOKEN_RE = /(?:https?:\/\/|(?:mailto|tel):)[^\s<>()]*[^\s<>().,;:!?'"]/gi;
const markdownWithUrls = (value: string): string => {
  const clean = plainText(value);
  let out = '';
  let last = 0;
  URL_TOKEN_RE.lastIndex = 0;
  for (let m = URL_TOKEN_RE.exec(clean); m; m = URL_TOKEN_RE.exec(clean)) {
    if (m.index > last) out += escapeMarkdownChars(clean.slice(last, m.index));
    out += m[0];
    last = m.index + m[0].length;
  }
  if (last < clean.length) out += escapeMarkdownChars(clean.slice(last));
  return out;
};
const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const restricted = ['/admin', '/api/', '/content-manager/', '/content-type-builder/', '/strapi-plugin-sso/', '/*?*preview=*', '/*?*status=draft*'];

export function robots(settings: CrawlerSettings, origin: string, allowed: boolean): string {
  if (!allowed || settings.allowIndexing !== true) return 'User-agent: *\nDisallow: /\n';
  const groups = settings.robotsRules?.length ? settings.robotsRules : [{ userAgent: '*' }];
  const withWildcard = groups.some((rule) => rule.userAgent === '*') ? groups : [{ userAgent: '*', allowPaths: '/' }, ...groups];
  const configuredAgents = new Set(withWildcard.map((r) => r.userAgent.toLowerCase()));
  const aiDefaults: CrawlerRule[] = DEFAULT_AI_CRAWLERS
    .filter((agent) => !configuredAgents.has(agent.toLowerCase()))
    .map((userAgent) => ({ userAgent, allowPaths: '/' }));
  const allRules = [...withWildcard, ...aiDefaults];

  const result = allRules.map((rule) => {
    if (!/^[A-Za-z0-9_*.-]+$/.test(rule.userAgent)) throw new Error('Invalid crawler user agent');
    const disallowLines = lines(rule.disallowPaths).filter((path) => path.startsWith('/') && !path.startsWith('//'));
    const blocksRoot = disallowLines.includes('/');
    const rawAllow = lines(rule.allowPaths).filter((path) => path.startsWith('/') && !path.startsWith('//'));
    const allow = !blocksRoot && rawAllow.length === 0 && rule.userAgent === '*' ? ['/'] : rawAllow;
    const disallow = [...new Set([...restricted, ...disallowLines])];
    return [`User-agent: ${rule.userAgent}`, ...allow.map((p) => `Allow: ${p}`), ...disallow.map((p) => `Disallow: ${p}`)].join('\n');
  });
  if (settings.sitemapEnabled !== false) result.push(`Sitemap: ${origin}/sitemap.xml`);
  return `${result.join('\n\n')}\n`;
}

export function sitemap(pages: DiscoveryPage[]): string {
  if (pages.length > 50000) throw new Error('Sitemap exceeds 50,000 URLs; add a sitemap index');
  const urls = pages.map((page) => {
    const date = page.modified && !Number.isNaN(Date.parse(page.modified)) ? new Date(page.modified).toISOString() : undefined;
    return `  <url><loc>${xml(page.url)}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`;
  });
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  if (Buffer.byteLength(body, 'utf8') > 50 * 1024 * 1024) throw new Error('Sitemap exceeds the 50 MB protocol limit');
  return body;
}

export function llms(
  settings: CrawlerSettings,
  pages: DiscoveryPage[],
  siteName: string,
  description?: string,
  origin?: string,
): string {
  const body = [`# ${markdown(settings.llmsTitle?.trim() || siteName)}`];
  const summary = settings.llmsSummary?.trim() || description?.trim();
  if (summary) body.push(`> ${plainText(summary)}`);
  if (settings.llmsGuidance?.trim()) body.push(settings.llmsGuidance.trim());
  if (origin) {
    body.push(`Full club reference (venues, hours, events, and FAQs): [llms-full.txt](${mdUrl(`${origin}/llms-full.txt`)})`);
  }
  for (const group of [...new Set(pages.map((page) => page.group))]) {
    const items = pages
      .filter((page) => page.group === group)
      .map((page) => {
        const desc = truncateWords(page.description, 240);
        const suffix = desc && desc.toLowerCase() !== page.title.toLowerCase() ? `: ${markdown(desc)}` : '';
        return `- [${markdown(page.title)}](${mdUrl(page.url)})${suffix}`;
      })
      .join('\n');
    body.push(`## ${markdown(group)}\n\n${items}`);
  }
  return `${body.join('\n\n')}\n`;
}

export function llmsFull(ctx: LlmsFullContext): string {
  const { settings, pages, siteName, description, origin, contact, dining, orderingSections, facilities, upcomingEvents, faqs } = ctx;
  const sections: string[] = [`# ${markdown(settings.llmsTitle?.trim() || siteName)}`];
  const summary = settings.llmsSummary?.trim() || description?.trim() || DEFAULT_CLUB_SUMMARY;
  sections.push(`> ${plainText(summary)}`);
  if (settings.llmsGuidance?.trim()) sections.push(settings.llmsGuidance.trim());

  const contactLines: string[] = [];
  if (origin) contactLines.push(`- Website: ${origin}/home`);
  if (contact?.address) contactLines.push(`- Address: ${markdown(contact.address)}`);
  if (contact?.phone) contactLines.push(`- Telephone: ${markdown(contact.phone)}`);
  if (contact?.email) contactLines.push(`- Email: ${markdown(contact.email)}`);
  if (contactLines.length > 0) {
    sections.push(`## Club Contact & Location\n\n${contactLines.join('\n')}`);
  }

  const formatVenue = (v: DiscoveryVenueFact): string => {
    const bullets: string[] = [`### [${markdown(v.name)}](${mdUrl(v.url)})`];
    if (v.description) bullets.push(markdown(truncateWords(v.description, 420)));
    const meta: string[] = [];
    if (v.category) meta.push(`Category: ${markdown(v.category)}`);
    if (v.locationLevel) meta.push(`Location: ${markdown(v.locationLevel)}`);
    if (v.dressCode) meta.push(`Dress code: ${markdown(v.dressCode)}`);
    if (v.phone) meta.push(`Phone: ${markdown(v.phone)}`);
    if (v.email) meta.push(`Email: ${markdown(v.email)}`);
    if (meta.length) bullets.push(`- ${meta.join(' | ')}`);
    if (v.hours?.length) bullets.push(`- Hours: ${v.hours.map(markdown).join('; ')}`);
    if (v.menuUrl) bullets.push(`- Menu: ${v.menuUrl}`);
    return bullets.join('\n');
  };

  if (dining?.length) {
    sections.push(`## Dining & Retail Venues\n\n${dining.map(formatVenue).join('\n\n')}`);
  }

  if (orderingSections?.length) {
    const renderedOrdering = orderingSections.map((sec) => {
      const linesOut: string[] = [`### [${markdown(sec.heading)}](${mdUrl(sec.url)})`];
      if (sec.description) linesOut.push(markdownWithUrls(truncateWords(sec.description, 420)));
      for (const item of sec.items) {
        const linkText = item.links
          .map((l) => `${markdown(l.label)}: ${l.url}`)
          .join(' | ');
        if (item.name) {
          const descPart = item.description ? ` — ${markdownWithUrls(truncateWords(item.description, 260))}` : '';
          const linkPart = linkText ? ` (${linkText})` : '';
          linesOut.push(`- **${markdown(item.name)}**${descPart}${linkPart}`);
        } else if (linkText) {
          linesOut.push(`- ${linkText}`);
        }
      }
      return linesOut.join('\n');
    });
    sections.push(`## Online Ordering & Delivery Services\n\n${renderedOrdering.join('\n\n')}`);
  }

  if (facilities?.length) {
    sections.push(`## Fitness, Wellness, Youth & Event Spaces\n\n${facilities.map(formatVenue).join('\n\n')}`);
  }

  if (upcomingEvents?.length) {
    const eventBlocks = upcomingEvents.map((ev) => {
      const details = [ev.date, ev.time, ev.location].filter(Boolean).map((s) => markdown(s!)).join(' | ');
      const desc = ev.description ? ` — ${markdown(truncateWords(ev.description, 260))}` : '';
      return `- [${markdown(ev.title)}](${mdUrl(ev.url)})${details ? ` (${details})` : ''}${desc}`;
    });
    sections.push(`## Upcoming Club Events\n\n${eventBlocks.join('\n')}`);
  }

  if (faqs?.length) {
    const faqGroups = [...new Set(faqs.map((f) => f.category))];
    const renderedGroups = faqGroups.map((cat) => {
      const qs = faqs
        .filter((f) => f.category === cat)
        .map((f) => `- **${markdown(f.question)}**\n  ${markdownWithUrls(truncateWords(f.answer, 1200))}`)
        .join('\n');
      return `### ${markdown(cat)}\n\n${qs}`;
    });
    sections.push(`## Frequently Asked Questions\n\n${renderedGroups.join('\n\n')}`);
  }

  for (const group of [...new Set(pages.map((page) => page.group))]) {
    const items = pages
      .filter((page) => page.group === group)
      .map((page) => {
        const desc = truncateWords(page.description, 240);
        const suffix = desc && desc.toLowerCase() !== page.title.toLowerCase() ? `: ${markdown(desc)}` : '';
        return `- [${markdown(page.title)}](${mdUrl(page.url)})${suffix}`;
      })
      .join('\n');
    sections.push(`## Page Index — ${markdown(group)}\n\n${items}`);
  }

  return `${sections.join('\n\n')}\n`;
}
