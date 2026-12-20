import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { createSlugger, slugifyAnchor } from '../lib/anchor';
import { fetchAPI, STRAPI_URL } from '../lib/api';
import { DetailHeroBanner } from '../components/detail/DetailHeroBanner';
import { DetailBreadcrumb } from '../components/detail/DetailBreadcrumb';
import { PageFade } from '../components/shared/PageFade';
import { usePageSeo } from '../hooks/usePageSeo';
import type { PageSeo } from '../lib/seo';

type StrapiMedia = { id: number; url: string; alternativeText?: string | null };

export interface StrapiNewsArticle {
  documentId: string;
  title: string;
  slug: string;
  date?: string;
  excerpt?: string;
  category?: string;
  image?: StrapiMedia;
  htmlBody?: { html?: string } | null;
  seo?: PageSeo | null;
}

const mediaUrl = (m?: StrapiMedia | null): string | undefined => {
  if (!m?.url) return undefined;
  if (/^https?:/i.test(m.url)) return m.url;
  return `${STRAPI_URL}${m.url}`;
};

const ARTICLE_SANITIZE_SCHEMA = {
  ...defaultSchema,
  clobberPrefix: '',
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'figure',
    'figcaption',
    'u',
  ],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] ?? []), 'className', 'id', 'data*'],
    a: [...(defaultSchema.attributes?.a ?? []), 'href', 'title', 'target', 'rel'],
    img: [...(defaultSchema.attributes?.img ?? []), 'src', 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
    td: [...(defaultSchema.attributes?.td ?? []), 'colSpan', 'rowSpan'],
    th: [...(defaultSchema.attributes?.th ?? []), 'colSpan', 'rowSpan'],
  },
};

const injectHeadingAnchors = (rawHtml: string): string => {
  if (!rawHtml) return '';
  const slug = createSlugger();
  return rawHtml.replace(
    /<(h[1-4])(\b[^>]*)>([\s\S]*?)<\/\1>/gi,
    (match, tag: string, attrs: string, inner: string) => {
      if (/\bid\s*=/i.test(attrs)) return match;
      const text = inner
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&#0*39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .trim();
      const id = slug(text);
      if (!id) return match;
      const spy = tag.toLowerCase() === 'h2' ? ' data-spy-anchor="true"' : '';
      return `<${tag}${attrs} id="${id}" data-anchor-heading=""${spy}>${inner}</${tag}>`;
    },
  );
};

export interface NewsArticleInitialData { article: StrapiNewsArticle }

export default function NewsArticlePage({ initialData }: { initialData?: NewsArticleInitialData } = {}) {
  const { slug } = useParams<{ slug: string }>();
  const [article, setArticle] = useState<StrapiNewsArticle | null>(initialData?.article ?? null);
  const [loaded, setLoaded] = useState(Boolean(initialData));
  usePageSeo(article ? (article.seo ?? { metaTitle: article.title }) : null, !initialData);

  useEffect(() => {
    if (initialData) return;
    if (!slug) return;
    let cancelled = false;
    (async () => {
      const list = await fetchAPI<StrapiNewsArticle[]>('/news-articles', {
        'filters[slug][$eq]': slug,
        'populate[image]': 'true',
        'populate[htmlBody]': 'true',
        'pagination[limit]': '1',
      });
      if (cancelled) return;
      setArticle(list?.[0] ?? null);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [slug, initialData]);

  if (!loaded) return <PageFade loaded={false}>{null}</PageFade>;

  if (!article) {
    return (
      <PageFade loaded={true}>
        <DetailHeroBanner />
        <DetailBreadcrumb parentLabel="Club News" parentHref="/home-sub/news" currentName="Not Found" />
        <section className="bg-bg pb-[120px]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-10 text-center">
            <h1 className="font-heading text-primary mb-4" style={{ fontSize: '32px', fontWeight: 300, fontStyle: 'italic' }}>
              Article not found
            </h1>
            <Link to="/home-sub/news" className="text-accent underline">Back to Club News</Link>
          </div>
        </section>
      </PageFade>
    );
  }

  const html = injectHeadingAnchors(article.htmlBody?.html ?? '');
  const titleId = slugifyAnchor(article.title, 'article');

  return (
    <PageFade loaded={loaded}>
      <DetailHeroBanner imageUrl={mediaUrl(article.image)} />

      <DetailBreadcrumb parentLabel="Club News" parentHref="/home-sub/news" currentName={article.title} />

      <article className="bg-bg pb-[120px]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-10">
          <header className="mb-10">
            <div className="flex items-center gap-3 text-xs mb-4">
              {article.date && <span className="text-secondary font-bold uppercase tracking-wide">{article.date}</span>}
              {article.category && <span className="text-primary/60 uppercase tracking-wide">{article.category}</span>}
            </div>
            <h1
              id={titleId}
              data-anchor-heading={titleId ? '' : undefined}
              className="font-heading text-primary"
              style={{ fontSize: '38.4px', fontWeight: 300, fontStyle: 'italic', letterSpacing: '-1.152px', lineHeight: '42.24px' }}
            >
              {article.title}
            </h1>
            {article.excerpt && (
              <p className="text-text-dark mt-4" style={{ fontSize: '19.2px', lineHeight: '26.88px' }}>
                {article.excerpt}
              </p>
            )}
          </header>

          {html ? (
            <div className="article-html">
              <ReactMarkdown rehypePlugins={[rehypeRaw, [rehypeSanitize, ARTICLE_SANITIZE_SCHEMA]]}>
                {html}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="text-text-dark/70">No content yet.</p>
          )}
        </div>
      </article>
    </PageFade>
  );
}
