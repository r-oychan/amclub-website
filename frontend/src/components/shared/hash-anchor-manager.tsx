import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useUrlHash } from '../../hooks/use-url-hash';
import {
  bumpProgrammaticScrollIdle,
  clearProgrammaticScroll,
  findAnchorElement,
  hasUserScrolled,
  isHashHandled,
  isProgrammaticScrollActive,
  markProgrammaticScroll,
  markUserScrolled,
  pushUrlHash,
  replaceUrlHashSilently,
  resetAnchorNavigationState,
  scrollToAnchorElement,
} from '../../lib/anchor';

const INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, summary, [role="button"]';
const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);

function resolveAnchorId(el: Element): string | null {
  const direct = el.getAttribute('id') || el.getAttribute('data-anchor-id');
  if (direct) return direct;
  const ancestor = el.closest('[id], [data-anchor-id]');
  if (!ancestor) return null;
  return ancestor.getAttribute('id') || ancestor.getAttribute('data-anchor-id');
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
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
  const initialPathHashRef = useRef<string | null>(
    typeof window !== 'undefined' && window.location.hash.length > 1
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : null,
  );

  // Reset scroll-spy state on route changes; scroll to top only when no hash is present.
  useEffect(() => {
    const currentHash = window.location.hash;
    const hasHash = currentHash.length > 1;
    initialPathHashRef.current = hasHash ? `${pathname}${search}${currentHash}` : null;
    resetAnchorNavigationState(hasHash);
    if (!hasHash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [pathname, search]);

  // Deep-link scroll: bring `#target` into view immediately if mounted, or as soon
  // as async Strapi / dynamic chunk content renders into `<main>`.
  useEffect(() => {
    const activeHash = hash || (typeof window !== 'undefined' ? window.location.hash : '');
    if (!activeHash || activeHash === '#') return;
    if (isHashHandled(activeHash)) return;

    const currentFull = `${pathname}${search}${activeHash}`;
    const isInitialDeepLink = initialPathHashRef.current === currentFull;
    const behavior: ScrollBehavior = isInitialDeepLink ? ('instant' as ScrollBehavior) : 'smooth';

    markProgrammaticScroll(isInitialDeepLink ? 1600 : 1400);

    let stopped = false;
    let resizeObserver: ResizeObserver | null = null;
    let settleTimeoutId = 0;

    const startInitialLayoutSettle = () => {
      if (!isInitialDeepLink || typeof ResizeObserver === 'undefined') return;
      const root = document.querySelector('main') ?? document.body;
      resizeObserver = new ResizeObserver(() => {
        if (stopped || hasUserScrolled()) {
          resizeObserver?.disconnect();
          return;
        }
        const el = findAnchorElement(activeHash);
        if (!el) return;
        const margin = parseFloat(window.getComputedStyle(el).scrollMarginTop) || 0;
        const top = el.getBoundingClientRect().top;
        const atDocumentBottom =
          top > margin &&
          window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        if (!atDocumentBottom && Math.abs(top - margin) > 4) {
          scrollToAnchorElement(el, 'instant' as ScrollBehavior);
        }
      });
      resizeObserver.observe(root);
      settleTimeoutId = window.setTimeout(() => {
        resizeObserver?.disconnect();
      }, 1400);
    };

    const scrollTarget = (): boolean => {
      const target = findAnchorElement(activeHash);
      if (!target) return false;
      markProgrammaticScroll(isInitialDeepLink ? 1600 : 1400);
      requestAnimationFrame(() => {
        if (stopped) return;
        scrollToAnchorElement(target, behavior);
        startInitialLayoutSettle();
      });
      return true;
    };

    if (scrollTarget()) {
      return () => {
        stopped = true;
        resizeObserver?.disconnect();
        if (settleTimeoutId) window.clearTimeout(settleTimeoutId);
      };
    }

    const root = document.querySelector('main') ?? document.body;
    const observer = new MutationObserver(() => {
      if (scrollTarget()) {
        observer.disconnect();
      }
    });
    observer.observe(root, { childList: true, subtree: true });

    const timeoutId = window.setTimeout(() => observer.disconnect(), 5000);
    return () => {
      stopped = true;
      observer.disconnect();
      resizeObserver?.disconnect();
      window.clearTimeout(timeoutId);
      if (settleTimeoutId) window.clearTimeout(settleTimeoutId);
    };
  }, [pathname, search, hash]);

  // Delegated click handler: clicking a `[data-anchor-heading]` (outside links/buttons)
  // updates the URL `#hash` and scrolls the header cleanly into view; clicking a
  // same-page `#hash` anchor re-scrolls smoothly even if the hash is already active.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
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
            initialPathHashRef.current = null;
            pushUrlHash(rawHref, { handled: true });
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
              initialPathHashRef.current = null;
              pushUrlHash(url.hash, { handled: true });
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

      initialPathHashRef.current = null;
      pushUrlHash(id, { handled: true });
      scrollToAnchorElement(anchorEl, 'smooth');
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Track genuine user scroll gestures + passive scroll-spy updating `#slug`
  // via `history.replaceState` so Back-button history stays clean.
  useEffect(() => {
    let rafId = 0;

    const onUserScrollGesture = () => {
      clearProgrammaticScroll();
      markUserScrolled();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (!SCROLL_KEYS.has(event.key)) return;
      if (isEditableElement(event.target)) return;
      onUserScrollGesture();
    };

    const onPointerDown = (event: PointerEvent) => {
      // Clicking the browser's vertical scrollbar track/thumb
      if (event.clientX >= document.documentElement.clientWidth) {
        onUserScrollGesture();
      }
    };

    const updateActiveHash = () => {
      rafId = 0;
      if (isProgrammaticScrollActive()) return;
      if (!hasUserScrolled()) return;

      const main = document.querySelector('main');
      if (!main) return;
      if (main.querySelector('[data-custom-hash-spy="true"], [data-preserve-hash="true"]')) {
        return;
      }

      if (window.scrollY < 100) {
        replaceUrlHashSilently('');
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
        replaceUrlHashSilently(activeId);
      }
    };

    const onScroll = () => {
      if (isProgrammaticScrollActive()) {
        bumpProgrammaticScrollIdle(220);
        return;
      }
      markUserScrolled();
      if (rafId) return;
      rafId = requestAnimationFrame(updateActiveHash);
    };

    window.addEventListener('wheel', onUserScrollGesture, { passive: true });
    window.addEventListener('touchmove', onUserScrollGesture, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('wheel', onUserScrollGesture);
      window.removeEventListener('touchmove', onUserScrollGesture);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pathname]);

  return null;
}
