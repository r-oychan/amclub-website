import { factories } from '@strapi/strapi';
import { BODY_POPULATE } from '../../../lib/detail-page-populate';

// Server-side POPULATE map — frontend doesn't need to pass populate params.
// Strapi 5.46's stricter populate-validator rejects `populate[x]=*` and
// unknown keys, so we centralise the resolution here.
const POPULATE = {
  image: true,
  logo: true,
  ctas: true,
  bottomCtas: true,
  locationContact: true,
  operatingHoursSections: { populate: { rows: true } },
  gallery: true,
  extraSections: true,
  // Promo card grid (e.g. The Gourmet Pantry "From Our Cellar to Your Home").
  // Added 2026-06: without this the field is stored but never returned, so the
  // frontend silently falls back to the hardcoded subpages.ts copy.
  promoCards: { populate: { cards: { populate: { image: true, cta: true } } } },
  body: BODY_POPULATE,
  seo: { populate: { metaImage: true } },
};

// Lightweight populate for the `/dining` listing grid — avoids joining all 14
// detail dynamic-zone block tables across every restaurant when no detail slug
// filter is present.
const LIST_POPULATE = {
  image: true,
  logo: true,
  ctas: true,
  seo: true,
};

export default factories.createCoreController('api::restaurant.restaurant', ({ strapi }) => ({
  async find(ctx) {
    const q = (ctx.query ?? {}) as Record<string, unknown>;
    const filters = q.filters as Record<string, unknown> | undefined;
    const isDetailLookup = Boolean(filters && ('slug' in filters || 'documentId' in filters)) || q.full === 'true';
    const entries = await strapi.documents('api::restaurant.restaurant').findMany({
      filters,
      sort: q.sort as never,
      populate: isDetailLookup ? POPULATE : LIST_POPULATE,
      status: 'published',
    });
    return { data: entries, meta: {} };
  },
  async findOne(ctx) {
    const { id } = ctx.params;
    const entry = await strapi.documents('api::restaurant.restaurant').findOne({
      documentId: id,
      populate: POPULATE,
      status: 'published',
    });
    return { data: entry, meta: {} };
  },
}));
