# Site Specs

> Source of truth for page structure, CMS bindings, component inventory, and infrastructure.
> Update this file whenever a page, component, content type, or infra resource changes.

---

## Next.js SSR website (SEO & GEO)

- `next-home/` is the Next.js 16 (`16.5+`) App Router application on Node 24. All routes in the page table render published Strapi content on each request (`force-dynamic`, fetch `no-store`). No rebuild or publish webhook is needed for current CMS content.
- `/` and `/home` use the shared homepage view; `/about` includes committee and management entries. `app/[...path]/page.tsx` and `lib/routes.ts` dispatch all remaining section pages, membership pages (including `/membership/tac-connect`), nested fitness details, coaches, events, articles, gallery, contact, FAQ, advertising and privacy. Each page component is imported separately through `route-content.tsx`.
- Existing layouts accept typed initial data, skip client CMS refetch and client metadata mutation, and retain their interactions. `frontend/src/lib/venue-loader.ts` shares the existing detail normalization/fallback rules between Vite and Next. When a CMS entry is loaded, populated array/component attributes on that schema are authoritative (`[]` or `null` hides the section on the website rather than resurrecting static `subpages.ts` or component defaults; `PLACEHOLDER_FAQ` has been removed and pre-seeded live sections synced via `scripts/patch-2026-12-30-cms-authoritative-cleanup.mjs`), while static fallbacks apply only when an attribute is absent from that content type's schema (`undefined`). A CMS transport/server outage is an error, and missing detail entries return real 404s. The Eagles Rewards legacy URL redirects to Niche Group Membership.
- Server loaders fetch independent CMS sources in parallel and React `cache()` deduplicates metadata/body reads within each request, while public global chrome (`getSiteData`: `header`, `footer`, `site-config`) uses a 15s stale-while-revalidate server cache (bypassed on draft preview requests). `/api/restaurants` uses a lightweight listing populate on `/dining` and the full 14-block detail populate on slug/detail lookups. `STRAPI_INTERNAL_URL` is server-only and points to the same environment's CMS in deployment. Local verification can read published production data. Singapore dates/timezones and stable URL-hash snapshots prevent SSR/hydration differences.
- `app/layout.tsx` self-hosts `Lato` and `Noto_Serif` via `next/font/google` (`--font-lato`, `--font-noto-serif`) with zero render-blocking external font stylesheets. `frontend/src/lib/image.ts` (aliased in Next to `next-home/compat/image.ts`) routes Strapi `/uploads/*` raster images through `/_next/image` (`image/avif`, `image/webp`, 1-year `minimumCacheTTL`) with explicit `width`/`height` and responsive `srcSet`/`sizes`. Hero banners (`Hero`, `HeroCarousel` slide 0, `DetailHeroBanner`) render as the sole high-priority `<img>` (`fetchPriority="high"`), while secondary horizontal carousel slides, hidden `Header` mega-menu thumbnails, `TestimonialSlider` offscreen MP4 videos, and below-the-fold card/section media defer or lazy-load so critical bandwidth goes to LCP.
- `site-shell.tsx` renders CMS header/footer immediately, passes the resolved `googleTagId` directly to `Analytics` (avoiding a duplicate client `/api/site-config` fetch), and provides CMS UI copy to News/Gallery. Browser-only `ChatbotWidget` renders a zero-SDK launcher after hydration and lazy-loads `chatbot-panel-runtime.tsx` (`@elevenlabs/react` WebRTC SDK) only on pointer hover/focus or open (`HeroCarousel` drives dot progress via DOM `ref` `scaleX` without 60fps React re-renders). Server metadata (`next-home/lib/metadata.ts` + `route-metadata.ts`) uses page SEO, CMS headings/excerpts/descriptions, site defaults, `og:locale="en_SG"`, `og:type="article"` on news articles, and `PUBLIC_SITE_URL` for canonical URLs.
- Public routes server-render a connected Schema.org JSON-LD `@graph` (`next-home/lib/structured-data.ts` + `app/json-ld.tsx`) derived strictly from published CMS payloads: `Organization`/`SportsActivityLocation` (`/#organization`, with contact details and social `sameAs`), `WebSite` (`/#website`), `BreadcrumbList`, `FAQPage` (on `/faq`, `/home`, and detail pages with FAQs), `Restaurant`, `Event`, `NewsArticle`, `Person` (coaches), `AboutPage`, `ContactPage`, and `CollectionPage`. Draft preview requests omit public JSON-LD.
- Preview URLs carry an HMAC-SHA256-derived preview ticket (never the raw Strapi API token), validated against server-only `PREVIEW_TOKEN` in `next-home/lib/cms.ts`, which then authenticates server-to-server using a custom least-privilege `preview` API token scoped strictly to `PUBLIC_FIND_TYPES` (never `/api/upload/files`, `assistant-requests`, or plugin routes). Preview responses request uncached drafts, render noindex/nofollow and omit analytics/chatbot/JSON-LD. Internal links preserve preview parameters. Existing CMS document middleware in `cms/src/index.ts` overrides controller published defaults for authenticated draft requests; no controller/schema changes are needed.
- nginx (`server_tokens off`) enforces edge security headers (`Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors` CSP on HTML routes, and script-blocking CSP on `/uploads/`), strips `X-Powered-By`, hides `/_health`, blocks unauthenticated `/api/upload/files` enumeration, rate-limits `/admin/login`, `/api/auth/local`, and `/api/assistant-requests/submit`, and routes all frontend requests to Next when `NEXT_HOME_ENABLED=true` (enabled by default across `dev`, `uat`, and `prod`; Container Apps startup/liveness probes check `/health`). Strapi revokes public `plugin::upload.content-api.find`/`findOne` on boot, restricts production `strapi::cors` and preview `allowedOrigins` (`frame-src`) to site origins (excluding `localhost`), and sets `Secure` on production session cookies. Frontend Markdown/HTML rendering (`Markdown.tsx`, `JoiningFeesPage.tsx`, `NewsArticlePage.tsx`) sanitizes HAST output via `rehype-sanitize`, and chatbot message links enforce a safe URL scheme allow-list. Azure PostgreSQL enforces TLS 1.2+ (`require_secure_transport=ON`, `ssl_min_protocol_version=TLSv1.2`), widens connection capacity (`max_connections=100`), reaps leaked/hung sessions (`idle_in_transaction_session_timeout=60000`, `idle_session_timeout=300000`, `statement_timeout=30000`), and restricts firewall access to the Container App's outbound egress IPs (`APP_OUTBOUND_IPS`); Strapi's Knex/Tarn pool (`cms/config/database.ts`) uses `min=0`, `max=10`, `propagateCreateError=false`, `acquireConnectionTimeout=10000`, `idleTimeoutMillis=30000`, `maxConnectionLifetimeMillis=1800000` (+60s jitter), and TCP `keepAlive=true`; Azure Storage enforces HTTPS-only, TLS 1.2+, disabled cross-tenant replication, and site-origin Blob CORS; ACR disables anonymous pulls.
- nginx resolves the blob host for `/uploads/` once per config load and serves hashed `/uploads/` media with 1-year `public, immutable` cache headers (30-day `public` cache on `/branding/` and `/icons/`). `entrypoint.sh` re-resolves the blob host every 5 min (`BLOB_DNS_CHECK_SECS`) and runs `nginx -s reload` when the address changes, plus once a day (`BLOB_DNS_RELOAD_SECS`). This guards against Azure moving the storage account to a new IP (prod incident 2026-11-09, see `docs/troubleshooting.md`).
- Verification: fixture-backed SSR tests cover every page family, metadata, Schema.org JSON-LD `@graph`, freshness, preview isolation/navigation, request deduplication, legacy redirects, nested routes, 404s and CMS outages. `next-home/scripts/verify-ssr.mjs` verifies live script-free HTML, metadata, canonicals, and JSON-LD after deployment.

## Pages

### Public crawler discovery

- Strapi has no native sitemap generator; robots and LLM discovery need explicit website routing. This project uses a custom `crawler-settings` single type (Global: Crawler Settings), with draft/publish, and `shared.crawler-rule` components. No third-party plugin dependency is required.
- `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/llms-full.txt` are generated by Strapi at `/api/site-discovery/<file>` and exposed at the site root through exact nginx locations for both Vite and Next. Next route handlers proxy the same generator for local previews.
- Published settings manage indexing, sitemap/LLM switches, crawler-specific Allow/Disallow paths, LLM title/summary/guidance, and excluded paths. The deployment gate `SITE_INDEXING_ALLOWED` is true only on the Pulumi `prod` stack. Missing/unpublished settings and nonproduction deployments block all robots, return an empty sitemap and return 404 for `llms.txt` and `llms-full.txt`.
- When indexing is allowed on `prod`, `robots.txt` allows public crawling by default for `*` and major AI search/citation and LLM crawlers (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`, `Google-Extended`, `Applebot-Extended`, `GPTBot`, `ClaudeBot`) while disallowing `/admin`, `/api/`, internal Strapi routes, and preview query strings. Any editor rule added in `Global: Crawler Settings` for a specific `userAgent` overrides the built-in default for that crawler.
- The generator reads published documents directly, using the existing frontend URL map for 21 singleton pages and 10 collections. It paginates collections, includes nested aquatics and coach routes, uses same-origin query-free canonical overrides, deduplicates canonical URLs, omits redirects/aliases and excludes CMS paths. `lastmod` uses published entry `updatedAt`. Expired events whose detail pages remain accessible stay discoverable; gallery albums and promotion cards do not get invented detail URLs.
- `llms.txt` outputs concise Markdown with standard `[Title](URL)` links: site title (falling back to `The American Club Singapore` rather than generic `Home`), summary blockquote, optional editor guidance, a link to `/llms-full.txt`, and section headings with published page titles, URLs, and word-boundary-truncated descriptions. `/llms-full.txt` compiles comprehensive published facts (contact/address, dining & retail venues with hours/dress code/menus, `dining-page` online ordering & delivery services with `#anchor` deep links and Jotform CTAs, fitness/youth/event facilities, upcoming events, FAQs with preserved action URLs, and full page index) for deep-context AI retrieval. Generated `sitemap.xml`, `llms.txt`, and `llms-full.txt` payloads use a 60s fresh / 1h stale-while-revalidate in-memory cache (keyed by published `crawler-settings` state and pre-warmed post-boot on `prod`) so discovery probes respond in `< 5 ms`.
- Public file handlers force published status even for preview/token requests and never forward preview parameters from Next. Responses carry no-store, proper text/XML types and an X-Robots-Tag for the discovery files themselves. Generation failures return 503 with Retry-After, not a successful partial/empty sitemap. XML escaping, Markdown escaping and sitemap protocol limits are enforced.
- Seed once after schema deployment: `SEED_ENV=dev node scripts/seed-crawler-settings.mjs` (supports `--dry-run`). Existing editor settings are preserved. CMS discovery tests cover pagination, draft isolation, freshness, canonical/exclusion handling, AI crawler rules, `llms-full.txt`, environment gates and HTTP errors; Next SSR tests cover all four root route handlers.

| Route | Page Component | Strapi Type | Content Type Name | CMS Wired |
|---|---|---|---|---|
| `/home` | `HomePage.tsx` | singleType | `home-page` | ✅ |
| `/about` | `AboutPage.tsx` | singleType | `about-page` | ✅ |
| `/dining` | `DiningPage.tsx` | singleType | `dining-page` | ✅ |
| `/fitness` | `FitnessPage.tsx` | singleType | `fitness-page` | ✅ |
| `/kids` | `KidsPage.tsx` | singleType | `kids-page` | 🟡 |
| `/event-spaces` | `EventSpacesPage.tsx` | singleType | `event-spaces-page` | ✅ |
| `/membership` | `MembershipPage.tsx` | singleType | `membership-page` | ✅ |
| `/whats-on` | `WhatsOnPage.tsx` | singleType + collection | `whats-on-page` + `event` (filtered by `event-category`) | 🟡 |
| `/whats-on/:slug` | `EventDetailPage.tsx` | collection | `event` (by slug) | 🟡 |
| `/home-sub/news` | `NewsPage.tsx` | singleType + collection | `news-page` + `news-article` | 🟡 |
| `/home-sub/gallery` | `GalleryPage.tsx` | singleType + collection | `gallery-page` + `gallery-album` | ✅ |
| `/home-sub/contact-us` | `ContactUsPage.tsx` | singleType | `contact-us-page` (with `talkToUsCta`) | ✅ |
| `/:section/:slug` | `VenueDetailPage.tsx` | collection | `restaurant` / `venue` / `facility` | ✅ |

> **CMS Wired** = page meets all four conditions in CLAUDE.md → "Workflow: CMS Wiring → Definition of Done". 🟡 = page fetches from Strapi single-type but still carries some hardcoded content (UI chrome strings like "Load More" / "Read More", or custom inline section components like `QuadSection` / `ChildSafetySection` whose decorative SVG content lives in the React file). All `CTA_OVERRIDES`, `FALLBACK_*`, `DUMMY_*`, `MOMENTS_FALLBACK`, `COLLAGE_FALLBACK`, and Framer-CDN fallback URLs were removed in PR-2 — pages now fail closed if the deployed CMS hasn't been reseeded against the latest seed scripts.

### Strict-CMS backlog

| Page / area | Status |
|---|---|
| `KidsPage` | ✅ 2026-06-16 — `QuadSection` → `kids-page.quadSection` (`shared.card-section`, 3 Quad cards) and `ChildSafetySection` → `kids-page.childSafety` (`shared.child-safety`: badge/heading/body/feature labels + bg image). Decorative inline SVG icons stay inline, matched to CMS feature labels by order. Components accept props and fall back to built-in defaults. Seed: `patch-2026-06-16-kids-quad-safety.mjs`. Controller POPULATE updated. |
| `GalleryPage`, `NewsPage` UI chrome | ✅ 2026-06-16 — "Load More" / "Read More" / "View Album" now read from `site-config` (`loadMoreLabel`/`readMoreLabel`/`viewAlbumLabel`) via the `useSiteCopy()` hook (code-level defaults guard against blank UI). Seed: `patch-2026-06-16-site-copy-labels.mjs`. (`WhatsOnPage` had no such strings.) |
| `fitness-facility` rich sections | ✅ 2026-06-16 — Tennis `imagePanels`, Aquatics `faq`+`promoCards`, Gym/Pilates `cardSections`, Bowling `faq` now CMS-driven (new flat fields + reused `shared.card-section`/`blocks.promo-card-grid`/`shared.faq-pair`). Restaurant `promoCards` (Gourmet Pantry) likewise. Coach grids render from the per-discipline coach collections (`tennis-coaches`/`gym-trainers`/`pilates-instructors`/`aquatics-coaches`) via VenueDetailPage, not subpages.ts. Seeds: `seed-fitness-detail-sections.mjs`, `patch-2026-06-15-tennis-imagepanels.mjs`, `patch-2026-06-15-gourmet-promocards.mjs`. **Root-cause note:** these were invisible not because of the DB but because the custom controllers' hardcoded `POPULATE` maps omitted the new fields — see `docs/troubleshooting.md` "controller POPULATE map drift". |
| `EventDetailPage` | 🟡 — Confirm all event detail fields render from CMS; mark 🟡 → ✅ after deployed verification. |
| `useHeaderData` | ✅ PR-3 — `scripts/seed-header.mjs` uploads `media/branding/*` and populates the full `header` single type (logo, ctaButton, 7 navItems with columns + nav-items + images). `useHeaderData` now only carries a `LOADING_HEADER` (logo + empty nav) until CMS responds. |
| `news-article.image` | ✅ PR-3 — `seed-news.mjs` now uploads cover images from `media/news/` and assigns them via the `image` field. Only 2 of the original 6 covers had matching article slugs (`news-whatsapp.jpg` → "Join our WhatsApp Channels", `news-expat-living.jpg` → "Expat Living Reader's Choice Award 2025"); the other 4 orphans + the `_manifest.txt` legacy mapping file were removed. |
| `DetailHeroBanner` | 🟡 — Local `/branding/detail-hero-fallback.jpg` is used when a detail item has no image. Strict-CMS goal: add `site-settings.detailHeroFallback` media field, populate via seed, drop local fallback. |
| `Header.tsx` `menu-icon` | 🟡 — Static reference to `/branding/menu-icon.png` (the burger-pattern overlay; not part of `header.logo`). Strict-CMS goal: add `header.menuIcon` media field (note: this is a "newly-added media field" and may hit the documented Strapi REST PUT persistence bug — see `cms/CLAUDE.md` notes). |
| Strapi DB media-relations persistence bug | 🟡 — Newly-added `media` attributes on existing singletype/component schemas don't persist via REST PUT. Blocks adding new media fields (`header.menuIcon`, `site-settings.detailHeroFallback`, kid-quad-venue, child-safety-feature). Resolve via Knex migration or `strapi.documents().update()` script. |
| `frontend/src/data/subpages.ts` | 🟡 — **Phase A/B/C landed (2026-05-21).** Schemas + per-section types + BlockRenderer + skeleton seeds are live on dev. 31 entries seeded across the 4 new types (`fitness-facility`, `kids-experience`, `event-space`, + 4 membership singletons). Remaining work: **per-entry rich content migration** — operating hours, contact details, body dynamiczone blocks (party packages, priced cards, image slideshows, FAQs, etc.). Once each section's entries are fully fleshed out via richer seed scripts, delete that section's array from `subpages.ts` in the same commit. Final removal is Phase D. |
| Phase A schemas + Phase B BlockRenderer | ✅ — Adds 3 new collection types (`fitness-facility`, `kids-experience`, `event-space` — each with a `body` dynamiczone of 14 reusable blocks) + 4 membership singletons + 3 new block components (`image-panel-slideshow`, `priced-card-grid`, `quotes-block`). Frontend BlockRenderer dispatches `__component` to existing React components; new `MembershipSingletonPage` wraps any singleton with a body dynamiczone. VenueDetailPage dispatches per-section to the new endpoints with `/facilities` fallback during cutover. |
| Phase C skeleton seeds | ✅ — `scripts/seed-detail-skeletons.mjs` creates 31 entries with name/slug/parent/short-description/contact/intro. Rich body migration is per-section follow-up work. |

### Local `media/` directory inventory

| Folder | Seeded by | Notes |
|---|---|---|
| `media/about/` | `seed-about-page.mjs` | GC portraits, mgmt, awards, heritage |
| `media/about/collage/` | `seed-about-page.mjs` | 5 collage images (downloaded from Framer in PR-2) |
| `media/branding/` | `seed-header.mjs` (PR-3) | logo, menu-icon, nav-dining/fitness/kids, detail-hero-fallback. Logo + nav images are uploaded to Strapi as `header.logo` / `nav-column.image`. menu-icon and detail-hero-fallback still served from `frontend/public/branding/` until follow-up `header.menuIcon` / `site-settings.detailHeroFallback` fields are added (blocked by media-relations bug). |
| `media/dining/` | `seed-dining-page.mjs`, `seed-dining-promotions.mjs` | restaurants, promotions |
| `media/event-spaces/` | `seed-event-spaces-page.mjs` | private packages, distinctive spaces, catering |
| `media/fitness/` | `seed-fitness-page.mjs`, `seed-facilities.mjs` | spa/aquatics/gym/tennis/etc. |
| `media/gallery/` | `seed-gallery.mjs` | 23 albums (subfolders with spaces — defer rename) |
| `media/hero/`, `media/home/` | `seed-home-page.mjs` | home page hero/services/experience/about/events |
| `media/icons/` | **(not yet seeded — PR-3)** | cuisine SVGs, dresscode, promo-accent — currently served from `frontend/public/icons/` |
| `media/kids/`, `media/pages/kids/` | `seed-kids-page.mjs`, `seed-facilities.mjs` | hangout/parties/packages |
| `media/logos/` | `seed-dining-page.mjs` | restaurant logos |
| `media/membership/` | `seed-membership-page.mjs`, `seed-membership-forms.mjs` | hero, community, programs, forms (PDFs) |
| `media/membership/tac-connect/` | `seed-tac-connect-page.mjs` | `tac-connect-hero.jpg` (3:2), `tac-connect-card-*.jpg` ×4 (213×300), `tac-connect-step-*.svg` ×4 (line icons, stroke `secondary-strong`) |
| `media/news/` | `seed-news.mjs` (PR-3) | 2 article cover images (`news-whatsapp.jpg`, `news-expat-living.jpg`) uploaded and assigned via `news-article.image`. The 4 orphan covers + legacy `_manifest.txt` were removed in PR-3. |
| `media/pages/` | varies | subfolder structure for new page-specific media |
| `media/promotions/`, `media/restaurants/`, `media/services/` | `seed-dining-page.mjs` | dining-page sub-blocks |
| `media/social/` | `seed-home-page.mjs` (SOCIAL_DIR) | 4 social posts (jpg + mp4); seeded into `testimonial` entries |
| `media/TAC-favicon/` | **(not Strapi-managed)** | favicons consumed by `frontend/public/` build copy |

Deleted in PR-1: `media/marketing/` (orphan), `media/membership-add/` (empty). Deleted in PR-2: `frontend/public/images/social/` (now CMS-served), `frontend/public/membership/` (FALLBACK_* removed).

All page-typed entries use a `content` **dynamiczone** (block-based), populated by Strapi block components listed below.

---

## Page Reference (page → React components + CMS sources)

Each row lists, for one route: the React page file, the React components it composes, and the Strapi single-types / collections it consumes. Components are grouped by `frontend/src/components/<group>/` folder. "🟢 single-type" = `findFirst` against an `api::<name>.<name>` singleType; "🟢 collection" = `findMany` against a collection type.

| Route | Page file | React components | Strapi sources |
|---|---|---|---|
| `/home` (also `/`) | `HomePage.tsx` | `blocks/Hero` `blocks/AboutSection` `blocks/CardGrid` `blocks/FeatureGrid` `blocks/TabsSection` `blocks/TestimonialSlider` `blocks/FaqAccordion` `shared/PageFade` | 🟢 single-type `home-page` (with nested `hero` `aboutSection` `events` `services` `experience` `moments` `faq` blocks); 🟢 collection `event` (filtered by upcoming date, with `category`) |
| `/about` | `AboutPage.tsx` | `blocks/Hero` `blocks/TextBlock` `blocks/StatsCounter` `blocks/TeamGrid` `blocks/CtaBanner` `blocks/PartnerOrganizations` `blocks/AwardsGrid` `blocks/HeritageTimeline` `blocks/GovernanceBlock` `blocks/ManagementSlider` `blocks/CollageGallery` `shared/PageFade` | 🟢 single-type `about-page`; 🟢 collection `committee-member` (filtered twice: `memberType=general-committee` and `memberType=management`) |
| `/dining` | `DiningPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `blocks/OverlaySection` `dining/RestaurantCard` `dining/PromoCell` `shared/PageFade` `shared/CtaIcon` | 🟢 single-type `dining-page`; 🟢 collection `restaurant` |
| `/dining/dining-promotion` | `DiningPromotionsPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `shared/PageFade` `shared/CtaIcon` | 🟢 single-type `dining-promotions-page`; 🟢 collection `dining-promotion` |
| `/dining/:slug` | `VenueDetailPage.tsx` (section=dining) | `shared/Button` `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `detail/DetailSection` `detail/ContactRow` `detail/MarqueeGallery` `blocks/FaqAccordion` `blocks/Testimonials` `kids/KidsPartyPackages` `shared/CtaIcon` | 🟢 collection `restaurant` (by slug) — fallback to `frontend/src/data/subpages.ts` if not present in CMS |
| `/fitness` | `FitnessPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `blocks/OverlaySection` `blocks/ThreeColGrid` `shared/PageFade` | 🟢 single-type `fitness-page` (with nested `senSpa` `aquatics` `gym` `tennis` `moreActivities` `bowling`) |
| `/fitness/:slug` and `/fitness/:slug/:subSlug` | `VenueDetailPage.tsx` (section=fitness) | same as dining detail | 🟢 collection `facility` (by slug, filtered to section=fitness via the slug); subSlug pages register under `<slug>-<subSlug>` |
| `/coaches/:section/:slug` | `CoachDetailPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `shared/Button` | 🟢 collection `coach` (by slug + section) |
| `/kids` | `KidsPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `blocks/OverlaySection` `blocks/ThreeColGrid` `kids/QuadSection` `kids/ChildSafetySection` `kids/KidsPartyPackages` `shared/PageFade` | 🟢 single-type `kids-page` (with nested `hangout` `parties` `partyPackages` `learning` `safety`) |
| `/kids/:slug` | `VenueDetailPage.tsx` (section=kids) | same as dining detail | 🟢 collection `facility` (section=kids) |
| `/event-spaces` | `EventSpacesPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `event-spaces/PrivateEventPackages` `event-spaces/DistinctiveEventSpaces` `event-spaces/OffsiteCateringServices` `shared/PageFade` | 🟢 single-type `event-spaces-page` (with nested `privatePackages` `distinctiveSpaces` `offsiteCatering`) |
| `/event-spaces/:slug` | `VenueDetailPage.tsx` (section=event-spaces) | same as dining detail | 🟢 collection `facility` (section=event-space) |
| `/membership` | `MembershipPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `blocks/FeatureGrid` `blocks/OverlaySection` `blocks/MembershipCommunityCollage` `blocks/MembershipPrograms` `shared/PageFade` | 🟢 single-type `membership-page` (with nested `hero` `joinCta` `joinCommunityImages` `intro` `benefits` `benefitIcons` `findRightCta` `findMembershipImage` `programs` `faq` `beginJourneyCta`) |
| `/membership/joining-fees` | `JoiningFeesPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `shared/CtaIcon` | 🟢 single-type `joining-fees-page` (individual cards: `shared.priced-card` — feeLabel, feeAmount, `breakdownLabel` "Applicable Fees (w/ GST)", breakdown lines) |
| `/membership/referal` | `ReferralPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `shared/CtaIcon` | 🟢 single-type `referral-page` |
| `/membership/reciprocal-clubs` | `ReciprocalClubsPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `detail/DetailSection` `detail/ImageTextPanels` `shared/CtaButton` | ✅ 2026-06-16 — fetches `reciprocal-clubs-page` singleton; CTAs render via `CtaButton` (CMS variant); `imagePanels` (Local Reciprocity) render via the shared `detail/ImageTextPanels` (reused from `VenueDetailPage`, supports nested `extraSections`) |
| `/membership/niche-group-membership` | `VenueDetailPage.tsx` (singleton override) | same as dining detail — tier cards keep the prod gradient layout; CMS photo replaces a tile only when set; bullets have an editor-selectable `bulletStyle` | 🟢 single-type `niche-group-membership-page` mapped into the layout (copy, hero, tier images/bullets editable; patch-2026-06-12-niche-group-images) |
| `/membership/tac-connect` | `VenueDetailPage.tsx` (dedicated loader `lib/tac-connect-loader.ts`) | detail layout + `detail/AppDownloadSection` (QR generated from store URLs via `shared/QrCode`) `detail/HelpContactsSection` (`action: open-chat` opens the chat assistant via `lib/chatbot-events`) `blocks/StepsRow` + overlay promo cards (`promoCards`) + `blocks/FaqAccordion` (`#faq` anchor) | 🟢 single-type `tac-connect-page` (hero, label, `ctas`, `appDownload`, `helpContacts`, `features`, `steps`) + shared `faq-item`s via `faqCategory` relation. **Rollout: dev/uat only** — no static fallback, so an env without the entry 404s. Seed: `scripts/seed-tac-connect-page.mjs --env=<env> [--ios-url= --android-url= --portal-url= --app-guide-url= --portal-guide-url=]` (uploads `media/membership/tac-connect/*`; also adds the nav link under Membership → Programs with a "New" badge). Login guide buttons point at `#faq` until guide URLs exist. |
| `/membership/:slug` | `VenueDetailPage.tsx` (section=membership) | same as dining detail | 🟢 collection `facility` (section=membership) — subpages like `start-application` and the legacy detail pages |
| `/whats-on` | `WhatsOnPage.tsx` | `blocks/Hero` `blocks/CtaBanner` `shared/PageFade` | 🟢 single-type `whats-on-page`; 🟢 collection `event` (with `category` → `event-category`); 🟢 collection `event-category` (for category filter bar) |
| `/whats-on/:slug` | `EventDetailPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `detail/DetailSection` `shared/CtaIcon` `shared/Button` `shared/PageFade` | 🟢 collection `event` (by slug; populates `category` + `image` + `ctas`) |
| `/home-sub/news` | `NewsPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `shared/PageFade` | 🟢 single-type `news-page`; 🟢 collection `news-article` (paginated, sorted by `order`) |
| `/home-sub/club-news/:slug` | `NewsArticlePage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `shared/PageFade` | 🟢 collection `news-article` (by slug; populates `htmlBody`, `image`, `body`) |
| `/home-sub/gallery` | `GalleryPage.tsx` | `detail/DetailHeroBanner` `shared/PageFade` `shared/Lightbox` | 🟢 single-type `gallery-page`; 🟢 collection `gallery-album` (with `images` media + `coverImage`) |
| `/home-sub/contact-us` | `ContactUsPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `contact/MapGettingHere` `contact/OutletOperatingHours` `contact/TalkToUsBanner` `shared/PageFade` | 🟢 single-type `contact-us-page` (with `outletGroups[].cards[].blocks[].rows` + `talkToUsCta`) |
| `/home-sub/:slug` | `VenueDetailPage.tsx` (section=home-sub) | same as dining detail | 🟢 collection `facility` (section=home-sub) — only `advertise-with-us` currently routes here (the news/gallery/contact-us slugs hit their dedicated pages above) |
| `/faq` | `FaqPage.tsx` | `detail/DetailHeroBanner` `detail/DetailBreadcrumb` `blocks/FaqAccordion` `blocks/FaqAnswerBlocks` `shared/PageFade` | 🟢 single-type `faq-page`; 🟢 collection `faq-category` (sorted by `displayOrder`); 🟢 collection `faq-item` (grouped by category, sorted by `order`) |
| `/privacy-statement` | `PrivacyStatementPage.tsx` | `shared/PageFade` | 🟢 single-type `privacy-statement-page` (`label`, `title`, `lastRevision`, `body` markdown richtext, `seo`); seeded by `scripts/seed-privacy-statement-page.mjs` from `scripts/data/privacy-statement-body.md` |

### Layout chrome (every route)

| Component | React | CMS source |
|---|---|---|
| Top nav (floating bar / mega menu / hamburger) | `components/layout/Header.tsx` via `hooks/useHeaderData.ts` | 🟢 single-type `header` (`logo`, `ctaButton`, 7 `navItems` → `shared.nav-dropdown` → `shared.nav-column` → `shared.nav-item`) |
| Footer | `components/layout/Footer.tsx` | 🟢 single-type `footer` (`contact`, `columns` → `shared.footer-column`, `logo`) |
| URL `#` anchors & scroll-spy | `components/shared/hash-anchor-manager.tsx` + `lib/anchor.ts` (mounted via `ScrollToTop.tsx` in Vite and `SiteShell` in Next.js) | Deterministic kebab-case `id`s on section headers (`h1`/`h2`, `SectionHeader`, `DetailSection`, `OverlaySection`, markdown/HTML headings) and card/item headers (`h3` cards, FAQ items, outlet tabs/cards, news/gallery items). Supports deep-linking, click-header-to-link (`pushState`), and passive scroll-spy (`replaceState`), while preserving `#promo-<slug>` on Dining Promotions, `#our-aquatic-programs` & `#faq` on Venue Details, and `#<category>` filters on What's On. |
| Chatbot | `components/chatbot/ChatbotWidget.tsx` | 🟢 single-type `site-settings` (boolean `chatbotEnabled`) + ElevenLabs runtime |

The CMS sync includes links embedded in Strapi rich-text answers (preserving bulleted list structure and separating adjacent links), resolves relative block CTAs against `PUBLIC_SITE_URL`, and emits section `#anchor` deep links (e.g. `/dining#club-favorites-straight-to-your-door`, `/faq#<slug>`, `/dining/dining-promotion#promo-<slug>`) in the ElevenLabs knowledge base. In text chat, Eli gives the direct action link first and includes other verified routes to the same action, with relevant availability dates.

### Collections used across multiple pages

| Collection | Used by | Key fields |
|---|---|---|
| `event` | HomePage (upcoming events block), WhatsOnPage (full listing), EventDetailPage | title, slug, date, time, location, image, category, ctas, longDescription |
| `event-category` | WhatsOnPage (filter bar) | name, slug, displayOrder |
| `committee-member` | AboutPage | name, role, image, bio, memberType (general-committee / management), order |
| `coach` _(legacy, to be removed after Section 2 cleanup)_ | Superseded by per-discipline collections below | name, slug, section, bio, image |
| `aquatics-coach` _(Section 2)_ | `/coaches/aquatics/:slug` + fitness/aquatics team grid | name, slug, role, order, photo, shortBio, **bioImage**, **bioDocument** (PDF), **bioHtml** (rich text), qualifications, expertise, imageOffsetX/Y, imageZoom, seo. Modal opens only if bioImage / bioDocument / bioHtml is set. |
| `tennis-coach` _(Section 2)_ | `/coaches/tennis/:slug` + fitness/tennis team grid | same shape as aquatics-coach |
| `pilates-instructor` _(Section 2)_ | `/coaches/pilates/:slug` + fitness/pilates team grid | same shape as aquatics-coach |
| `gym-trainer` _(Section 2)_ | `/coaches/gym/:slug` + fitness/gym team grid | same shape as aquatics-coach |
| `testimonial` | HomePage (moments slider via `home-page.moments.testimonials`) | memberName, quote, photo, video, ctaLabel, ctaUrl |
| `faq-item` | FaqPage, HomePage faq accordion | question, slug, answer (blocks), category (legacy enum) + faqCategory (→ faq-category), order |
| `faq-category` | FaqPage | name, slug, displayOrder |
| `restaurant` | DiningPage (grid), VenueDetailPage (dining detail) | name, slug, cuisineType, description, image, logo, dressCode, smartCasual, ctas, **bottomCtas, body (dynamiczone)**, order |
| `fitness-facility` _(new in Phase A — replaces `facility` for `/fitness/*`)_ | FitnessPage, VenueDetailPage (fitness detail) | name, slug, shortDescription, heroImage, heroVideo, parentLabel/Href, locationLevel, phone, email, dressCode, teamHeading/Members, downloads, operatingHoursSections, locationContact, ctas, bottomCtas, **body (dynamiczone)**, order, **parent (self-relation for nested programs)**, children, coaches (m2m), seo |
| `kids-experience` _(new in Phase A — replaces `facility` for `/kids/*`)_ | KidsPage, VenueDetailPage (kids detail) | name, slug, shortDescription, heroImage, heroVideo, parentLabel/Href, ageRange, programType, locationLevel, phone, email, operatingHoursSections, locationContact, ctas, bottomCtas, **body (dynamiczone)**, order, seo |
| `event-space` _(new in Phase A — replaces `venue` for `/event-spaces/*`)_ | EventSpacesPage, VenueDetailPage (event-spaces detail) | name, slug, shortDescription, heroImage, heroVideo, parentLabel/Href, capacity, floorPlanPdf, setupOptions, locationLevel, phone, email, operatingHoursSections, locationContact, ctas, bottomCtas, **body (dynamiczone)**, order, seo |
| `fitness-facility` _(Section 2 — replaces legacy `facility`)_ | `/fitness/:slug` and `/fitness/:slug/:subSlug` via `VenueDetailPage` | name, slug, shortDescription, heroImage, heroVideo, parentLabel/Href, locationLevel, phone, email, dressCode, operatingHoursSections (repeatable), locationContact, ctas, bottomCtas, downloads, gallery, body (dynamiczone), order, **parent (self-relation for nested programs like aquatics-swimamerica)**, seo. **Team grid** is sourced from the per-discipline coach collections by slug (no inline `teamMembers` component). Kids / event-spaces / membership / home-sub render from `subpages.ts` static fallback until they get their own section collections. |
| `venue` _(legacy — to be removed in Phase D)_ | (defined but not currently routed; superseded by `event-space`) | name, slug, description, image, gallery, capacity, contact, ctas |

### Singletons added in Phase A (membership)

| Single type | Used by | Key fields |
|---|---|---|
| `reciprocal-clubs-page` | `/membership/reciprocal-clubs` | title, hero, heading/intro, ctas (variant-aware via `CtaButton`), bottomCtas, secondary block, **`imagePanels` (`shared.image-text-panel`, e.g. Local Reciprocity — multi-CTA + nested `extraSections`)**, **body (dynamiczone)**, seo |
| `start-application-page` | `/membership/start-application` _(new route)_ | same skeleton |
| `niche-group-membership-page` | `/membership/niche-group-membership` | same skeleton |
| `tac-connect-page` | `/membership/tac-connect` | title, heading, label, parentLabel/Href, heroImage, description (markdown), ctas (max 3), appDownload (`blocks.app-download`), helpContacts (`blocks.help-contacts`), features (`blocks.promo-card-grid`, overlay, 4 cols; card `subtitle` renders as the description; no cta → plain tile; cta with empty href → `#faq`), steps (`blocks.steps-row`, `iconStyle: circle`), faqHeading, faqCategory (→ `faq-category`, items shared with `/faq` + chatbot KB), seo |
| `advertise-with-us-page` | `/membership/advertise-with-us` _(currently routed under `/home-sub`; consolidated to `/membership`)_ | same skeleton |

### Detail-page `body` dynamiczone — allowed blocks

All four detail-page collection types + the membership singletons share one dynamiczone of blocks. POPULATE map centralised in `cms/src/lib/detail-page-populate.ts`.

`blocks.text-block` · `blocks.card-grid` · `blocks.feature-grid` · `blocks.three-col-grid` · `blocks.cta-banner` · `blocks.faq-section` · `blocks.downloads-section` · `blocks.tabs-section` · `blocks.party-packages` · `blocks.team-grid` · **`blocks.image-panel-slideshow`** _(new)_ · **`blocks.priced-card-grid`** _(new)_ · **`blocks.quotes-block`** _(new)_ · `blocks.collage-gallery` · `blocks.operating-hours-section` _(reciprocal only)_ · `blocks.location-contact` _(reciprocal only)_
| `gallery-album` | GalleryPage | title, slug, coverImage, images[], date, photoCount, description, order |
| `news-article` | NewsPage (list), NewsArticlePage (detail) | title, slug, date, excerpt, image, category, htmlBody (shared.html-block), body (blocks), order |
| `dining-promotion` | DiningPromotionsPage | (per promo: title, image, description, ctas, dates) |

---

## Block Components

| React Component | Strapi Block Component | Notes |
|---|---|---|
| `Hero.tsx` | `blocks.hero` | Single image, heading, subheading, CTA, variant field |
| `HeroCarousel.tsx` | `blocks.hero` (slides) | Uses `slides` repeatable + `autoPlayInterval`. `mobileFitMedia` (boolean, default false): on mobile (<768px) shows each slide's media in full — capped to viewport width/height, letterboxed on brand navy, title/CTA/dots flow below the image — instead of full-screen cover-crop. Desktop is unaffected. Touch: horizontal swipe (50px+, more horizontal than vertical) moves next/previous slide; taps still activate links/CTAs. |
| `CardGrid.tsx` | `blocks.card-grid` | label, heading, cards array, optional CTA |
| `FeatureGrid.tsx` | `blocks.feature-grid` | Feature items with icon/image |
| `ThreeColGrid.tsx` | `blocks.card-grid` | 3-column layout variant of card-grid |
| `TextBlock.tsx` | `blocks.text-block` | Rich text / prose |
| `AboutSection.tsx` | `blocks.text-block` | Text + image variant |
| `StatsCounter.tsx` | `blocks.stats-counter` | `stat-item` repeatables (label, value) |
| `TabsSection.tsx` | `blocks.tabs-section` | Tab labels + content per tab |
| `TestimonialSlider.tsx` | `blocks.testimonial-slider` | Pulls from `testimonial` collection |
| `FaqAccordion.tsx` | `blocks.faq-section` | Pulls from `faq-item` collection |
| `FaqAnswerBlocks.tsx` | n/a | Renders Strapi v5 `blocks` content for FAQ answers (paragraphs, headings, lists, links, inline images) |
| `FaqPage.tsx` (page) | `faq-page` + `faq-category` + `faq-item` | `/faq` route — groups items by category, one accordion section per category |
| `TeamGrid.tsx` | `blocks.team-grid` | Pulls from `committee-member` collection |
| `CtaBanner.tsx` | `blocks.cta-banner` | Heading, subtext, primary + secondary CTA |
| `OverlaySection.tsx` | `blocks.overlay-section` (or `blocks.cta-banner` + sibling media field) | Full-bleed image with overlay text panel |
| `MembershipCommunityCollage.tsx` | `blocks.cta-banner` (heading/body/ctas) + `membership-page.joinCommunityImages` (media[]) | 4-image scattered collage with centered heading + CTA. Used by `MembershipPage`. |
| `MembershipPrograms.tsx` | `blocks.card-grid` (cards w/ image + heading + description + cta) | 3-column dark-navy radial gradient with mint divider + arrow CTA. Used by `MembershipPage`. |
| `StepsRow.tsx` | `blocks.steps-row` (`iconStyle` circle\|tile, `shared.step-item[]`: title, description, icon, optional cta) | Centered italic heading over a 2/3/4-col row of numbered steps. `circle` = 112px `step-icon` badge (DESIGN.md) with a line icon; `tile` = 72×96 portrait art; dashed placeholder when icon empty. Used by `/membership/tac-connect`; reusable for any "how it works" flow. |

### Detail Page Components (venue/restaurant/facility detail)

| React Component | Strapi Source | Notes |
|---|---|---|
| `DetailHeroBanner.tsx` | `restaurant` / `venue` / `facility` `.image` | Full-width hero from record |
| `DetailBreadcrumb.tsx` | static + route params | Section label + item name |
| `DetailSection.tsx` | `.description`, `.content` | Prose or blocks |
| `ContactRow.tsx` | `.contact` fields | Phone, email, address |
| `AppDownloadSection.tsx` | `blocks.app-download` (`shared.app-store-link[]`) | Side section — one generated QR (`shared/QrCode`, SSR-safe SVG) per store link with a URL. The same links render as the hero store buttons ahead of `ctas`. |
| `HelpContactsSection.tsx` | `blocks.help-contacts` (`shared.help-contact[]`) | Side section — `ContactRow`s (icons form/chat/desk/phone/email); `action: open-chat` dispatches `amclub:open-chatbot`. |
| `PhotoGallery.tsx` | `.gallery` (media[]) | Lightbox grid |

### Gallery Page Components

| React Component | Strapi Source | Notes |
|---|---|---|
| `GalleryPage.tsx` | `gallery-page` (single) + `gallery-album` (collection, sorted by `order`) | Hero band with centered "Gallery" italic title; 2-col cream cards (1-col below `lg`) — image with mint photo-count badge, eyebrow date, title, "View Album" CTA. Click any card opens shared `Lightbox`. Load More reveals 4 more albums per click. |
| `Lightbox.tsx` | takes `images: { url, alt? }[]`, `title?`, `onClose` | Full-screen portal modal with backdrop blur. Keyboard nav: Esc closes, Arrow Left/Right paginates. Click backdrop closes. Locks body scroll. Hides prev/next chrome when only 1 image. Reusable beyond gallery. |

### Contact Page Components

| React Component | Source | Notes |
|---|---|---|
| `MapGettingHere.tsx` | `data/contactUs.ts` `contactInfo` | Embedded Google Maps + Address / Operating Hours / Contact Details |
| `OutletOperatingHours.tsx` | `data/contactUs.ts` `outletGroups` | Pill tabs (5 categories) + masonry grid of cards. Each card has name + scheduled blocks (with optional `subtitle` like "Lunch"/"Dinner"). |
| `TalkToUsBanner.tsx` | static | Mint-to-navy radial-gradient CTA banner |

### Event Spaces Page Components

| React Component | Source | Notes |
|---|---|---|
| `PrivateEventPackages.tsx` | `EventSpacesPage` data | 3-up package cards (Wedding / Corporate / Parties): cream tile, image top, eyebrow lists, navy text-link CTA. Centered "Make an Enquiry" CTA above grid. |
| `DistinctiveEventSpaces.tsx` | `EventSpacesPage` data | Zigzag rows (Galbraith / Thinkspace / Bowling / Quad). Renders each row through the shared `OverlaySection` block (image + overlapping text panel). Exports `VenuePanelContent` so other pages can reuse the same panel layout. Accepts optional `panelBgImage` per row for image-backed panels. |
| `OffsiteCateringServices.tsx` | `EventSpacesPage` data | Heading + intro on cream, full-bleed navy band with 3 pillar cards (Service Styles / Culinary / Dietary), then Catering2Go sub-banner with white pill `ORDER NOW`. |

---

## Layout Components

| Component | Strapi Source | Notes |
|---|---|---|
| `Header.tsx` | singleType `header` | Nav items via `useHeaderData` hook. Floating (≥1200px) / hamburger (<1200px) |
| `Footer.tsx` | singleType `footer` | Contact block + `footer-column` repeatable |

---

## Strapi Content Types

### Single Types (one record per type)
| Name | API ID | Key Fields |
|---|---|---|
| home-page | `home-page` | title, content (dynamiczone), seo |
| about-page | `about-page` | title, content, seo |
| dining-page | `dining-page` | title, content, seo |
| fitness-page | `fitness-page` | title, content, seo |
| kids-page | `kids-page` | title, content, seo |
| event-spaces-page | `event-spaces-page` | title, content, seo |
| membership-page | `membership-page` | title, content, seo |
| whats-on-page | `whats-on-page` | title, content, seo |
| gallery-page | `gallery-page` | title, introHeading, introBody, heroImage, seo |
| faq-page | `faq-page` | title, introHeading, introBody, heroImage, seo |
| header | `header` | logo, navItems (nav-item[]), cta (shared.link) |
| footer | `footer` | contact (address, phone, email), columns (footer-column[]), logo |
| site-config | `site-config` | **googleAnalyticsId** (GA4 Measurement ID `G-XXXX`, editable in CMS). Read site-wide by `frontend/src/components/shared/Analytics.tsx`, which injects gtag.js on every route and emits SPA `page_view` events. Empty = analytics disabled. Optional `VITE_GA_ID` build-time fallback. **siteName** (browser-title suffix + og:site_name) and **defaultSeo** (`shared.seo` — site-wide fallback metaTitle/metaDescription/metaImage). SEO flow: `SeoManager` applies the defaults on every route change; pages with a populated `seo` component override per-field via `usePageSeo()` (`frontend/src/lib/seo.ts` writes title/description/canonical/OG/Twitter tags). The site-config controller populates `defaultSeo.metaImage` in every `find`. Seeded by `scripts/seed-site-config.mjs`. |

### Collections (multiple records)
| Name | API ID | Key Fields |
|---|---|---|
| restaurant | `restaurant` | name, slug, cuisineType, dressCode, smartCasual, description, image, logo, cuisineIconSlug, **menuUrl** (single source of truth for the per-restaurant menu PDF — read by both `/dining/:slug` and the dining-promotion CTAs), gallery, contact, ctas, order |
| dining-promotion | `dining-promotion` | title, slug, summary, **`restaurant`** (relation manyToOne → `restaurant`, replaces the old hardcoded enum), **`isClubWide`** (boolean — true when the promo applies club-wide, no restaurant relation needed), validFrom, validTo, image, images (multi-page), ctas, order, seo. The promotions page derives anchor (`#promo-<slug>`), sidebar label, and "View Menu" link from the populated relation — `MENU_URLS` constant on the frontend was removed. |
| venue | `venue` | name, slug, description, image, gallery, capacity, contact, ctas |
| facility | `facility` | name, slug, description, image, gallery, section (fitness/kids/event), ctas |
| event | `event` | title, slug, date, **expiredAt** (optional listing-expiry override, sits next to `date` in the edit view), time, location, dressCode, reservation, description, longDescription, image, category (→ event-category), **featuredOnHomepage** (boolean, default false — drives the homepage events carousel; the unused `featured` field was removed), ctas (shared.link[]), seo |
| event-category | `event-category` | name, slug, displayOrder |
| testimonial | `testimonial` | quote, author, role, image |
| committee-member | `committee-member` | name, role, image, bio, order |
| faq-item | `faq-item` | question, slug, answer (blocks — supports inline images), category (enum, legacy), faqCategory (→ faq-category), order |
| faq-category | `faq-category` | name, slug, description, displayOrder, faqItems (oneToMany → faq-item) |
| gallery-album | `gallery-album` | title, slug, coverImage, **images (media[])**, date, photoCount, description, order. One album = one upload group; admins upload all photos for an event into the `images` field of that album entry. |
| assistant-request | `assistant-request` | **Not content — an audit log**, not public, no draft/publish, not synced to the KB. One row per Talk2Us request the Eli agent lodges: outcome (submitted/failed), channel, conversationId (idempotency key), callerId, category, subject, memberName, membershipNo, email, contactPhone, message, jotformSubmissionId, talk2usId, error. Written only by `POST /api/assistant-requests/submit` — see "Assistant: Talk2Us requests" below. |

### Assistant: Talk2Us requests (phone + web agent)

- **Flow** (diagram and status in `docs/phone-ai-agent-research.md`): caller → club Panasonic PBX, which forwards on busy or after 3 rings → Telnyx +65 number → SIP → ElevenLabs agent "Eli v2" → webhook tool `submit_talk2us_request` → `POST /api/assistant-requests/submit` (Strapi) → Jotform `POST /form/{id}/submissions` on the live Talk2Us form → Jotform's own email rules notify the department by **Category** (q10).
- **Auth:** Strapi *custom* API token whose only permission is `assistant-request.submit`, stored as ElevenLabs workspace secret `assistant-tool-token-<host>` and sent as `Authorization: Bearer …`. Revoke/rotate in `/admin` → API Tokens, then re-run the configure script.
- **Validation/mapping:** `cms/src/api/assistant-request/utils/talk2us.ts` (qids, category→department, conditional subject fields). The Jotform API skips the form's required/captcha checks, so they are enforced here. Retries from the same conversation with the same category + message return the earlier reference.
- **Env (per environment, `infra/index.ts`):** `JOTFORM_API_KEY` (GitHub env secret), `JOTFORM_API_BASE` + `JOTFORM_TALK2US_FORM_ID` (GitHub vars), `ASSISTANT_REQUEST_TAG` (derived: `[DEV TEST]` / `[UAT TEST]`, empty on prod — every env posts to the live form).
- **Agent config:** `agent/prompt.md` is one channel-aware prompt for text chat, website voice and phone (`{{system__is_text_only}}` switches on the spoken rules). Pushed with `node scripts/elevenlabs-configure-agent.mjs <env>`, which also upserts the webhook tool + secret and makes voice the default (the widget still forces text-only for typed chat).

---

## Strapi Shared Components

| Component | Fields | Used In |
|---|---|---|
| `shared.link` | label, href, isExternal, variant (primary/secondary/outline/text) | CTAs everywhere |
| `shared.seo` | metaTitle, metaDescription, metaImage, canonicalURL | All page types + `site-config.defaultSeo` (site-wide fallback; page fields override per-field via `usePageSeo`) |
| `shared.nav-item` | label, href, isExternal, badge (optional pill after the label, e.g. "New") | header |
| `shared.nav-dropdown` | label, href, columns (nav-column[]) | header nav |
| `shared.nav-column` | heading, links (shared.link[]), image, imageLink | header dropdown |
| `shared.hero-slide` | image, heading, subheading, cta | blocks.hero carousel |
| `shared.feature-item` | icon/image, heading, body | blocks.feature-grid |
| `shared.stat-item` | label, value | blocks.stats-counter |
| `shared.footer-column` | heading, links (shared.link[]) | footer |
| `shared.app-store-link` | platform (ios/android), label, url | blocks.app-download |
| `shared.help-contact` | icon, text, href, action (link/open-chat) | blocks.help-contacts |
| `shared.step-item` | title, description, icon, cta (shared.link) | blocks.steps-row |

---

## Animations

**Current state: no animation libraries.** All motion is CSS-only via Tailwind.

| Effect | Implementation | Used In |
|---|---|---|
| Scroll fade-in | `useScrollFadeIn` hook (IntersectionObserver + CSS transition) | Block sections |
| Scroll slide-in (overlay) | `useScrollFadeIn` + Tailwind `translate-x-12`/`-translate-x-12` | `OverlaySection.tsx` (image + panel slide toward center from opposite sides on scroll) |
| Nav transitions | CSS `transition` classes | Header mobile menu |
| Hero carousel | CSS / JS interval (no library) | `HeroCarousel.tsx` |

> If adding animations: prefer **Framer Motion** (already in ecosystem via Framer prototype). Install: `npm install framer-motion` in `frontend/`.

---

## Infrastructure (Azure via Pulumi)

| Resource | Type | Config |
|---|---|---|
| Resource Group | `azure-native.resources.ResourceGroup` | Region: Southeast Asia, name: `amclub-rg` |
| Container Registry | `azure-native.containerregistry.Registry` | Basic SKU |
| PostgreSQL Server | `azure-native.dbforpostgresql.FlexibleServer` | v16, Standard_B1ms, 32GB, 21-day backups on `prod` (7-day on `dev`/`uat`), TLS 1.2+, `max_connections=100`, `idle_session_timeout=5m`, `idle_in_transaction_session_timeout=60s`, `statement_timeout=30s` |
| Storage Account | `azure-native.storage.StorageAccount` | Standard LRS, `allowBlobPublicAccess: true` (required by media container) |
| File Share | `azure-native.storage.FileShare` | 5GB quota (legacy `/data` mount; only holds previously seeded uploads) |
| Blob Container `media` | `azure-native.storage.BlobContainer` | `publicAccess: Blob` — Strapi Media Library backing store |
| Log Analytics | `azure-native.operationalinsights.Workspace` | Per-GB, 30-day retention |
| Container Apps Env | `azure-native.app.ManagedEnvironment` | Linked to Log Analytics |
| Container App | `azure-native.app.ContainerApp` | 1 replica, 1 CPU / 1GB RAM, liveness + startup probes |

**Secrets auto-generated:** DB password, app keys ×2, API token salt, admin JWT, transfer token salt, encryption key, JWT secret.

**Secrets from GitHub environments:** ElevenLabs API key, Teamup token/key, Entra ID client secret, Jotform API key (optional).

**Outputs:** `resourceGroupName`, `appUrl`, `postgresHost`, `containerRegistryLoginServer`

**IaC entry point:** `infra/index.ts`

---

## Responsive Behaviour Summary

| Breakpoint | Width | Nav |
|---|---|---|
| Mobile | 320–767px | Hamburger |
| Tablet | 768–1199px | Hamburger |
| Desktop L | 1200–1439px | Floating dark navy bar |
| Desktop XL | 1440px+ | Full-width top bar |

Tailwind custom breakpoints: `xl` = 75rem (1200px), `2xl` = 90rem (1440px).

---

## Key Source Files

| Purpose | Path |
|---|---|
| API utility | `frontend/src/lib/api.ts` |
| TypeScript types | `frontend/src/lib/types.ts` |
| Static subpage data | `frontend/src/data/subpages.ts` |
| Tailwind theme | `frontend/src/index.css` |
| Nav data hook | `frontend/src/hooks/useHeaderData.ts` |
| Scroll animation hook | `frontend/src/hooks/useScrollFadeIn.ts` |
| App router | `frontend/src/App.tsx` |
| Design spec | `DESIGN.md` |
| Framer prototype | https://tactesting.framer.website |
