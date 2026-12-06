import { isValidElement, type ReactNode } from 'react';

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

/**
 * Scroll smoothly (or instantly) to an anchor element, accounting for the
 * floating/sticky top navigation bar via CSS `scroll-margin-top`.
 */
export function scrollToAnchorElement(
  el: HTMLElement,
  behavior: ScrollBehavior = 'smooth',
): void {
  el.scrollIntoView({ behavior, block: 'start' });
}
