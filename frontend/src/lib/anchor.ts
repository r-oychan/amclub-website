import { isValidElement, type ReactNode } from 'react';
import { INTERNAL_HASH_EVENT } from '../hooks/use-url-hash';

/**
 * Deterministically convert a heading or label into a URL-safe kebab-case
 * fragment identifier (without a leading `#`). Safe for both SSR and client
 * hydration because it depends only on its string arguments.
 */
export function slugifyAnchor(input?: string | null, fallback?: string): string | undefined {
  const raw = (input ?? '').trim() || (fallback ?? '').trim();
  if (!raw) return undefined;

  const slug = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (slug) return slug;
  if (fallback && fallback !== input) return slugifyAnchor(fallback);
  return undefined;
}

/**
 * Create a per-render deterministic slug generator that disambiguates
 * repeated headings (`overview`, `overview-2`, `overview-3`, ...).
 */
export function createSlugger(prefix?: string) {
  const counts = new Map<string, number>();
  const cleanPrefix = prefix ? slugifyAnchor(prefix) : undefined;

  return (input?: string | null, fallback?: string): string | undefined => {
    const base = slugifyAnchor(input, fallback);
    if (!base) return undefined;
    const key = cleanPrefix ? `${cleanPrefix}-${base}` : base;
    const prev = counts.get(key) ?? 0;
    const next = prev + 1;
    counts.set(key, next);
    return next === 1 ? key : `${key}-${next}`;
  };
}

/**
 * Recursively extract plain text from a ReactNode tree so markdown and
 * rich-text headings receive deterministic `id` attributes on SSR and client.
 */
export function reactNodeText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(reactNodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return reactNodeText(node.props.children);
  }
  return '';
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

/**
 * Locate the visible DOM element for a given anchor id. Supports responsive
 * layouts that render a mobile-only alias via `data-anchor-id` without
 * duplicating HTML `id` attributes.
 */
export function findAnchorElement(rawId: string): HTMLElement | null {
  if (typeof document === 'undefined' || !rawId) return null;
  let id = rawId.replace(/^#/, '');
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep raw id when malformed percent-encoding is passed.
  }
  if (!id) return null;

  const esc = escapeAttrValue(id);
  const candidates = document.querySelectorAll<HTMLElement>(
    `#${esc}, [data-anchor-id="${esc}"]`,
  );
  let fallback: HTMLElement | null = null;
  for (const el of candidates) {
    if (!fallback) fallback = el;
    if (el.getClientRects().length > 0) return el;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// Shared programmatic-scroll & silent-hash coordination
// ---------------------------------------------------------------------------
// Next.js App Router patches `history.replaceState` and `history.pushState`
// so every history write re-renders router consumers and wakes `useUrlHash()`.
// Tracking handled hashes and active programmatic scroll in one shared module
// prevents scroll-spy observers (`HashAnchorManager` and `DiningPromotionsPage`)
// from hijacking initial `#hash` deep-links or mid-flight smooth scrolls.

const hasInitialWindowHash =
  typeof window !== 'undefined' && window.location.hash.length > 1;

let programmaticScrollUntil = hasInitialWindowHash ? Date.now() + 1800 : 0;
let programmaticScrollCeiling = hasInitialWindowHash ? Date.now() + 2600 : 0;
let userScrolledSinceNav = false;
let lastHandledHash: string | null = null;

if (typeof window !== 'undefined') {
  const onBrowserHashNavigation = () => {
    lastHandledHash = null;
  };
  window.addEventListener('hashchange', onBrowserHashNavigation, true);
  window.addEventListener('popstate', onBrowserHashNavigation, true);
}

function normalizeHash(rawHash: string): string {
  const trimmed = rawHash.trim();
  if (!trimmed || trimmed === '#') return '';
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

export function markProgrammaticScroll(durationMs = 1300): void {
  const now = Date.now();
  programmaticScrollUntil = Math.max(programmaticScrollUntil, now + durationMs);
  programmaticScrollCeiling = Math.max(programmaticScrollCeiling, now + Math.max(durationMs, 2000));
}

export function bumpProgrammaticScrollIdle(idleMs = 220): void {
  const now = Date.now();
  if (now < programmaticScrollUntil && now < programmaticScrollCeiling) {
    programmaticScrollUntil = Math.min(programmaticScrollCeiling, Math.max(programmaticScrollUntil, now + idleMs));
  }
}

export function clearProgrammaticScroll(): void {
  programmaticScrollUntil = 0;
  programmaticScrollCeiling = 0;
}

export function isProgrammaticScrollActive(): boolean {
  return Date.now() < programmaticScrollUntil;
}

export function markUserScrolled(): void {
  userScrolledSinceNav = true;
}

export function hasUserScrolled(): boolean {
  return userScrolledSinceNav;
}

export function resetAnchorNavigationState(hasInitialHash: boolean): void {
  userScrolledSinceNav = false;
  lastHandledHash = null;
  if (hasInitialHash) {
    markProgrammaticScroll(1600);
  } else {
    clearProgrammaticScroll();
  }
}

export function markHashHandled(hash: string): void {
  lastHandledHash = normalizeHash(hash);
}

export function clearHandledHash(): void {
  lastHandledHash = null;
}

export function isHashHandled(hash: string): boolean {
  if (lastHandledHash === null) return false;
  return normalizeHash(hash) === lastHandledHash;
}

/**
 * Reflect active scroll-spy or in-place UI state (`#promo-...`, FAQ item,
 * operating-hours tab, gallery album, category filter) in the URL without
 * creating a history entry or triggering deep-link auto-scrolling.
 */
export function replaceUrlHashSilently(nextHash: string): void {
  if (typeof window === 'undefined') return;
  const { pathname, search, hash } = window.location;
  const normalized = normalizeHash(nextHash);
  lastHandledHash = normalized;
  if (hash !== normalized) {
    window.history.replaceState(null, '', `${pathname}${search}${normalized}`);
  }
  window.dispatchEvent(new Event(INTERNAL_HASH_EVENT));
}

/**
 * Push a user-chosen `#id` anchor into browser history so the Back button
 * returns to the previous position. Marks the hash as handled when the caller
 * scrolls to the element directly.
 */
export function pushUrlHash(idOrHash: string, options?: { handled?: boolean }): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeHash(idOrHash);
  if (!normalized) return;
  if (options?.handled !== false) {
    lastHandledHash = normalized;
  } else {
    lastHandledHash = null;
  }
  const { pathname, search, hash } = window.location;
  if (hash !== normalized) {
    window.history.pushState(null, '', `${pathname}${search}${normalized}`);
  }
  window.dispatchEvent(new Event(INTERNAL_HASH_EVENT));
}

/**
 * Scroll smoothly (or instantly) to an anchor element, accounting for the
 * floating/sticky top navigation bar via CSS `scroll-margin-top`.
 */
export function scrollToAnchorElement(
  el: HTMLElement,
  behavior: ScrollBehavior = 'smooth',
): void {
  markProgrammaticScroll(behavior === 'instant' ? 600 : 1400);
  el.scrollIntoView({ behavior, block: 'start' });
}
