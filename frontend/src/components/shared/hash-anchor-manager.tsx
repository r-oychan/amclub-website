import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useUrlHash } from '../../hooks/use-url-hash';
import { findAnchorElement, scrollToAnchorElement } from '../../lib/anchor';

const INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, summary, [role="button"]';

function setUrlHashSilently(nextHash: string) {
  const { pathname, search, hash } = window.location;
  const normalized = nextHash ? (nextHash.startsWith('#') ? nextHash : `#${nextHash}`) : '';
  if (hash === normalized) return;
  window.history.replaceState(null, '', `${pathname}${search}${normalized}`);
}

function pushUrlHash(id: string) {
  const { pathname, search, hash } = window.location;
  const next = `#${id}`;
  if (hash !== next) {
    window.history.pushState(null, '', `${pathname}${search}${next}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
}

function resolveAnchorId(el: Element): string | null {
  const direct = el.getAttribute('id') || el.getAttribute('data-anchor-id');
  if (direct) return direct;
  const ancestor = el.closest('[id], [data-anchor-id]');
  if (!ancestor) return null;
  return ancestor.getAttribute('id') || ancestor.getAttribute('data-anchor-id');
}

/**
 * Site-wide URL `#` manager shared by both Vite (`App.tsx`) and Next.js SSR
 * (`SiteShell`). Handles:
 *  1. Deep-link scrolling on initial load, async CMS mount, and `#hash` changes
 *  2. Clicking any `[data-anchor-heading]` header to set `#slug` in the URL
 *  3. Passive rAF scroll-spy updating `#slug` (`replaceState`) as users scroll
 */
export function HashAnchorManager() {
  const { pathname, search } = useLocation();
  const hash = useUrlHash();
  const suppressSpyUntilRef = useRef<number>(0);
  const userScrolledRef = useRef<boolean>(false);
  const lastSpyHashRef = useRef<string | null>(null);

  // Reset scroll-spy state on route changes; scroll to top only when no hash is present.
  useEffect(() => {
    userScrolledRef.current = false;
    lastSpyHashRef.current = null;
    if (!window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [pathname, search]);

  // Deep-link scroll: bring `#target` into view immediately if mounted, or as soon
  // as async Strapi content renders into `<main>`.
  useEffect(() => {
    const activeHash = hash || (typeof window !== 'undefined' ? window.location.hash : '');
    if (!activeHash || activeHash === '#') return;
    if (activeHash === lastSpyHashRef.current) return;

    let stopped = false;
    const scrollTarget = (behavior: ScrollBehavior): boolean => {
      const target = findAnchorElement(activeHash);
      if (!target) return false;
      suppressSpyUntilRef.current = Date.now() + 900;
      requestAnimationFrame(() => {
        if (!stopped) scrollToAnchorElement(target, behavior);
      });
      return true;
    };

    if (scrollTarget('smooth')) return () => { stopped = true; };

    const root = document.querySelector('main') ?? document.body;
    const observer = new MutationObserver(() => {
      if (scrollTarget('smooth')) {
        observer.disconnect();
      }
    });
    observer.observe(root, { childList: true, subtree: true });

    const timeoutId = window.setTimeout(() => observer.disconnect(), 5000);
    return () => {
      stopped = true;
      observer.disconnect();
      window.clearTimeout(timeoutId);
    };
  }, [pathname, hash]);

  // Delegated click handler: clicking a `[data-anchor-heading]` (outside links/buttons)
  // updates the URL `#hash` and scrolls the header cleanly into view; clicking a
  // same-page `#hash` anchor re-scrolls smoothly even if the hash is already active.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;

      const link = target.closest('a[href]');
      if (link instanceof HTMLAnchorElement) {
        const rawHref = link.getAttribute('href') ?? '';
        if (rawHref === '#') return;
        if (rawHref.startsWith('#')) {
          const el = findAnchorElement(rawHref);
          if (el) {
            event.preventDefault();
            const id = rawHref.slice(1);
            lastSpyHashRef.current = `#${id}`;
            suppressSpyUntilRef.current = Date.now() + 900;
            pushUrlHash(id);
            scrollToAnchorElement(el, 'smooth');
          }
          return;
        }
        try {
          const url = new URL(link.href, window.location.origin);
          if (
            url.origin === window.location.origin &&
            url.pathname === window.location.pathname &&
            url.search === window.location.search &&
            url.hash.length > 1
          ) {
            const el = findAnchorElement(url.hash);
            if (el) {
              event.preventDefault();
              lastSpyHashRef.current = url.hash;
              suppressSpyUntilRef.current = Date.now() + 900;
              pushUrlHash(url.hash.slice(1));
              scrollToAnchorElement(el, 'smooth');
            }
          }
        } catch {
          // Ignore malformed hrefs.
        }
        return;
      }

      if (target.closest(INTERACTIVE_SELECTOR)) return;
      if (window.getSelection()?.toString()) return;

      const heading = target.closest('[data-anchor-heading]');
      if (!heading) return;
      const id = resolveAnchorId(heading);
      if (!id) return;
      const anchorEl = findAnchorElement(id);
      if (!anchorEl) return;

      lastSpyHashRef.current = `#${id}`;
      suppressSpyUntilRef.current = Date.now() + 900;
      pushUrlHash(id);
      scrollToAnchorElement(anchorEl, 'smooth');
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Passive scroll-spy: reflect the active section/header `#slug` in the address bar
  // using `history.replaceState` so Back-button history stays clean.
  useEffect(() => {
    let rafId = 0;

    const updateActiveHash = () => {
      rafId = 0;
      if (Date.now() < suppressSpyUntilRef.current) return;
      if (!userScrolledRef.current) return;

      const main = document.querySelector('main');
      if (!main) return;
      if (main.querySelector('[data-custom-hash-spy="true"], [data-preserve-hash="true"]')) {
        return;
      }

      if (window.scrollY < 100) {
        lastSpyHashRef.current = '';
        setUrlHashSilently('');
        return;
      }

      const nodes = main.querySelectorAll<HTMLElement>(
        '[data-spy-anchor][id], [data-spy-anchor][data-anchor-id], h2[id], h2[data-anchor-id]',
      );
      if (nodes.length === 0) return;

      const triggerY = Math.min(200, window.innerHeight * 0.32);
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48;

      let activeId: string | null = null;
      let activeTop = -Infinity;

      for (const el of nodes) {
        if (el.closest('[data-no-scroll-spy="true"]')) continue;
        if (el.getClientRects().length === 0) continue;
        const id = el.getAttribute('id') || el.getAttribute('data-anchor-id');
        if (!id) continue;

        const rect = el.getBoundingClientRect();
        const threshold = nearBottom ? window.innerHeight * 0.72 : triggerY;
        if (rect.top <= threshold && rect.top >= activeTop - 16) {
          // When two columns sit side-by-side at nearly the same vertical position,
          // keep the first one in reading order unless the new element is lower down.
          if (rect.top > activeTop + 16 || !activeId) {
            activeTop = rect.top;
            activeId = id;
          }
        }
      }

      if (activeId) {
        lastSpyHashRef.current = `#${activeId}`;
        setUrlHashSilently(activeId);
      }
    };

    const onScroll = () => {
      if (Date.now() >= suppressSpyUntilRef.current) {
        userScrolledRef.current = true;
      }
      if (rafId) return;
      rafId = requestAnimationFrame(updateActiveHash);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pathname]);

  return null;
}
