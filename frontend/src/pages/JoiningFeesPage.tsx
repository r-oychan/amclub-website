import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import ReactMarkdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { fetchAPI } from '../lib/api';
import { createSlugger } from '../lib/anchor';
import { isHardLink } from '../lib/links';
import { DetailHeroBanner } from '../components/detail/DetailHeroBanner';
import { DetailBreadcrumb } from '../components/detail/DetailBreadcrumb';
import { CtaIcon } from '../components/shared/CtaIcon';
import { Markdown } from '../components/shared/Markdown';
import { usePageSeo } from '../hooks/usePageSeo';
import type { PageSeo } from '../lib/seo';
import {
  JOINING_FEES_FALLBACK,
  type JoiningFeesData,
  type PricedCard,
  type CorporateClassCard,
  type JoiningFeesLink,
  type SupplementaryCard,
} from '../data/joiningFees';

type StrapiLink = {
  label: string;
  href?: string;
  isExternal?: boolean;
  variant?: 'primary' | 'accent' | 'outline';
};

// Strapi stores `breakdown` as a single `text` field (newline-separated),
// not a repeatable. So the API returns it as `string` even though the
// rendered shape needs `string[]`. Mirror that here so we normalize at
// the boundary instead of crashing inside IndividualCardView.map().
type StrapiPricedCard = Omit<PricedCard, 'breakdown'> & { breakdown?: string | string[] };

// Strapi sends shared.priced-card components for both `individualCards`
// and `supplementaryCards`. The supplementary section ignores pricing
// fields; only name/description/cta/secondaryCta are read at render.
type StrapiSupplementaryCard = {
  name?: string;
  description?: string;
  cta?: StrapiLink | null;
  secondaryCta?: StrapiLink | null;
};

export interface StrapiJoiningFeesPage {
  title?: string | null;
  individualHeading?: string | null;
  individualSubheading?: string | null;
  individualCtas?: StrapiLink[] | null;
  individualCards?: StrapiPricedCard[] | null;
  corporateHeading?: string | null;
  corporateIntro1?: string | null;
  corporateIntro2?: string | null;
  corporateCtas?: StrapiLink[] | null;
  corporateCards?: CorporateClassCard[] | null;
  nominationFeeHeading?: string | null;
  nominationFeeBody?: string | null;
  supplementaryHeading?: string | null;
  supplementarySubheading?: string | null;
  supplementaryCards?: StrapiSupplementaryCard[] | null;
  refundHeading?: string | null;
  refundBody?: string | null;
  additionalNotesHeading?: string | null;
  additionalNotes?: { text: string }[] | null;
  seo?: PageSeo | null;
}

function normalizeIndividualCards(
  api: StrapiPricedCard[] | null | undefined,
  fallback: PricedCard[],
): PricedCard[] {
  if (api === undefined) return fallback;
  if (!api || api.length === 0) return [];
  return api.map((c) => ({
    ...c,
    breakdown:
      Array.isArray(c.breakdown)
        ? c.breakdown
        : typeof c.breakdown === 'string'
          ? c.breakdown.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
          : [],
  }));
}

const PILL_BASE =
  'inline-flex items-center gap-2 rounded-full uppercase transition-shadow hover:shadow-md';
const PILL_STYLE_BASE = {
  padding: '12px 16px 12px 24px',
  fontSize: '13.6px',
  fontWeight: 700,
  letterSpacing: '0.04em',
  boxShadow: 'rgba(32, 99, 171, 0.07) 0px 20px 19px -12px',
} as const;

const VARIANT_STYLES: Record<
  NonNullable<JoiningFeesLink['variant']>,
  { className: string; arrowClass: string; style?: React.CSSProperties }
> = {
  primary: {
    className: 'bg-primary text-white border border-primary',
    arrowClass: 'text-white',
  },
  accent: {
    className: 'bg-accent text-white border border-accent',
    arrowClass: 'text-white',
  },
  outline: {
    className: 'bg-white text-primary border border-primary/10',
    arrowClass: 'text-accent',
  },
};

function CtaPill({ link }: { link: JoiningFeesLink }) {
  const variant = link.variant ?? 'outline';
  const v = VARIANT_STYLES[variant];
  const inner = (
    <>
      {link.label}
      <CtaIcon name="arrow" size={20} className={v.arrowClass} />
    </>
  );
  const className = `${PILL_BASE} ${v.className}`;
  return link.isExternal ? (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={PILL_STYLE_BASE}
    >
      {inner}
    </a>
  ) : (
    <Link to={link.href} className={className} style={PILL_STYLE_BASE}>
      {inner}
    </Link>
  );
}

// Renders a corner ribbon flag in the top-left of a card:
//   positive → solid pink (Payment Plan Available, 4-Year Plan Available)
//   negative → solid grey (Currently Closed)
// The ribbon shares the card's top-left corner radius and is absolutely
// positioned so it sits flush with the card's edge.
function CornerRibbon({
  tone,
  children,
}: {
  tone?: 'positive' | 'negative';
  children: React.ReactNode;
}) {
  const isPositive = tone !== 'negative';
  return (
    <span
      className="absolute top-0 left-0 inline-flex items-center uppercase text-white"
      style={{
        backgroundColor: isPositive ? '#DF4661' : '#9DA1A8',
        padding: '6px 14px',
        borderTopLeftRadius: '4px',
        borderBottomRightRadius: '4px',
        fontSize: '11.2px',
        fontWeight: 700,
        letterSpacing: '0.06em',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

// Pill-style badge used inline above a heading (e.g. corporate cards
// where the label sits inside the card content rather than on the edge).
function InlineBadge({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="inline-flex items-center self-start uppercase"
      style={{
        backgroundColor: 'rgba(0, 30, 98, 0.06)',
        color: '#001E62',
        padding: '6px 12px',
        borderRadius: '999px',
        fontSize: '11.2px',
        fontWeight: 700,
        letterSpacing: '0.06em',
      }}
    >
      {children}
    </span>
  );
}

function IndividualCardView({ card, anchorId }: { card: PricedCard; anchorId?: string }) {
  return (
    <div
      id={anchorId}
      className="relative bg-white flex flex-col overflow-hidden"
      style={{ padding: '32px 24px', gap: '20px', borderRadius: '4px' }}
    >
      {card.badge && <CornerRibbon tone={card.badgeTone}>{card.badge}</CornerRibbon>}
      <h3
        data-anchor-heading={anchorId ? '' : undefined}
        className="font-heading text-primary"
        style={{
          fontSize: '24px',
          fontWeight: 300,
          fontStyle: 'italic',
          letterSpacing: '-0.72px',
          lineHeight: '28.8px',
          marginTop: card.badge ? '24px' : 0,
        }}
      >
        {card.name}
      </h3>
      <div
        className="bg-primary/20"
        style={{ height: '1px', width: '60px', marginTop: '-8px' }}
      />
      <p className="text-text-dark/80" style={{ fontSize: '15.2px', lineHeight: '22px' }}>
        {card.description}
      </p>
      <div className="flex flex-col" style={{ gap: '6px', marginTop: '4px' }}>
        <p
          className="text-text-dark/60 uppercase"
          style={{ fontSize: '11.2px', fontWeight: 700, letterSpacing: '0.06em' }}
        >
          {card.feeLabel}
        </p>
        <p
          className="font-heading text-accent"
          style={{
            fontSize: '28.8px',
            fontWeight: 300,
            fontStyle: 'italic',
            letterSpacing: '-0.864px',
            lineHeight: '32px',
          }}
        >
          {card.feeAmount}
        </p>
      </div>
      <div className="flex flex-col" style={{ gap: '4px', marginTop: '4px' }}>
        {card.breakdownLabel && (
          <p
            className="text-text-dark/60 uppercase"
            style={{ fontSize: '11.2px', fontWeight: 700, letterSpacing: '0.06em' }}
          >
            {card.breakdownLabel}
          </p>
        )}
        {card.breakdown.map((line) => (
          <p key={line} className="text-text-dark" style={{ fontSize: '14.4px', lineHeight: '21px' }}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

function SupplementaryCardView({ card, anchorId }: { card: SupplementaryCard; anchorId?: string }) {
  // Inline-pill style for `[Register here](url)` and similar links inside
  // the card description. Mirrors PILL_BASE/PILL_STYLE_BASE but scaled
  // smaller so it fits comfortably between paragraphs.
  const INLINE_PILL_CLASS = `${PILL_BASE} bg-accent text-white border border-accent`;
  const INLINE_PILL_STYLE = {
    padding: '8px 14px 8px 18px',
    fontSize: '12px',
    fontWeight: 700,
    letterSpacing: '0.04em',
    boxShadow: 'rgba(32, 99, 171, 0.07) 0px 20px 19px -12px',
  } as const;

  return (
    <div
      id={anchorId}
      className="relative bg-white flex flex-col overflow-hidden"
      style={{ padding: '32px 24px', gap: '20px', borderRadius: '4px' }}
    >
      <h3
        data-anchor-heading={anchorId ? '' : undefined}
        className="font-heading text-primary"
        style={{
          fontSize: '24px',
          fontWeight: 300,
          fontStyle: 'italic',
          letterSpacing: '-0.72px',
          lineHeight: '28.8px',
        }}
      >
        {card.name}
      </h3>
      {card.description && (
        <div className="text-text-dark flex flex-col" style={{ fontSize: '14.4px', lineHeight: '21.6px', gap: '12px' }}>
          <ReactMarkdown
            remarkPlugins={[remarkBreaks]}
            rehypePlugins={[rehypeRaw, rehypeSanitize]}
            components={{
              p: ({ children }) => <p>{children}</p>,
              strong: ({ children }) => <strong className="text-primary">{children}</strong>,
              a: ({ href, children }) => {
                const external = isHardLink(href);
                return (
                  <a
                    href={href}
                    target={external ? '_blank' : undefined}
                    rel={external ? 'noopener noreferrer' : undefined}
                    className={INLINE_PILL_CLASS}
                    style={INLINE_PILL_STYLE}
                  >
                    {children}
                    <CtaIcon name="arrow" size={16} className="text-white" />
                  </a>
                );
              },
            }}
          >
            {card.description}
          </ReactMarkdown>
        </div>
      )}
      {(card.cta || card.secondaryCta) && (
        <div className="flex flex-col items-start" style={{ gap: '10px' }}>
          {card.cta && <CtaPill link={card.cta} />}
          {card.secondaryCta && <CtaPill link={card.secondaryCta} />}
        </div>
      )}
    </div>
  );
}

function CorporateCardView({ card, anchorId }: { card: CorporateClassCard; anchorId?: string }) {
  return (
    <div
      id={anchorId}
      className="bg-white flex flex-col"
      style={{ padding: '32px 24px', gap: '20px', borderRadius: '4px' }}
    >
      {card.badge && <InlineBadge>{card.badge}</InlineBadge>}
      <h3
        data-anchor-heading={anchorId ? '' : undefined}
        className="font-heading text-primary"
        style={{
          fontSize: '24px',
          fontWeight: 300,
          fontStyle: 'italic',
          letterSpacing: '-0.72px',
          lineHeight: '28.8px',
        }}
      >
        {card.className}
      </h3>
      <p
        className="text-text-dark/80"
        style={{ fontSize: '17.6px', fontWeight: 700, lineHeight: '24px' }}
      >
        {card.nominees}
      </p>
      <div className="flex flex-col" style={{ gap: '6px', marginTop: '4px' }}>
        <p
          className="text-text-dark/60 uppercase"
          style={{ fontSize: '11.2px', fontWeight: 700, letterSpacing: '0.06em' }}
        >
          Joining Fee (w/GST)
        </p>
        <p
          className="font-heading text-accent"
          style={{
            fontSize: '28.8px',
            fontWeight: 300,
            fontStyle: 'italic',
            letterSpacing: '-0.864px',
            lineHeight: '32px',
          }}
        >
          {card.joiningFee}
        </p>
      </div>
      <div className="flex flex-col" style={{ gap: '6px', marginTop: '4px' }}>
        <p
          className="text-text-dark/60 uppercase"
          style={{ fontSize: '11.2px', fontWeight: 700, letterSpacing: '0.06em' }}
        >
          Annual Fee (w/GST)
        </p>
        <p
          className="font-heading text-accent"
          style={{
            fontSize: '28.8px',
            fontWeight: 300,
            fontStyle: 'italic',
            letterSpacing: '-0.864px',
            lineHeight: '32px',
          }}
        >
          {card.annualFee}
        </p>
      </div>
    </div>
  );
}

function pickArr<T>(api: T[] | null | undefined, fallback: T[]): T[] {
  if (api === undefined) return fallback;
  return api ?? [];
}
function pickStr(api: string | null | undefined, fallback: string): string {
  return api && api.trim() ? api : fallback;
}
function pickOptStr(api: string | null | undefined, fallback: string): string {
  return api !== undefined ? (api ?? '') : fallback;
}
function normalizeSupplementaryCards(
  api: StrapiSupplementaryCard[] | null | undefined,
  fallback: SupplementaryCard[],
): SupplementaryCard[] {
  if (api === undefined) return fallback;
  if (!api || api.length === 0) return [];
  return api.map((c) => ({
    name: c.name ?? '',
    description: c.description ?? '',
    cta: c.cta ? { label: c.cta.label, href: c.cta.href ?? '#', isExternal: c.cta.isExternal, variant: c.cta.variant } : undefined,
    secondaryCta: c.secondaryCta ? { label: c.secondaryCta.label, href: c.secondaryCta.href ?? '#', isExternal: c.secondaryCta.isExternal, variant: c.secondaryCta.variant } : undefined,
  }));
}

function normalizeLinks(api: StrapiLink[] | null | undefined, fallback: JoiningFeesLink[]): JoiningFeesLink[] {
  if (api === undefined) return fallback;
  if (!api || api.length === 0) return [];
  return api.map((l, i) => ({
    label: l.label,
    href: l.href ?? '#',
    isExternal: l.isExternal,
    // Fall back to the same variant the static design uses at this slot
    // so a CMS entry that omits `variant` still renders the intended
    // primary/accent/outline style.
    variant: l.variant ?? fallback[i]?.variant,
  }));
}

export function JoiningFeesView({ data }: { data: JoiningFeesData }) {
  const slug = createSlugger();
  const individualId = slug(data.individualHeading, 'individual-membership');
  const corporateId = slug(data.corporateHeading, 'corporate-membership');
  const nominationId = slug(data.nominationFeeHeading, 'nomination-fee');
  const supplementaryId = slug(data.supplementaryHeading, 'supplementary-membership');
  const refundId = slug(data.refundHeading, 'refund-policy');
  const notesId = slug(data.additionalNotesHeading, 'additional-notes');

  const showRefund = Boolean(data.refundHeading || data.refundBody);
  const showNotes = data.additionalNotes.length > 0;

  return (
    <>
      <DetailHeroBanner />
      <DetailBreadcrumb parentLabel="Membership" parentHref="/membership" currentName="Joining Fees" />

      {/* ── Individual Membership Categories ── */}
      {(data.individualHeading || data.individualCards.length > 0) && (
        <section id={individualId} data-spy-anchor={individualId ? 'true' : undefined} className="bg-bg pb-[80px]">
          <div className="max-w-7xl mx-auto px-10 flex flex-col" style={{ gap: '40px' }}>
            <div className="text-center flex flex-col" style={{ gap: '16px' }}>
              <h2
                data-anchor-heading={individualId ? '' : undefined}
                className="font-heading text-primary"
                style={{
                  fontSize: '38.4px',
                  fontWeight: 300,
                  fontStyle: 'italic',
                  letterSpacing: '-1.152px',
                  lineHeight: '42.24px',
                }}
              >
                {data.individualHeading}
              </h2>
              {data.individualSubheading && (
                <p
                  className="text-text-dark/70 max-w-2xl mx-auto"
                  style={{ fontSize: '17.6px', lineHeight: '26.4px' }}
                >
                  {data.individualSubheading}
                </p>
              )}
              {data.individualCtas.length > 0 && (
                <div className="flex flex-wrap justify-center gap-3" style={{ marginTop: '8px' }}>
                  {data.individualCtas.map((c) => (
                    <CtaPill key={c.label} link={c} />
                  ))}
                </div>
              )}
            </div>
            {data.individualCards.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
                {data.individualCards.map((c) => (
                  <IndividualCardView key={c.name} card={c} anchorId={slug(c.name)} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── Corporate Membership ── */}
      {(data.corporateHeading || data.corporateCards.length > 0 || data.nominationFeeHeading || data.nominationFeeBody) && (
        <section id={corporateId} data-spy-anchor={corporateId ? 'true' : undefined} className="bg-bg pb-[80px]">
          <div className="max-w-7xl mx-auto px-10 flex flex-col" style={{ gap: '40px' }}>
            <div className="flex flex-col" style={{ gap: '24px' }}>
              <h2
                data-anchor-heading={corporateId ? '' : undefined}
                className="font-heading text-primary text-center"
                style={{
                  fontSize: '38.4px',
                  fontWeight: 300,
                  fontStyle: 'italic',
                  letterSpacing: '-1.152px',
                  lineHeight: '42.24px',
                }}
              >
                {data.corporateHeading}
              </h2>
              {(data.corporateIntro1 || data.corporateIntro2) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <p className="text-text-dark" style={{ fontSize: '17.6px', lineHeight: '26.4px' }}>
                    {data.corporateIntro1}
                  </p>
                  <p className="text-text-dark" style={{ fontSize: '17.6px', lineHeight: '26.4px' }}>
                    {data.corporateIntro2}
                  </p>
                </div>
              )}
              {data.corporateCtas.length > 0 && (
                <div className="flex flex-wrap justify-center gap-3">
                  {data.corporateCtas.map((c) => (
                    <CtaPill key={c.label} link={c} />
                  ))}
                </div>
              )}
            </div>
            {data.corporateCards.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {data.corporateCards.map((c) => (
                  <CorporateCardView key={c.className} card={c} anchorId={slug(c.className)} />
                ))}
              </div>
            )}
            {(data.nominationFeeHeading || data.nominationFeeBody) && (
              <div
                id={nominationId}
                className="bg-white flex flex-col"
                style={{ padding: '32px 28px', gap: '12px', borderRadius: '4px' }}
              >
                {data.nominationFeeHeading && (
                  <h3
                    data-anchor-heading={nominationId ? '' : undefined}
                    className="font-heading text-primary"
                    style={{
                      fontSize: '22.4px',
                      fontWeight: 300,
                      fontStyle: 'italic',
                      letterSpacing: '-0.672px',
                      lineHeight: '28px',
                    }}
                  >
                    {data.nominationFeeHeading}
                  </h3>
                )}
                {data.nominationFeeBody && (
                  <p className="text-text-dark" style={{ fontSize: '15.2px', lineHeight: '22.8px' }}>
                    {data.nominationFeeBody}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── Supplementary Membership Categories ── */}
      {data.supplementaryCards.length > 0 && (
        <section id={supplementaryId} data-spy-anchor={supplementaryId ? 'true' : undefined} className="bg-bg pb-[80px]">
          <div className="max-w-7xl mx-auto px-10 flex flex-col" style={{ gap: '40px' }}>
            <div className="text-center flex flex-col" style={{ gap: '16px' }}>
              <h2
                data-anchor-heading={supplementaryId ? '' : undefined}
                className="font-heading text-primary"
                style={{
                  fontSize: '38.4px',
                  fontWeight: 300,
                  fontStyle: 'italic',
                  letterSpacing: '-1.152px',
                  lineHeight: '42.24px',
                }}
              >
                {data.supplementaryHeading}
              </h2>
              {data.supplementarySubheading && (
                <div className="max-w-2xl mx-auto text-center [&_p]:!text-text-dark/70">
                  <Markdown compact>{data.supplementarySubheading}</Markdown>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {data.supplementaryCards.map((c) => (
                <SupplementaryCardView key={c.name} card={c} anchorId={slug(c.name)} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Refund Policy / Additional Notes ── */}
      {(showRefund || showNotes) && (
        <section className="bg-bg pb-[80px]">
          <div className="max-w-7xl mx-auto px-10 grid grid-cols-1 lg:grid-cols-2 gap-12">
            {showRefund && (
              <div id={refundId} data-spy-anchor={refundId ? 'true' : undefined} className="flex flex-col" style={{ gap: '20px' }}>
                {data.refundHeading && (
                  <h2
                    data-anchor-heading={refundId ? '' : undefined}
                    className="font-heading text-primary"
                    style={{
                      fontSize: '26.56px',
                      fontWeight: 300,
                      fontStyle: 'italic',
                      letterSpacing: '-0.797px',
                    }}
                  >
                    {data.refundHeading}
                  </h2>
                )}
                {data.refundBody &&
                  data.refundBody.split('\n\n').filter(Boolean).map((p, i) => (
                    <p
                      key={i}
                      className="text-text-dark"
                      style={{ fontSize: i === 0 ? '17.6px' : '15.2px', lineHeight: i === 0 ? '26.4px' : '22.8px' }}
                    >
                      {p}
                    </p>
                  ))}
              </div>
            )}
            {showNotes && (
              <div id={notesId} data-spy-anchor={notesId ? 'true' : undefined} className="flex flex-col" style={{ gap: '20px' }}>
                {data.additionalNotesHeading && (
                  <h2
                    data-anchor-heading={notesId ? '' : undefined}
                    className="font-heading text-primary"
                    style={{
                      fontSize: '26.56px',
                      fontWeight: 300,
                      fontStyle: 'italic',
                      letterSpacing: '-0.797px',
                    }}
                  >
                    {data.additionalNotesHeading}
                  </h2>
                )}
                <ul className="list-disc pl-5 flex flex-col" style={{ gap: '10px' }}>
                  {data.additionalNotes.map((line) => (
                    <li
                      key={line}
                      className="text-text-dark"
                      style={{ fontSize: '15.2px', lineHeight: '22.8px' }}
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="py-10 bg-bg">
        <div className="max-w-7xl mx-auto px-10">
          <Link
            to="/membership"
            className="inline-flex items-center gap-2.5 font-bold uppercase text-primary hover:text-accent transition-colors"
            style={{ fontSize: '14.4px', letterSpacing: '0.576px' }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path
                d="M15 18L9 12L15 6"
                stroke="#DF4661"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Back to Membership
          </Link>
        </div>
      </section>
    </>
  );
}

function normalizePage(api: StrapiJoiningFeesPage): JoiningFeesData {
      const fb = JOINING_FEES_FALLBACK;
      return {
        individualHeading: pickStr(api.individualHeading, fb.individualHeading),
        individualSubheading: pickStr(api.individualSubheading, fb.individualSubheading),
        individualCtas: normalizeLinks(api.individualCtas, fb.individualCtas),
        individualCards: normalizeIndividualCards(api.individualCards, fb.individualCards),
        corporateHeading: pickStr(api.corporateHeading, fb.corporateHeading),
        corporateIntro1: pickStr(api.corporateIntro1, fb.corporateIntro1),
        corporateIntro2: pickStr(api.corporateIntro2, fb.corporateIntro2),
        corporateCtas: normalizeLinks(api.corporateCtas, fb.corporateCtas),
        corporateCards: pickArr(api.corporateCards, fb.corporateCards),
        nominationFeeHeading: pickOptStr(api.nominationFeeHeading, fb.nominationFeeHeading),
        nominationFeeBody: pickOptStr(api.nominationFeeBody, fb.nominationFeeBody),
        supplementaryHeading: pickOptStr(api.supplementaryHeading, fb.supplementaryHeading),
        supplementarySubheading: pickOptStr(api.supplementarySubheading, fb.supplementarySubheading),
        supplementaryCards: normalizeSupplementaryCards(api.supplementaryCards, fb.supplementaryCards),
        refundHeading: pickOptStr(api.refundHeading, fb.refundHeading),
        refundBody: pickOptStr(api.refundBody, fb.refundBody),
        additionalNotesHeading: pickOptStr(api.additionalNotesHeading, fb.additionalNotesHeading),
        additionalNotes: Array.isArray(api.additionalNotes)
          ? api.additionalNotes.map((n) => n.text).filter(Boolean)
          : fb.additionalNotes,
      };
}

export default function JoiningFeesPage({ initialData }: { initialData?: { api: StrapiJoiningFeesPage } } = {}) {
  const [data, setData] = useState<JoiningFeesData>(() => initialData ? normalizePage(initialData.api) : JOINING_FEES_FALLBACK);
  const [seo, setSeo] = useState<PageSeo | null>(initialData?.api.seo ?? null);
  usePageSeo(seo, !initialData);

  useEffect(() => {
    if (initialData) return;
    let cancelled = false;
    (async () => {
      const api = await fetchAPI<StrapiJoiningFeesPage>('/joining-fees-page');
      if (cancelled || !api) return;
      setSeo(api.seo ?? null);
      setData(normalizePage(api));
    })();
    return () => {
      cancelled = true;
    };
  }, [initialData]);

  return <JoiningFeesView data={data} />;
}
