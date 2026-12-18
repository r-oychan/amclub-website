const ROUTE_HANDLERS: Array<{ file: string; handler: string }> = [
  { file: 'robots.txt', handler: 'robots' },
  { file: 'sitemap.xml', handler: 'sitemap' },
  { file: 'llms.txt', handler: 'llms' },
  { file: 'llms-full.txt', handler: 'llmsFull' },
];

export default {
  routes: ROUTE_HANDLERS.map(({ file, handler }) => ({
    method: 'GET',
    path: `/site-discovery/${file}`,
    handler: `api::crawler-settings.crawler-settings.${handler}`,
    config: { auth: false },
  })),
};
