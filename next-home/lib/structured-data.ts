import 'server-only';
import type { SiteConfig } from './cms';
import type { RouteData } from './routes';
import type { StrapiHomePage } from '../../frontend/src/lib/home-types';
import type { StrapiAboutPage } from '../../frontend/src/pages/AboutPage';
import type { StrapiHeader } from '../../frontend/src/hooks/useHeaderData';
import type { StrapiFooter } from '../../frontend/src/hooks/useFooterData';

const DEFAULT_SITE_NAME = 'The American Club Singapore';

export function cleanPlainText(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]+/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateAtWord(input: string, maxLength = 220): string {
  const clean = cleanPlainText(input);
  if (clean.length <= maxLength) return clean;
  const slice = clean.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLength * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,:;.\s-]+$/, '')}...`;
}

export function plainTextFromBlocks(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return cleanPlainText(value);
  if (!Array.isArray(value)) return '';

  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const rec = node as Record<string, unknown>;
    if (typeof rec.text === 'string' && rec.text.trim()) {
      parts.push(rec.text.trim());
    }
    if (Array.isArray(rec.children)) {
      for (const child of rec.children) walk(child);
    }
  };

  for (const block of value) {
    const before = parts.length;
    walk(block);
    if (parts.length > before) parts.push('\n');
  }
  return cleanPlainText(parts.join(' '));
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function resolveAbsoluteUrl(origin: string, rawUrl?: string | null): string | undefined {
  if (!rawUrl?.trim()) return undefined;
  try {
    const url = new URL(rawUrl.trim(), origin);
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function compactRecord(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

export function buildOrganizationNode({
  origin,
  siteName,
  header,
  footer,
  description,
}: {
  origin: string;
  siteName: string;
  header?: StrapiHeader;
  footer?: StrapiFooter;
  description?: string;
}): Record<string, unknown> {
  const logo = resolveAbsoluteUrl(origin, header?.logo?.url ?? footer?.logo?.url ?? '/branding/logo.webp');
  const sameAs = (footer?.socials ?? [])
    .map((s) => s.href?.trim())
    .filter((href): href is string => Boolean(href && /^https?:\/\//i.test(href)));

  return compactRecord({
    '@type': ['Organization', 'SportsActivityLocation'],
    '@id': `${origin}/#organization`,
    name: siteName,
    url: `${origin}/home`,
    logo,
    description: description ? truncateAtWord(description, 300) : undefined,
    telephone: footer?.phone?.trim(),
    email: footer?.email?.trim(),
    address: footer?.address?.trim()
      ? {
          '@type': 'PostalAddress',
          streetAddress: footer.address.trim(),
          addressLocality: 'Singapore',
          addressCountry: 'SG',
        }
      : undefined,
    sameAs,
  });
}

function buildWebSiteNode(origin: string, siteName: string): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: origin,
    name: siteName,
    inLanguage: 'en-SG',
    publisher: { '@id': `${origin}/#organization` },
  };
}

interface QaPair {
  question: string;
  answer: string;
}

function buildFaqNode(canonical: string, pairs: QaPair[]): Record<string, unknown> | null {
  const valid = pairs
    .map((p) => ({
      question: cleanPlainText(p.question),
      answer: cleanPlainText(p.answer),
    }))
    .filter((p) => p.question.length > 0 && p.answer.length > 0);
  if (valid.length === 0) return null;

  return {
    '@type': 'FAQPage',
    '@id': `${canonical}#faqpage`,
    mainEntity: valid.map((p) => ({
      '@type': 'Question',
      name: p.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: p.answer,
      },
    })),
  };
}

const SECTION_LABELS: Record<string, { name: string; path: string }> = {
  about: { name: 'About', path: '/about' },
  dining: { name: 'Dining & Retail', path: '/dining' },
  fitness: { name: 'Fitness & Wellness', path: '/fitness' },
  kids: { name: 'Kids', path: '/kids' },
  'event-spaces': { name: 'Private Events & Catering', path: '/event-spaces' },
  membership: { name: 'Membership', path: '/membership' },
  'whats-on': { name: "What's On", path: '/whats-on' },
  faq: { name: 'FAQ', path: '/faq' },
  'privacy-statement': { name: 'Privacy Statement', path: '/privacy-statement' },
};

const COACH_PARENT_LABELS: Record<string, { name: string; path: string }> = {
  aquatics: { name: 'Aquatics', path: '/fitness/aquatics' },
  tennis: { name: 'Tennis', path: '/fitness/tennis' },
  squash: { name: 'Squash', path: '/fitness/squash' },
  gym: { name: 'Gym', path: '/fitness/gym' },
  pilates: { name: 'Pilates', path: '/fitness/pilates' },
};

function buildBreadcrumbNode(
  origin: string,
  path: string,
  currentTitle: string,
): Record<string, unknown> {
  const crumbs: Array<{ name: string; item: string }> = [
    { name: 'Home', item: `${origin}/home` },
  ];

  const segments = path.split('/').filter(Boolean);
  if (segments[0] === 'home-sub') {
    if (segments[1] === 'club-news' && segments[2]) {
      crumbs.push({ name: 'Club News', item: `${origin}/home-sub/news` });
    }
  } else if (segments[0] === 'coaches' && segments.length === 3) {
    crumbs.push({ name: 'Fitness & Wellness', item: `${origin}/fitness` });
    const parent = COACH_PARENT_LABELS[segments[1]];
    if (parent) crumbs.push({ name: parent.name, item: `${origin}${parent.path}` });
  } else if (segments[0] && SECTION_LABELS[segments[0]] && segments.length > 1) {
    const parent = SECTION_LABELS[segments[0]];
    crumbs.push({ name: parent.name, item: `${origin}${parent.path}` });
    if (segments[0] === 'fitness' && segments[1] === 'aquatics' && segments.length === 3) {
      crumbs.push({ name: 'Aquatics', item: `${origin}/fitness/aquatics` });
    }
  }

  const canonical = `${origin}${path}`;
  crumbs.push({ name: currentTitle, item: canonical });

  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    itemListElement: crumbs.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      item: c.item,
    })),
  };
}

export function buildHomeJsonLd({
  origin,
  home,
  config,
  header,
  footer,
}: {
  origin: string;
  home: StrapiHomePage;
  config: SiteConfig;
  header: StrapiHeader;
  footer: StrapiFooter;
}): Record<string, unknown> {
  const siteName = config.siteName?.trim() || DEFAULT_SITE_NAME;
  const description =
    home.seo?.metaDescription?.trim() ||
    config.defaultSeo?.metaDescription?.trim() ||
    home.aboutSection?.funFactIntro ||
    home.aboutSection?.heading;

  const graph: Record<string, unknown>[] = [
    buildOrganizationNode({ origin, siteName, header, footer, description }),
    buildWebSiteNode(origin, siteName),
  ];

  const faqPairs: QaPair[] = (home.faq?.items ?? []).map((item) => ({
    question: item.question,
    answer: plainTextFromBlocks(item.answer),
  }));
  const faqNode = buildFaqNode(`${origin}/home`, faqPairs);
  if (faqNode) graph.push(faqNode);

  return { '@context': 'https://schema.org', '@graph': graph };
}

export function buildAboutJsonLd({
  origin,
  page,
  config,
  header,
  footer,
}: {
  origin: string;
  page: StrapiAboutPage;
  config: SiteConfig;
  header: StrapiHeader;
  footer: StrapiFooter;
}): Record<string, unknown> {
  const siteName = config.siteName?.trim() || DEFAULT_SITE_NAME;
  const canonical = `${origin}/about`;
  const title = cleanPlainText(page.seo?.metaTitle || page.title || page.hero?.heading) || 'About';
  const description =
    cleanPlainText(
      page.seo?.metaDescription ||
        page.hero?.subheading ||
        page.heritage?.body ||
        page.visionMission?.mission,
    ) || undefined;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode({ origin, siteName, header, footer, description }),
      {
        '@type': 'AboutPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: title,
        ...(description ? { description: truncateAtWord(description, 300) } : {}),
        isPartOf: { '@id': `${origin}/#website` },
        mainEntity: { '@id': `${origin}/#organization` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
      },
      buildBreadcrumbNode(origin, '/about', title),
    ],
  };
}

export function buildRouteJsonLd({
  origin,
  path,
  data,
  config,
  header,
  footer,
  title,
  description,
  image,
}: {
  origin: string;
  path: string;
  data: RouteData;
  config: SiteConfig;
  header: StrapiHeader;
  footer: StrapiFooter;
  title: string;
  description?: string;
  image?: string;
}): Record<string, unknown> {
  const siteName = config.siteName?.trim() || DEFAULT_SITE_NAME;
  const canonical = `${origin}${path}`;
  const resolvedImage = resolveAbsoluteUrl(origin, image);
  const breadcrumb = buildBreadcrumbNode(origin, path, title);
  const pageType =
    data.kind === 'ContactUs'
      ? 'ContactPage'
      : ['WhatsOn', 'News', 'Gallery', 'DiningPromotions'].includes(data.kind)
        ? 'CollectionPage'
        : 'WebPage';

  const graph: Record<string, unknown>[] = [
    buildOrganizationNode({ origin, siteName, header, footer }),
    compactRecord({
      '@type': pageType,
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: title,
      description: description ? truncateAtWord(description, 300) : undefined,
      primaryImageOfPage: resolvedImage,
      inLanguage: 'en-SG',
      isPartOf: { '@id': `${origin}/#website` },
      breadcrumb: { '@id': `${canonical}#breadcrumb` },
    }),
    breadcrumb,
  ];

  if (data.kind === 'Faq') {
    const faqNode = buildFaqNode(
      canonical,
      data.initialData.items.map((it) => ({
        question: it.question,
        answer: plainTextFromBlocks(it.answer),
      })),
    );
    if (faqNode) graph.push(faqNode);
  } else if (data.kind === 'VenueDetail') {
    const { venue, section } = data;
    if (venue.faq?.length) {
      const faqNode = buildFaqNode(
        canonical,
        venue.faq.map((it) => ({
          question: it.question,
          answer: it.answer ? cleanPlainText(it.answer) : plainTextFromBlocks(it.answerBlocks),
        })),
      );
      if (faqNode) graph.push(faqNode);
    }
    if (section === 'dining') {
      const menuCta = (venue.ctas ?? []).find((c) => /\.pdf($|\?)/i.test(c.href) || /menu/i.test(c.label));
      graph.push(
        compactRecord({
          '@type': 'Restaurant',
          '@id': `${canonical}#restaurant`,
          name: venue.name,
          description: cleanPlainText(venue.description),
          url: canonical,
          image: resolvedImage,
          servesCuisine: venue.cuisineType,
          hasMenu: resolveAbsoluteUrl(origin, menuCta?.href),
          telephone: venue.locationContact?.phone ?? venue.phone,
          email: venue.locationContact?.email ?? venue.email,
          parentOrganization: { '@id': `${origin}/#organization` },
        }),
      );
    }
  } else if (data.kind === 'EventDetail') {
    const { event } = data.initialData;
    graph.push(
      compactRecord({
        '@type': 'Event',
        '@id': `${canonical}#event`,
        name: event.title,
        description: cleanPlainText(event.description || event.longDescription),
        startDate: event.date,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        url: canonical,
        image: resolveAbsoluteUrl(origin, event.image?.url) ?? resolvedImage,
        location: compactRecord({
          '@type': 'Place',
          name: event.location || siteName,
          address: footer.address?.trim()
            ? {
                '@type': 'PostalAddress',
                streetAddress: footer.address.trim(),
                addressLocality: 'Singapore',
                addressCountry: 'SG',
              }
            : undefined,
        }),
        organizer: { '@id': `${origin}/#organization` },
      }),
    );
  } else if (data.kind === 'NewsArticle') {
    const { article } = data.initialData;
    graph.push(
      compactRecord({
        '@type': 'NewsArticle',
        '@id': `${canonical}#article`,
        headline: article.title,
        description: cleanPlainText(article.excerpt || article.htmlBody?.html),
        datePublished: article.date,
        image: resolveAbsoluteUrl(origin, article.image?.url) ?? resolvedImage,
        mainEntityOfPage: canonical,
        author: { '@id': `${origin}/#organization` },
        publisher: { '@id': `${origin}/#organization` },
      }),
    );
  } else if (data.kind === 'CoachDetail') {
    const { coach } = data.initialData;
    const photoUrl = typeof coach.photo === 'string' ? coach.photo : coach.photo?.url;
    const coachBio =
      coach.bio ??
      ('bioHtml' in coach ? coach.bioHtml : undefined) ??
      ('shortBio' in coach ? coach.shortBio : undefined);
    graph.push(
      compactRecord({
        '@type': 'Person',
        '@id': `${canonical}#person`,
        name: coach.name,
        jobTitle: coach.role,
        description: cleanPlainText(coachBio),
        image: resolveAbsoluteUrl(origin, photoUrl),
        url: canonical,
        worksFor: { '@id': `${origin}/#organization` },
      }),
    );
  }

  return { '@context': 'https://schema.org', '@graph': graph };
}
