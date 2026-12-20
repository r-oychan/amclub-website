import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Server => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  app: {
    keys: env.array('APP_KEYS'),
  },
  // Cron tasks are registered in cms/src/index.ts via strapi.cron.add(...).
  // The flag must be enabled here for the runtime to actually fire them.
  cron: { enabled: env.bool('CRON_ENABLED', true) },
  // We sit behind nginx (in the all-in-one Azure Container App image), which
  // terminates TLS at the Azure ingress and forwards to Strapi over HTTP on
  // 127.0.0.1:1337. In Strapi v5, Koa proxy trust is configured at
  // `server.proxy.koa` (NOT v4's top-level boolean `proxy: true`, which Strapi
  // v5 silently ignores). Enabling `proxy: { koa: true }` makes Koa honor
  // X-Forwarded-Proto / X-Forwarded-For so `ctx.secure === true` and Secure
  // OAuth session cookies (`strapi-plugin-sso`) work over HTTPS.
  proxy: {
    koa: env.bool('IS_PROXIED', true),
  },
});

export default config;
