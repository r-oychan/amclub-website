import { getRouteData } from '../../lib/routes';
import { getSiteData } from '../../lib/cms';
import { pageMetadata } from '../../lib/metadata';
import { routeMetadata } from '../../lib/route-metadata';
import { buildRouteJsonLd } from '../../lib/structured-data';
import { SiteShell } from '../site-shell';
import { RouteContent } from '../route-content';
import { JsonLd } from '../json-ld';

type Props = { params: Promise<{ path: string[] }>; searchParams: Promise<{ preview?: string; status?: string }> };
export const dynamic = 'force-dynamic';

async function load(props: Props) {
  const [{ path }, query] = await Promise.all([props.params, props.searchParams]);
  const [data, site] = await Promise.all([
    getRouteData(path.join('/'), query.preview, query.status),
    getSiteData(query.preview, query.status),
  ]);
  return { path: `/${path.join('/')}`, data, site, preview: Boolean(query.preview) };
}

export async function generateMetadata(props: Props) {
  const { data, site, path, preview } = await load(props);
  return pageMetadata({ ...routeMetadata(data), config: site.config, path, preview });
}

export default async function Page(props: Props) {
  const { data, site, path, preview } = await load(props);
  const origin = process.env.PUBLIC_SITE_URL;
  const meta = routeMetadata(data);
  return (
    <>
      {!preview && origin && (
        <JsonLd
          data={buildRouteJsonLd({
            origin,
            path,
            data,
            config: site.config,
            header: site.header,
            footer: site.footer,
            title: meta.seo?.metaTitle?.trim() || meta.fallbackTitle,
            description: meta.seo?.metaDescription?.trim() || meta.fallbackDescription,
            image: meta.seo?.metaImage?.url || meta.fallbackImage,
          })}
        />
      )}
      <SiteShell header={site.header} footer={site.footer} copy={site.config} preview={preview}>
        <RouteContent data={data} />
      </SiteShell>
    </>
  );
}
