import type { Core, UID } from '@strapi/strapi';
import { factories } from '@strapi/strapi';
import {
  blocksToPlainText,
  canonicalUrl,
  DEFAULT_CLUB_SUMMARY,
  excluded,
  llms,
  llmsFull,
  localUrl,
  plainText,
  robots,
  sitemap,
  siteOrigin,
  slugifyAnchor,
} from '../utils/discovery-format';
import type {
  CrawlerSettings,
  DiscoveryEventFact,
  DiscoveryFaqFact,
  DiscoveryOrderingSection,
  DiscoveryPage,
  DiscoveryServiceLink,
  DiscoveryVenueFact,
} from '../utils/discovery-format';

interface OperatingRow { dayRange?: string; time?: string; lastOrder?: string }
interface OperatingSection { title?: string; rows?: OperatingRow[] }

interface ContentEntry {
  title?: string;
  name?: string;
  heading?: string;
  introHeading?: string;
  individualHeading?: string;
  slug?: string;
  description?: string;
  longDescription?: string;
  subheading?: string;
  subtitle?: string;
  introBody?: string;
  shortDescription?: string;
  excerpt?: string;
  summary?: string;
  bio?: string;
  shortBio?: string;
  promotionsIntro?: string;
  individualSubheading?: string;
  cuisineType?: string;
  dressCode?: string;
  locationLevel?: string;
  phone?: string;
  email?: string;
  menuUrl?: string;
  date?: string;
  time?: string;
  location?: string;
  updatedAt?: string;
  hero?: { heading?: string; subheading?: string };
  aboutSection?: { heading?: string; funFactIntro?: string };
  heritage?: { heading?: string; body?: string };
  visionMission?: { vision?: string; mission?: string };
  intro?: { heading?: string; body?: string } | string;
  locationContact?: { locationLevel?: string; phone?: string; email?: string };
  operatingHoursSections?: OperatingSection[];
  seo?: { metaTitle?: string; metaDescription?: string; canonicalURL?: string };
}

interface PageSource { type: string; path: string; section: string; collection?: boolean }

// URL structure is code; titles, summaries, canonical overrides and visibility are CMS content.
export const SOURCES: PageSource[] = [
  { type: 'home-page', path: '/home', section: '/home' },
  { type: 'about-page', path: '/about', section: '/about' },
  { type: 'dining-page', path: '/dining', section: '/dining' },
  { type: 'dining-promotions-page', path: '/dining/dining-promotion', section: '/dining' },
  { type: 'fitness-page', path: '/fitness', section: '/fitness' },
  { type: 'kids-page', path: '/kids', section: '/kids' },
  { type: 'event-spaces-page', path: '/event-spaces', section: '/event-spaces' },
  { type: 'membership-page', path: '/membership', section: '/membership' },
  { type: 'whats-on-page', path: '/whats-on', section: '/whats-on' },
  { type: 'news-page', path: '/home-sub/news', section: '/home-sub/news' },
  { type: 'gallery-page', path: '/home-sub/gallery', section: '/home-sub/gallery' },
  { type: 'contact-us-page', path: '/home-sub/contact-us', section: '/home-sub/contact-us' },
  { type: 'faq-page', path: '/faq', section: '/faq' },
  { type: 'privacy-statement-page', path: '/privacy-statement', section: '/privacy-statement' },
  { type: 'advertise-with-us-page', path: '/home-sub/advertise-with-us', section: '/about' },
  { type: 'joining-fees-page', path: '/membership/joining-fees', section: '/membership' },
  { type: 'referral-page', path: '/membership/referal', section: '/membership' },
  { type: 'reciprocal-clubs-page', path: '/membership/reciprocal-clubs', section: '/membership' },
  { type: 'start-application-page', path: '/membership/start-application', section: '/membership' },
  { type: 'niche-group-membership-page', path: '/membership/niche-group-membership', section: '/membership' },
  { type: 'tac-connect-page', path: '/membership/tac-connect', section: '/membership' },
  { type: 'restaurant', path: '/dining/', section: '/dining', collection: true },
  { type: 'fitness-facility', path: '/fitness/', section: '/fitness', collection: true },
  { type: 'kids-experience', path: '/kids/', section: '/kids', collection: true },
  { type: 'event-space', path: '/event-spaces/', section: '/event-spaces', collection: true },
  { type: 'event', path: '/whats-on/', section: '/whats-on', collection: true },
  { type: 'news-article', path: '/home-sub/club-news/', section: '/home-sub/news', collection: true },
  { type: 'aquatics-coach', path: '/coaches/aquatics/', section: '/fitness', collection: true },
  { type: 'tennis-coach', path: '/coaches/tennis/', section: '/fitness', collection: true },
  { type: 'gym-trainer', path: '/coaches/gym/', section: '/fitness', collection: true },
  { type: 'pilates-instructor', path: '/coaches/pilates/', section: '/fitness', collection: true },
];

const SCALAR_CANDIDATES = [
  'title',
  'name',
  'heading',
  'introHeading',
  'individualHeading',
  'slug',
  'description',
  'longDescription',
  'subheading',
  'subtitle',
  'intro',
  'introBody',
  'shortDescription',
  'excerpt',
  'summary',
  'bio',
  'shortBio',
  'promotionsIntro',
  'individualSubheading',
  'cuisineType',
  'dressCode',
  'locationLevel',
  'phone',
  'email',
  'menuUrl',
  'date',
  'time',
  'location',
  'updatedAt',
];

const POPULATE_CANDIDATES = [
  'seo',
  'hero',
  'aboutSection',
  'heritage',
  'visionMission',
  'intro',
  'locationContact',
];

const POPULATABLE_TYPES = new Set(['component', 'relation', 'media', 'dynamiczone']);

function isPopulatableAttribute(attr: unknown): boolean {
  if (!attr || typeof attr !== 'object') return false;
  const type = (attr as { type?: string }).type;
  return Boolean(type && POPULATABLE_TYPES.has(type));
}

const uid = (type: string) => `api::${type}.${type}` as UID.ContentType;

const titleOf = (entry: ContentEntry): string =>
  [
    entry.seo?.metaTitle,
    entry.name,
    entry.title,
    entry.heading,
    entry.introHeading,
    entry.individualHeading,
    entry.hero?.heading,
  ]
    .map(plainText)
    .find(Boolean) || '';

const descriptionOf = (entry: ContentEntry): string =>
  [
    entry.seo?.metaDescription,
    entry.shortDescription,
    entry.description,
    entry.excerpt,
    entry.summary,
    entry.subheading,
    entry.subtitle,
    entry.introBody,
    entry.promotionsIntro,
    entry.individualSubheading,
    entry.hero?.subheading,
    entry.aboutSection?.funFactIntro,
    entry.aboutSection?.heading,
    typeof entry.intro === 'string' ? entry.intro : entry.intro?.body,
    entry.heritage?.body,
    entry.visionMission?.mission,
    entry.shortBio,
    entry.bio,
    entry.longDescription,
  ]
    .map(plainText)
    .find(Boolean) || '';

function resolveSiteName(
  settings: CrawlerSettings,
  site: { siteName?: string } | null,
  pages: DiscoveryPage[],
): string {
  const explicit = settings.llmsTitle?.trim() || site?.siteName?.trim();
  if (explicit) return explicit;
  const homePage = pages.find((page) => new URL(page.url).pathname === '/home');
  if (homePage?.title && !/^home(\s+page)?$/i.test(homePage.title.trim())) {
    return homePage.title.trim();
  }
  if (pages.length > 0) return 'The American Club Singapore';
  throw new Error('Publish a site name or llms title before enabling llms.txt');
}

function formatHours(sections?: OperatingSection[]): string[] {
  const out: string[] = [];
  for (const s of sections ?? []) {
    for (const r of s.rows ?? []) {
      const label = [r.dayRange, r.time].map(plainText).filter(Boolean).join(': ');
      if (label) out.push(label);
    }
  }
  return out;
}

type DiscoveryFile = 'robots' | 'sitemap' | 'llms' | 'llms-full';
type DiscoveryResponse = { body: string; status: number; type: string };
type SourceRows = Array<{ source: PageSource; rows: ContentEntry[] }>;

const DISCOVERY_FRESH_MS = 60_000;
const DISCOVERY_STALE_MS = 3_600_000;

export default factories.createCoreService('api::crawler-settings.crawler-settings', ({ strapi }: { strapi: Core.Strapi }) => {
  const responseCache = new Map<
    string,
    { value: DiscoveryResponse; freshUntil: number; staleUntil: number; inflight?: Promise<DiscoveryResponse> }
  >();
  let sourcesCache: { value?: SourceRows; freshUntil: number; inflight?: Promise<SourceRows> } = { freshUntil: 0 };

  const readSourcesCached = async (load: () => Promise<SourceRows>): Promise<SourceRows> => {
    const now = Date.now();
    if (sourcesCache.value && now < sourcesCache.freshUntil) return sourcesCache.value;
    if (sourcesCache.inflight) return sourcesCache.inflight;
    const p = load()
      .then((rows) => {
        sourcesCache = { value: rows, freshUntil: Date.now() + DISCOVERY_FRESH_MS };
        return rows;
      })
      .finally(() => {
        if (sourcesCache.inflight === p) sourcesCache.inflight = undefined;
      });
    sourcesCache.inflight = p;
    return p;
  };

  return {
  async settings(): Promise<CrawlerSettings | null> {
    return await strapi.documents(uid('crawler-settings')).findFirst({ status: 'published', populate: ['robotsRules'] } as never) as unknown as CrawlerSettings | null;
  },

  async readSources() {
    return await Promise.all(
      SOURCES.map(async (source) => {
        const schema = strapi.contentTypes[uid(source.type)];
        const attrs = (schema?.attributes ?? {}) as Record<string, unknown>;
        const fields = SCALAR_CANDIDATES.filter(
          (field) => field === 'updatedAt' || (field in attrs && !isPopulatableAttribute(attrs[field])),
        );
        const populate: Record<string, unknown> = {};
        for (const p of POPULATE_CANDIDATES) {
          if (p in attrs && isPopulatableAttribute(attrs[p])) populate[p] = true;
        }
        if ('operatingHoursSections' in attrs && isPopulatableAttribute(attrs.operatingHoursSections)) {
          populate.operatingHoursSections = { populate: ['rows'] };
        }
        const read = strapi.documents(uid(source.type));
        if (!source.collection) {
          const entry = await read.findFirst({ status: 'published', fields, populate } as never);
          return { source, rows: entry ? [entry as unknown as ContentEntry] : [] };
        }
        const rows: ContentEntry[] = [];
        // Document Service pagination bypasses public REST limits and listing expiry filters.
        // Expired events retain working detail URLs, so stay in the published URL index.
        for (let start = 0; ; start += 100) {
          const batch = (await read.findMany({
            status: 'published',
            fields,
            populate,
            sort: 'documentId:asc',
            start,
            limit: 100,
          } as never)) as unknown as ContentEntry[];
          rows.push(...batch);
          if (batch.length < 100) break;
        }
        return { source, rows };
      }),
    );
  },

  buildPagesFromEntries(
    entries: Array<{ source: PageSource; rows: ContentEntry[] }>,
    settings: CrawlerSettings,
    origin: string,
  ): DiscoveryPage[] {
    const headings = new Map(
      entries
        .filter(({ source }) => !source.collection)
        .map(({ source, rows }) => [source.path, rows[0] ? titleOf(rows[0]) : '']),
    );
    const pages = new Map<string, DiscoveryPage>();
    for (const { source, rows } of entries) {
      for (const entry of rows) {
        const label = titleOf(entry);
        if (!label || (source.collection && (!entry.slug || !/^[A-Za-z0-9_-]+$/.test(entry.slug)))) continue;
        let path = source.collection ? source.path + entry.slug : source.path;
        if (source.type === 'fitness-facility' && entry.slug?.startsWith('aquatics-')) {
          path = `/fitness/aquatics/${entry.slug.slice('aquatics-'.length)}`;
        }
        const url = canonicalUrl(entry.seo?.canonicalURL, path, origin);
        if (!url || excluded(url, settings)) continue;
        if (!pages.has(url)) {
          pages.set(url, {
            url,
            title: label,
            description: descriptionOf(entry),
            modified: entry.updatedAt,
            group: headings.get(source.section) || headings.get('/home') || label,
          });
        }
      }
    }
    return [...pages.values()];
  },

  async pages(settings: CrawlerSettings, origin: string): Promise<DiscoveryPage[]> {
    const entries = await this.readSources();
    return this.buildPagesFromEntries(entries, settings, origin);
  },

  async generate(file: DiscoveryFile): Promise<DiscoveryResponse> {
    const origin = siteOrigin(process.env.PUBLIC_SITE_URL);
    const settings = (await this.settings()) ?? {};
    const allowed = process.env.SITE_INDEXING_ALLOWED === 'true' && settings.allowIndexing === true;

    if (file === 'robots') {
      return { body: robots(settings, origin, allowed), status: 200, type: 'text/plain; charset=utf-8' };
    }
    if (file === 'sitemap' && (!allowed || settings.sitemapEnabled === false)) {
      return { body: sitemap([]), status: 200, type: 'application/xml; charset=utf-8' };
    }
    if ((file === 'llms' || file === 'llms-full') && (!allowed || settings.llmsEnabled === false)) {
      return { body: 'Not found\n', status: 404, type: 'text/plain; charset=utf-8' };
    }

    const cacheKey = `${file}|${origin}|${JSON.stringify(settings)}`;
    const now = Date.now();
    const cached = responseCache.get(cacheKey);

    const compute = async (): Promise<DiscoveryResponse> => {
      const entries = await readSourcesCached(() => this.readSources());
      const pages = this.buildPagesFromEntries(entries, settings, origin);
      if (file === 'sitemap') {
        return {
          body: sitemap(pages),
          status: 200,
          type: 'application/xml; charset=utf-8',
        };
      }
      const config = await strapi
        .documents(uid('site-config'))
        .findFirst({ status: 'published', populate: ['defaultSeo'] } as never);
      const site = config as unknown as { siteName?: string; defaultSeo?: { metaDescription?: string } } | null;
      const siteName = resolveSiteName(settings, site, pages);
      const homeRow = entries.find((e) => e.source.type === 'home-page')?.rows[0];
      const summary =
        site?.defaultSeo?.metaDescription?.trim() ||
        (homeRow ? descriptionOf(homeRow) : '') ||
        DEFAULT_CLUB_SUMMARY;

      if (file === 'llms') {
        return {
          body: llms(settings, pages, siteName, summary, origin),
          status: 200,
          type: 'text/plain; charset=utf-8',
        };
      }

      return await this.buildLlmsFullResponse(entries, pages, settings, siteName, summary, origin);
    };

    const refresh = (): Promise<DiscoveryResponse> => {
      const existing = responseCache.get(cacheKey);
      if (existing?.inflight) return existing.inflight;
      const p = compute()
        .then((value) => {
          const ts = Date.now();
          responseCache.set(cacheKey, {
            value,
            freshUntil: ts + DISCOVERY_FRESH_MS,
            staleUntil: ts + DISCOVERY_STALE_MS,
          });
          return value;
        })
        .finally(() => {
          const cur = responseCache.get(cacheKey);
          if (cur?.inflight === p) cur.inflight = undefined;
        });
      if (existing) {
        existing.inflight = p;
      }
      return p;
    };

    if (cached && now < cached.freshUntil) {
      return cached.value;
    }
    if (cached && now < cached.staleUntil) {
      void refresh().catch(() => {});
      return cached.value;
    }
    return await refresh();
  },

  async buildLlmsFullResponse(
    entries: SourceRows,
    pages: DiscoveryPage[],
    settings: CrawlerSettings,
    siteName: string,
    summary: string,
    origin: string,
  ): Promise<DiscoveryResponse> {
    // Build deep-context `/llms-full.txt` from published documents only.
    const [footerDoc, diningPageDoc, faqItems] = await Promise.all([
      strapi.documents(uid('footer')).findFirst({ status: 'published' } as never),
      strapi.documents(uid('dining-page')).findFirst({
        status: 'published',
        populate: {
          seo: true,
          clubFavorites: { populate: { cards: { populate: ['cta'] }, cta: true } },
          essentials: { populate: ['ctas'] },
        },
      } as never),
      (async () => {
        const list: Array<{
          question?: string;
          answer?: unknown;
          category?: string;
          faqCategory?: { name?: string; displayOrder?: number } | null;
        }> = [];
        for (let start = 0; ; start += 100) {
          const batch = (await strapi.documents(uid('faq-item')).findMany({
            status: 'published',
            populate: ['faqCategory'],
            sort: 'order:asc',
            start,
            limit: 100,
          } as never)) as typeof list;
          list.push(...batch);
          if (batch.length < 100) break;
        }
        return list;
      })(),
    ]);

    const resolveHttpUrl = (rawHref: string | undefined): string | undefined => {
      const trimmed = rawHref?.trim();
      if (!trimmed || !URL.canParse(trimmed, origin)) return undefined;
      const u = new URL(trimmed, origin);
      if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return undefined;
      return u.href;
    };

    const toServiceLink = (link?: { label?: string; href?: string } | null): DiscoveryServiceLink | null => {
      const label = plainText(link?.label);
      const url = resolveHttpUrl(link?.href);
      if (!label || !url) return null;
      return { label, url };
    };

    interface DiningPageEntry {
      seo?: { canonicalURL?: string };
      clubFavorites?: {
        heading?: string;
        subheading?: string;
        cards?: Array<{ heading?: string; description?: string; cta?: { label?: string; href?: string } }>;
        cta?: { label?: string; href?: string };
      };
      essentials?: {
        heading?: string;
        description?: string;
        ctas?: Array<{ label?: string; href?: string }>;
      };
    }

    const diningPage = diningPageDoc as unknown as DiningPageEntry | null;
    const diningUrl = canonicalUrl(diningPage?.seo?.canonicalURL, '/dining', origin);
    const orderingSections: DiscoveryOrderingSection[] = [];
    if (diningPage && diningUrl && !excluded(diningUrl, settings)) {
      const cf = diningPage.clubFavorites;
      if (cf) {
        const cfHeading = plainText(cf.heading) || 'Club Favorites';
        const cfAnchor = slugifyAnchor(cf.heading, 'club-favorites');
        const cfItems: DiscoveryOrderingSection['items'] = (cf.cards ?? [])
          .map((card): DiscoveryOrderingSection['items'][number] | null => {
            const name = plainText(card.heading);
            const description = plainText(card.description);
            const link = toServiceLink(card.cta);
            if (!name && !link) return null;
            return { name, description, links: link ? [link] : [] };
          })
          .filter((item): item is DiscoveryOrderingSection['items'][number] => Boolean(item));
        const sectionCta = toServiceLink(cf.cta);
        if (sectionCta) cfItems.push({ links: [sectionCta] });
        if (cfItems.length > 0) {
          orderingSections.push({
            heading: cfHeading,
            url: cfAnchor ? `${diningUrl}#${cfAnchor}` : diningUrl,
            description: plainText(cf.subheading),
            items: cfItems,
          });
        }
      }
      const ess = diningPage.essentials;
      if (ess) {
        const essHeading = plainText(ess.heading) || 'Essentials';
        const essAnchor = slugifyAnchor(ess.heading, 'essentials');
        const essLinks = (ess.ctas ?? [])
          .map((c) => toServiceLink(c))
          .filter((l): l is DiscoveryServiceLink => Boolean(l));
        if (essLinks.length > 0 || plainText(ess.description)) {
          orderingSections.push({
            heading: essHeading,
            url: essAnchor ? `${diningUrl}#${essAnchor}` : diningUrl,
            description: plainText(ess.description),
            items: essLinks.map((l) => ({ links: [l] })),
          });
        }
      }
    }

    const footer = footerDoc as unknown as { address?: string; phone?: string; email?: string } | null;
    const toVenueFact = (entry: ContentEntry, basePath: string): DiscoveryVenueFact | null => {
      const name = titleOf(entry);
      if (!name || !entry.slug || !/^[A-Za-z0-9_-]+$/.test(entry.slug)) return null;
      const path =
        basePath === '/fitness/' && entry.slug.startsWith('aquatics-')
          ? `/fitness/aquatics/${entry.slug.slice('aquatics-'.length)}`
          : `${basePath}${entry.slug}`;
      const url = canonicalUrl(entry.seo?.canonicalURL, path, origin);
      if (!url || excluded(url, settings)) return null;
      return {
        name,
        url,
        category: plainText(entry.cuisineType),
        locationLevel: plainText(entry.locationContact?.locationLevel || entry.locationLevel),
        dressCode: plainText(entry.dressCode),
        phone: plainText(entry.locationContact?.phone || entry.phone),
        email: plainText(entry.locationContact?.email || entry.email),
        menuUrl: entry.menuUrl ? (localUrl(entry.menuUrl, origin) ?? undefined) : undefined,
        description: descriptionOf(entry),
        hours: formatHours(entry.operatingHoursSections),
      };
    };

    const bySource = (type: string) => entries.find((e) => e.source.type === type)?.rows ?? [];
    const dining = bySource('restaurant')
      .map((r) => toVenueFact(r, '/dining/'))
      .filter((v): v is DiscoveryVenueFact => Boolean(v));
    const facilities = [
      ...bySource('fitness-facility').map((r) => toVenueFact(r, '/fitness/')),
      ...bySource('kids-experience').map((r) => toVenueFact(r, '/kids/')),
      ...bySource('event-space').map((r) => toVenueFact(r, '/event-spaces/')),
    ].filter((v): v is DiscoveryVenueFact => Boolean(v));

    const todaySg = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date());
    const upcomingEvents: DiscoveryEventFact[] = bySource('event')
      .filter((ev) => Boolean(ev.slug && /^[A-Za-z0-9_-]+$/.test(ev.slug) && (!ev.date || ev.date >= todaySg)))
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
      .slice(0, 30)
      .map((ev): DiscoveryEventFact | null => {
        const url = canonicalUrl(ev.seo?.canonicalURL, `/whats-on/${ev.slug}`, origin);
        if (!url || excluded(url, settings)) return null;
        return {
          title: titleOf(ev),
          url,
          date: plainText(ev.date),
          time: plainText(ev.time),
          location: plainText(ev.location),
          description: descriptionOf(ev),
        };
      })
      .filter((ev): ev is DiscoveryEventFact => Boolean(ev && ev.title));

    const faqs: DiscoveryFaqFact[] = faqItems
      .map((item) => ({
        category: plainText(item.faqCategory?.name || item.category || 'General') || 'General',
        order: item.faqCategory?.displayOrder ?? 999,
        question: plainText(item.question),
        answer: blocksToPlainText(item.answer, origin),
      }))
      .filter((f) => f.question.length > 0 && f.answer.length > 0)
      .sort((a, b) => a.order - b.order)
      .map(({ category, question, answer }) => ({ category, question, answer }));

    return {
      body: llmsFull({
        settings,
        pages,
        siteName,
        description: summary,
        origin,
        contact: footer
          ? {
              address: plainText(footer.address),
              phone: plainText(footer.phone),
              email: plainText(footer.email),
            }
          : undefined,
        dining,
        orderingSections,
        facilities,
        upcomingEvents,
        faqs,
      }),
      status: 200,
      type: 'text/plain; charset=utf-8',
    };
  },
  };
});
