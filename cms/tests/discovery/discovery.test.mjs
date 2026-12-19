import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';
import Koa from 'koa';

const require = createRequire(import.meta.url);
const format = require('../../src/api/crawler-settings/utils/discovery-format.ts');
const createService = require('../../src/api/crawler-settings/services/crawler-settings.ts').default;
const createController = require('../../src/api/crawler-settings/controllers/crawler-settings.ts').default;
const { SOURCES } = require('../../src/api/crawler-settings/services/crawler-settings.ts');
const origin = 'https://club.example';
const settings = { allowIndexing: true, sitemapEnabled: true, llmsEnabled: true };

function fixture() {
  const rows = new Map();
  const reads = [];
  const contentTypes = {};
  for (const source of SOURCES) {
    const uid = `api::${source.type}.${source.type}`;
    const schema = JSON.parse(readFileSync(new URL(`../../src/api/${source.type}/content-types/${source.type}/schema.json`, import.meta.url)));
    contentTypes[uid] = { ...schema, uid };
    rows.set(uid, []);
  }
  for (const extra of ['crawler-settings', 'site-config', 'footer', 'faq-item']) {
    const uid = `api::${extra}.${extra}`;
    const schema = JSON.parse(readFileSync(new URL(`../../src/api/${extra}/content-types/${extra}/schema.json`, import.meta.url)));
    contentTypes[uid] = { ...schema, uid };
  }
  const settingsUid = 'api::crawler-settings.crawler-settings';
  rows.set(settingsUid, [settings]);
  rows.set('api::site-config.site-config', [{ siteName: 'Fixture Club', defaultSeo: { metaDescription: 'A community in Singapore.' } }]);
  rows.set('api::footer.footer', [{ address: '10 Claymore Hill, Singapore', phone: '+65 6737 3411', email: 'info@amclub.org.sg' }]);
  rows.set('api::faq-item.faq-item', [
    {
      question: 'Who can join the Club?',
      answer: [{ type: 'paragraph', children: [{ type: 'text', text: 'Membership is open to all nationalities.' }] }],
      faqCategory: { name: 'Membership', displayOrder: 1 },
    },
  ]);
  const populatable = new Set(['component', 'relation', 'media', 'dynamiczone']);
  const validateQuery = (uid, params = {}) => {
    const attrs = contentTypes[uid]?.attributes ?? {};
    for (const f of params.fields ?? []) {
      if (f === 'updatedAt') continue;
      assert.ok(f in attrs && !populatable.has(attrs[f].type), `${uid} scalar field "${f}" must not be a relation/component`);
    }
    const popKeys = Array.isArray(params.populate) ? params.populate : Object.keys(params.populate ?? {});
    for (const p of popKeys) {
      assert.ok(p in attrs && populatable.has(attrs[p].type), `${uid} populate "${p}" must be a relation/component/media/dynamiczone (got ${attrs[p]?.type})`);
    }
  };
  const strapi = {
    contentTypes,
    contentType: (uid) => contentTypes[uid],
    documents: (uid) => ({
      async findFirst(params) { validateQuery(uid, params); reads.push({ uid, ...params }); return rows.get(uid)?.[0] ?? null; },
      async findMany(params) { validateQuery(uid, params); reads.push({ uid, ...params }); return (rows.get(uid) ?? []).slice(params.start, params.start + params.limit); },
    }),
    log: { error() {} },
  };
  const service = createService({ strapi });
  strapi.service = () => service;
  return { strapi, service, rows, reads };
}

test('robots protects unconfigured/nonproduction sites, allows AI search/crawlers by default, and respects editor overrides', () => {
  assert.equal(format.robots(settings, origin, false), 'User-agent: *\nDisallow: /\n');
  assert.equal(format.robots({}, origin, true), 'User-agent: *\nDisallow: /\n');

  const defaultRobots = format.robots(settings, origin, true);
  for (const bot of ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot', 'Google-Extended', 'GPTBot', 'ClaudeBot']) {
    assert.match(defaultRobots, new RegExp(`User-agent: ${bot}\\nAllow: /`));
  }

  const body = format.robots({ ...settings, robotsRules: [{ userAgent: 'GPTBot', disallowPaths: '/\nSitemap: https://injected.example' }] }, origin, true);
  assert.match(body, /User-agent: \*/);
  assert.match(body, /User-agent: GPTBot\nDisallow: \/admin[\s\S]*Disallow: \//);
  assert.doesNotMatch(body, /User-agent: GPTBot\nAllow: \//);
  assert.match(body, /User-agent: OAI-SearchBot\nAllow: \//);
  assert.match(body, /Disallow: \/admin/);
  assert.match(body, /Disallow: \/\*\?\*preview=\*/);
  assert.match(body, /Sitemap: https:\/\/club.example\/sitemap.xml/);
  assert.doesNotMatch(body, /injected/);
});

test('sitemap and Markdown escape CMS content, truncate cleanly at word boundaries, and keep canonicals local', () => {
  const longText = `${'word '.repeat(55)}tailword`;
  const pages = [{ url: `${origin}/example`, title: 'Title [unsafe]', description: `<b>CMS</b> description ${longText}`, modified: '2026-10-04T00:00:00Z', group: 'Club' }];
  const xml = format.sitemap(pages);
  assert.match(xml, /<lastmod>2026-10-04T00:00:00.000Z<\/lastmod>/);
  assert.doesNotMatch(format.sitemap([{ ...pages[0], modified: 'invalid' }]), /lastmod/);
  assert.match(format.sitemap([{ ...pages[0], url: `${origin}/a&b` }]), /a&amp;b/);
  const md = format.llms({ llmsSummary: 'CMS summary' }, pages, 'Fixture Club', undefined, origin);
  assert.match(md, /^# Fixture Club\n\n> CMS summary/);
  assert.match(md, /\[llms-full\.txt\]\(<https:\/\/club\.example\/llms-full\.txt>\)/);
  assert.ok(md.includes('Title \\[unsafe\\]'));
  assert.match(md, /CMS description/);
  assert.match(md, /\.\.\.$/m, 'truncates cleanly at word boundary with ellipsis');
  assert.equal(format.canonicalUrl('https://other.example/a', '/a', origin), undefined);
  assert.equal(format.canonicalUrl('/a?preview=token', '/a', origin), undefined);
  assert.equal(format.canonicalUrl('/canonical', '/alias', origin), `${origin}/canonical`);
  assert.equal(format.localUrl('//other.example/a', origin), undefined);
  assert.throws(() => format.siteOrigin('https://user:password@club.example'));
});

test('all published page families, pagination, nested routes, exclusions, canonical dedup and freshness', async () => {
  const { service, rows, reads } = fixture();
  for (const source of SOURCES.filter((source) => !source.collection)) rows.set(`api::${source.type}.${source.type}`, [{ title: source.type, updatedAt: '2026-10-01T00:00:00Z' }]);
  rows.set('api::event.event', Array.from({ length: 205 }, (_, i) => ({ title: `Event ${i}`, slug: `event-${i}` })));
  rows.set('api::fitness-facility.fitness-facility', [{ name: 'Swim School', slug: 'aquatics-swimamerica' }]);
  rows.set('api::restaurant.restaurant', [
    { name: 'Hidden', slug: 'hidden' },
    { name: 'Alias', slug: 'alias', seo: { canonicalURL: '/home' } },
    { name: 'External', slug: 'external', seo: { canonicalURL: 'https://other.example/external' } },
    { name: 'Malformed slug', slug: '../admin' },
  ]);
  const first = await service.pages({ ...settings, excludedPaths: '/dining/hidden' }, origin);
  assert.equal(first.filter((page) => page.url.includes('/whats-on/event-')).length, 205);
  assert.ok(first.some((page) => page.url.endsWith('/fitness/aquatics/swimamerica')));
  assert.equal(first.filter((page) => page.url.endsWith('/home')).length, 1);
  assert.ok(first.every((page) => !/hidden|external|alias|admin/.test(page.url)));
  assert.ok(reads.every((read) => read.status === 'published'));
  assert.deepEqual(reads.filter((read) => read.uid === 'api::event.event').map((read) => read.start), [0, 100, 200]);
  rows.set('api::event.event', [{ title: 'Changed event', slug: 'changed' }]);
  const second = await service.pages(settings, origin);
  assert.equal(second.filter((page) => page.url.includes('/whats-on/event-')).length, 0);
  assert.ok(second.some((page) => page.title === 'Changed event'));
  assert.equal(typeof service.createOrUpdate, 'function', 'CMS editor retains core singleton writes');
});

test('public HTTP controllers serve robots, sitemap, llms, and llms-full, fallback # Home title, and fail 503 on outages', async () => {
  const { strapi, rows, reads } = fixture();
  rows.set('api::home-page.home-page', [{ title: 'Home', aboutSection: { funFactIntro: '77 years of community.' } }]);
  rows.set('api::site-config.site-config', [{ siteName: null, defaultSeo: null }]);
  rows.set('api::dining-page.dining-page', [
    {
      title: 'Dining & Retail',
      clubFavorites: {
        heading: 'Club Favorites, Straight to Your Door',
        subheading: 'Delivery and takeaway services at your fingertips.',
        cards: [
          {
            heading: 'TAC2Go!',
            description: 'Savor your Club favorites in the comforts of your own home.',
            cta: { label: 'Order Now', href: 'https://amclub.jotform.com/form/TAC2Go' },
          },
        ],
      },
      essentials: {
        heading: 'Essentials',
        description: 'Essentials2Go! makes shopping effortless.',
        ctas: [
          { label: 'Essentials2Go!', href: 'https://amclub.jotform.com/form/Essentials2Go' },
          { label: 'Retail Store', href: '/dining/essentials' },
        ],
      },
    },
  ]);
  rows.set('api::faq-item.faq-item', [
    {
      question: 'Who can join the Club?',
      answer: [{ type: 'paragraph', children: [{ type: 'text', text: 'Membership is open to all nationalities.' }] }],
      faqCategory: { name: 'Membership', displayOrder: 1 },
    },
    {
      question: "Can I access the Club's Online Order Forms using TAC Connect?",
      answer: [
        {
          type: 'list',
          format: 'unordered',
          children: [
            {
              type: 'list-item',
              children: [
                { type: 'text', text: 'TAC2Go! - ' },
                { type: 'link', url: 'https://amclub.jotform.com/form/TAC2Go', children: [{ type: 'text', text: 'https://amclub.jotform.com/form/TAC2Go' }] },
              ],
            },
            {
              type: 'list-item',
              children: [
                { type: 'text', text: 'Essentials2Go! - ' },
                { type: 'link', url: 'https://amclub.jotform.com/form/Essentials2Go', children: [{ type: 'text', text: 'https://amclub.jotform.com/form/Essentials2Go' }] },
                { type: 'link', url: 'https://club.example/dining#club-favorites-straight-to-your-door', children: [{ type: 'text', text: '' }] },
              ],
            },
          ],
        },
      ],
      faqCategory: { name: 'Membership', displayOrder: 1 },
    },
  ]);
  rows.set('api::restaurant.restaurant', [
    {
      name: 'The 2nd Floor',
      slug: 'the-2nd-floor',
      cuisineType: 'Fine Dining',
      dressCode: 'Smart Casual',
      description: 'East meets West dining.',
      operatingHoursSections: [{ title: 'Hours', rows: [{ dayRange: 'Tue-Sun', time: '11:30 AM - 10:00 PM' }] }],
    },
  ]);
  const controller = createController({ strapi });
  const app = new Koa();
  const routeMap = {
    '/robots': 'robots',
    '/sitemap': 'sitemap',
    '/llms': 'llms',
    '/llms-full': 'llmsFull',
  };
  const server = createServer(async (req, res) => {
    const ctx = app.createContext(req, res);
    const handlerName = routeMap[ctx.path];
    await controller[handlerName](ctx);
    res.end(ctx.body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const previousOrigin = process.env.PUBLIC_SITE_URL;
  const previousGate = process.env.SITE_INDEXING_ALLOWED;
  process.env.PUBLIC_SITE_URL = origin;
  process.env.SITE_INDEXING_ALLOWED = 'true';
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/sitemap?status=draft&preview=invalid`, { headers: { Authorization: 'Bearer invalid' } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/xml/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(await response.text(), /https:\/\/club.example\/home/);
    assert.ok(reads.every((read) => read.status === 'published'));

    const md = await fetch(`${base}/llms`);
    assert.equal(md.status, 200);
    assert.match(md.headers.get('content-type'), /text\/plain/);
    const mdText = await md.text();
    assert.match(mdText, /^# The American Club Singapore/, 'avoids generic # Home heading when siteName is null');
    assert.match(mdText, /> 77 years of community\./);

    const full = await fetch(`${base}/llms-full`);
    assert.equal(full.status, 200);
    const fullText = await full.text();
    assert.match(fullText, /^# The American Club Singapore/);
    assert.match(fullText, /10 Claymore Hill/);
    assert.match(fullText, /The 2nd Floor/);
    assert.match(fullText, /11:30 AM - 10:00 PM/);
    assert.match(fullText, /## Online Ordering & Delivery Services/);
    assert.match(fullText, /\[Club Favorites, Straight to Your Door\]\(<https:\/\/club\.example\/dining#club-favorites-straight-to-your-door>\)/);
    assert.match(fullText, /\*\*TAC2Go!\*\* — Savor your Club favorites in the comforts of your own home\. \(Order Now: https:\/\/amclub\.jotform\.com\/form\/TAC2Go\)/);
    assert.match(fullText, /Retail Store: https:\/\/club\.example\/dining\/essentials/);
    assert.match(fullText, /Who can join the Club\?/);
    assert.match(fullText, /Membership is open to all nationalities\./);
    assert.doesNotMatch(fullText, /Essentials2Gohttps:/);
    assert.match(fullText, /https:\/\/amclub\.jotform\.com\/form\/Essentials2Go https:\/\/club\.example\/dining#club-favorites-straight-to-your-door/);

    process.env.SITE_INDEXING_ALLOWED = 'false';
    assert.equal(await (await fetch(`${base}/robots`)).text(), 'User-agent: *\nDisallow: /\n');
    assert.doesNotMatch(await (await fetch(`${base}/sitemap`)).text(), /<loc>/);
    assert.equal((await fetch(`${base}/llms`)).status, 404);
    assert.equal((await fetch(`${base}/llms-full`)).status, 404);

    strapi.documents = () => ({ findFirst: async () => { throw new Error('Database down'); } });
    const unavailable = await fetch(`${base}/robots`);
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('retry-after'), '60');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    if (previousOrigin === undefined) delete process.env.PUBLIC_SITE_URL; else process.env.PUBLIC_SITE_URL = previousOrigin;
    if (previousGate === undefined) delete process.env.SITE_INDEXING_ALLOWED; else process.env.SITE_INDEXING_ALLOWED = previousGate;
  }
});
