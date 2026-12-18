import type { Metadata } from 'next';
import type { PageSeo } from '../../frontend/src/lib/seo';
import type { SiteConfig } from './cms';
import { truncateAtWord } from './structured-data';

const DEFAULT_SITE_NAME = 'The American Club Singapore';
const DEFAULT_SITE_DESCRIPTION =
  'The American Club Singapore — a premier private family and social club at 10 Claymore Hill offering dining, fitness, wellness, youth programs, and community events.';

export function pageMetadata({
  seo,
  config,
  path,
  fallbackTitle,
  fallbackDescription,
  fallbackImage,
  openGraphType = 'website',
  publishedTime,
  preview,
}: {
  seo?: PageSeo | null;
  config: SiteConfig;
  path: string;
  fallbackTitle: string;
  fallbackDescription?: string;
  fallbackImage?: string;
  openGraphType?: 'website' | 'article';
  publishedTime?: string;
  preview: boolean;
}): Metadata {
  const origin = process.env.PUBLIC_SITE_URL;
  if (!origin) throw new Error('PUBLIC_SITE_URL must be configured');
  const siteName = config.siteName?.trim() || DEFAULT_SITE_NAME;

  const defaults = config.defaultSeo;
  const baseTitle = seo?.metaTitle?.trim() || fallbackTitle;
  const title = baseTitle.includes(siteName) ? baseTitle : `${baseTitle} | ${siteName}`;
  const rawDescription =
    seo?.metaDescription?.trim() ||
    (path === '/home'
      ? defaults?.metaDescription?.trim() || fallbackDescription?.trim()
      : fallbackDescription?.trim() || defaults?.metaDescription?.trim()) ||
    DEFAULT_SITE_DESCRIPTION;
  const description = rawDescription ? truncateAtWord(rawDescription, 200) : undefined;
  const canonical = seo?.canonicalURL || `${origin}${path}`;
  const image = seo?.metaImage?.url || fallbackImage || defaults?.metaImage?.url;
  const images = image ? [new URL(image, origin).href] : undefined;

  return {
    robots: preview ? { index: false, follow: false } : undefined,
    title,
    description,
    metadataBase: new URL(origin),
    alternates: { canonical },
    openGraph:
      openGraphType === 'article'
        ? {
            title,
            description,
            url: canonical,
            siteName,
            locale: 'en_SG',
            type: 'article',
            ...(publishedTime ? { publishedTime } : {}),
            images,
          }
        : {
            title,
            description,
            url: canonical,
            siteName,
            locale: 'en_SG',
            type: 'website',
            images,
          },
    twitter: {
      card: images ? 'summary_large_image' : 'summary',
      title,
      description,
      images,
    },
  };
}
