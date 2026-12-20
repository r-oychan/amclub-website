import 'server-only';
import { cache } from 'react';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { StrapiHomePage, StrapiEvent } from '../../frontend/src/lib/home-types';
import type { StrapiHeader } from '../../frontend/src/hooks/useHeaderData';
import type { StrapiFooter } from '../../frontend/src/hooks/useFooterData';
import type { PageSeo } from '../../frontend/src/lib/seo';

export interface SiteConfig extends Partial<import("../../frontend/src/hooks/useSiteCopy").SiteCopy> {
  siteName?: string | null;
  googleTagId?: string | null;
  googleAnalyticsId?: string | null;
  defaultSeo?: PageSeo | null;
}

export class CmsHttpError extends Error {
  constructor(public readonly status: number, endpoint: string) { super(`CMS ${endpoint} returned ${status}`); }
}
export class CmsEmptyError extends Error {}

export async function fetchPublished<T>(endpoint: string, params?: Record<string, string>, preview?: { token: string; status: string }): Promise<T> {
  const origin = process.env.STRAPI_INTERNAL_URL;
  if (!origin) throw new Error('STRAPI_INTERNAL_URL must be configured');
  const url = new URL(`/api${endpoint}`, origin);
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
  url.searchParams.set('status', preview?.status ?? 'published');
  const response = await fetch(url, { cache: 'no-store', headers: preview ? { Authorization: `Bearer ${preview.token}` } : undefined, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new CmsHttpError(response.status, endpoint);
  const result: { data: T | null } = await response.json();
  if (!result.data) throw new CmsEmptyError(`CMS ${endpoint} has no published content`);
  return result.data;
}

interface SiteDataSnapshot {
  header: StrapiHeader;
  footer: StrapiFooter;
  config: SiteConfig;
}

const SITE_DATA_TTL_MS = 15_000;
let cachedPublicSiteData: { value: SiteDataSnapshot; expiresAt: number; refreshing?: Promise<SiteDataSnapshot> } | null = null;

async function fetchSiteDataUncached(preview?: ReturnType<typeof resolvePreview>): Promise<SiteDataSnapshot> {
  const [header, footer, config] = await Promise.all([
    fetchPublished<StrapiHeader>('/header', { 'populate[logo]': 'true', 'populate[navItems][populate][columns][populate]': '*', 'populate[ctaButton]': '*' }, preview),
    fetchPublished<StrapiFooter>('/footer', { 'populate[logo]': 'true', 'populate[columns][populate][links]': '*', 'populate[socials]': '*', 'populate[legalLinks]': '*' }, preview),
    fetchPublished<SiteConfig>('/site-config', undefined, preview),
  ]);
  return { header, footer, config };
}

function safeStringEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.byteLength === bufB.byteLength && timingSafeEqual(bufA, bufB);
}

export function derivePreviewUrlTicket(rawToken: string): string {
  return createHmac('sha256', rawToken).update('amclub-preview-url-v1').digest('hex');
}

export function resolvePreview(token?: string, requestedStatus?: string) {
  const expected = process.env.PREVIEW_TOKEN;
  const expectedTicket = expected ? derivePreviewUrlTicket(expected) : '';
  const valid = Boolean(
    token &&
      expected &&
      (safeStringEquals(token, expectedTicket) || safeStringEquals(token, expected)),
  );
  if (token && !valid) throw new Error('Invalid CMS preview token');
  const preview = valid ? { token: expected!, status: requestedStatus === 'published' ? 'published' : 'draft' } : undefined;
  return preview;
}

export const getSiteData = cache(async (token?: string, status?: string): Promise<SiteDataSnapshot> => {
  const preview = resolvePreview(token, status);
  if (preview) return fetchSiteDataUncached(preview);

  const now = Date.now();
  if (cachedPublicSiteData && now < cachedPublicSiteData.expiresAt) {
    return cachedPublicSiteData.value;
  }
  if (cachedPublicSiteData) {
    if (!cachedPublicSiteData.refreshing) {
      cachedPublicSiteData.refreshing = fetchSiteDataUncached()
        .then((fresh) => {
          cachedPublicSiteData = { value: fresh, expiresAt: Date.now() + SITE_DATA_TTL_MS };
          return fresh;
        })
        .catch(() => {
          if (cachedPublicSiteData) cachedPublicSiteData.refreshing = undefined;
          return cachedPublicSiteData!.value;
        });
    }
    return cachedPublicSiteData.value;
  }
  const fresh = await fetchSiteDataUncached();
  cachedPublicSiteData = { value: fresh, expiresAt: Date.now() + SITE_DATA_TTL_MS };
  return fresh;
});

export const getHomeData = cache(async (token?: string, requestedStatus?: string) => {
  const preview = resolvePreview(token, requestedStatus);
  const read = <T,>(endpoint: string, params?: Record<string, string>) => fetchPublished<T>(endpoint, params, preview);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date());
  const eventParams = { 'sort[0]': 'date:asc', 'populate[image]': 'true', 'populate[category]': 'true', 'filters[date][$gte]': today, 'pagination[limit]': '9' };
  const [home, curated, fallbackEvents, site] = await Promise.all([
    read<StrapiHomePage>('/home-page'),
    read<StrapiEvent[]>('/events', { ...eventParams, 'filters[featuredOnHomepage][$eq]': 'true' }),
    read<StrapiEvent[]>('/events', eventParams),
    getSiteData(token, requestedStatus),
  ]);
  const events = curated.length ? curated : fallbackEvents;
  return { home, events, header: site.header, footer: site.footer, config: site.config };
});

/** Detail routes may be absent; transport/server errors must still reach the error boundary. */
export async function fetchOptional<T>(endpoint: string, params?: Record<string, string>, preview?: ReturnType<typeof resolvePreview>): Promise<T | null> {
  try { return await fetchPublished<T>(endpoint, params, preview); }
  catch (error) {
    if (error instanceof CmsEmptyError || (error instanceof CmsHttpError && error.status === 404)) return null;
    throw error;
  }
}
