import { pageMetadata } from '../../lib/metadata';
import type { Metadata } from 'next';
import { getHomeData } from '../../lib/cms';
import { buildHomeJsonLd } from '../../lib/structured-data';
import { HomeClient } from '../home-client';
import { JsonLd } from '../json-ld';

type PageProps = { searchParams: Promise<{ preview?: string; status?: string }> };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const query = await searchParams;
  const { home, config } = await getHomeData(query.preview, query.status);
  return pageMetadata({
    seo: home.seo,
    config,
    path: '/home',
    fallbackTitle: 'A Home Away From Home',
    fallbackDescription: home.hero?.subheading || home.aboutSection?.funFactIntro || home.aboutSection?.heading,
    fallbackImage: home.hero?.backgroundImage?.url ?? home.hero?.slides?.[0]?.backgroundImage?.url,
    preview: Boolean(query.preview),
  });
}

export default async function HomePage({ searchParams }: PageProps) {
  const query = await searchParams;
  const preview = Boolean(query.preview);
  const { home, events, header, footer, config } = await getHomeData(query.preview, query.status);
  const origin = process.env.PUBLIC_SITE_URL;
  return (
    <>
      {!preview && origin && (
        <JsonLd data={buildHomeJsonLd({ origin, home, config, header, footer })} />
      )}
      <HomeClient home={home} events={events} header={header} footer={footer} copy={config} preview={preview} />
    </>
  );
}
