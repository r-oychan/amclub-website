import type { RouteData } from './routes';
import type { PageSeo } from '../../frontend/src/lib/seo';
import { cleanPlainText } from './structured-data';

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function text(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === 'string') {
      const clean = cleanPlainText(v);
      if (clean) return clean;
    }
  }
  return undefined;
}

function mediaUrl(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  const rec = object(value);
  return typeof rec.url === 'string' && rec.url.trim() ? rec.url.trim() : undefined;
}

/** CMS headings and excerpts provide rich metadata when the optional SEO component is blank. */
export function routeMetadata(data: RouteData): {
  seo?: PageSeo;
  fallbackTitle: string;
  fallbackDescription?: string;
  fallbackImage?: string;
  openGraphType?: 'website' | 'article';
  publishedTime?: string;
} {
  if (data.kind === 'CoachDetail') {
    const { coach } = data.initialData;
    const bioHtml = 'bioHtml' in coach ? coach.bioHtml : undefined;
    const shortBio = 'shortBio' in coach ? coach.shortBio : undefined;
    return {
      fallbackTitle: coach.role ? `${coach.name} — ${coach.role}` : coach.name,
      fallbackDescription: text(coach.bio, bioHtml, shortBio),
      fallbackImage: mediaUrl(coach.photo),
    };
  }

  if (data.kind === 'NewsArticle') {
    const { article } = data.initialData;
    return {
      seo: article.seo ?? undefined,
      fallbackTitle: text(article.title) ?? 'Club News',
      fallbackDescription: text(article.excerpt, article.htmlBody?.html),
      fallbackImage: mediaUrl(article.image),
      openGraphType: 'article',
      publishedTime: article.date,
    };
  }

  if (data.kind === 'EventDetail') {
    const { event } = data.initialData;
    return {
      seo: event.seo ?? undefined,
      fallbackTitle: text(event.title) ?? 'Event',
      fallbackDescription: text(event.description, event.longDescription, event.subtitle),
      fallbackImage: mediaUrl(event.image),
    };
  }

  const initial = data.kind === 'VenueDetail' ? { venue: data.venue } : data.initialData;
  const page = object(Object.values(initial)[0]);
  const hero = object(page.hero);
  const intro = object(page.intro);
  const addressText = Array.isArray(page.address)
    ? (page.address as unknown[]).filter((x): x is string => typeof x === 'string').join(', ')
    : typeof page.address === 'string'
      ? page.address
      : undefined;

  return {
    seo: page.seo as PageSeo | undefined,
    fallbackTitle:
      text(
        page.title,
        page.name,
        page.heading,
        page.introHeading,
        hero.heading,
        page.individualHeading,
      ) ?? data.kind.replace(/([a-z])([A-Z])/g, '$1 $2'),
    fallbackDescription: text(
      page.shortDescription,
      page.description,
      page.subheading,
      page.subtitle,
      page.introBody,
      hero.subheading,
      intro.body,
      page.individualSubheading,
      page.promotionsIntro,
      page.body,
      addressText ? `Contact and directions for The American Club Singapore at ${addressText}.` : undefined,
    ),
    fallbackImage:
      mediaUrl(page.image) ??
      mediaUrl(page.heroImage) ??
      mediaUrl(hero.backgroundImage),
  };
}
