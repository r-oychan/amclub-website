import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router';
import { responsiveImageProps } from '../../lib/image';
import { Link } from '../shared/site-link';
import { useHeaderData, type HeaderData } from '../../hooks/useHeaderData';
import type { NavItemConfig, NavChild } from '../../hooks/useHeaderData';

function NavLink({ href, isExternal, className, style, onClick, ariaLabel, children }: {
  href: string;
  isExternal?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  ariaLabel?: string;
  children: React.ReactNode;
}) {
  if (isExternal) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} className={className} style={style} onClick={onClick}>
        {children}
      </a>
    );
  }
  return <Link to={href} aria-label={ariaLabel} className={className} style={style} onClick={onClick}>{children}</Link>;
}

export function Header({ initialData }: { initialData?: HeaderData } = {}) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  // Defer decorative mega-menu thumbnail downloads until after initial LCP/idle
  // or first header pointer/focus interaction so 1.1+ MB of hidden images never
  // compete with the hero image on initial page load.
  const [dropdownMediaReady, setDropdownMediaReady] = useState(false);
  const dropdownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const location = useLocation();
  const headerData = useHeaderData(initialData);

  const { logoUrl, navItems, ctaButton } = headerData;
  const leftItems = navItems.slice(0, 4);
  const rightItems = navItems.slice(4);

  useEffect(() => {
    let rafId = 0;
    const updateScrolled = () => {
      rafId = 0;
      const next = window.scrollY > 100;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    const handler = () => {
      if (!rafId) rafId = requestAnimationFrame(updateScrolled);
    };
    window.addEventListener('scroll', handler, { passive: true });
    updateScrolled();
    return () => {
      window.removeEventListener('scroll', handler);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    if (dropdownMediaReady) return;
    let timerId = 0;
    const schedule = () => {
      timerId = window.setTimeout(() => setDropdownMediaReady(true), 1800);
    };
    if (document.readyState === 'complete') {
      schedule();
    } else {
      window.addEventListener('load', schedule, { once: true });
    }
    return () => {
      window.removeEventListener('load', schedule);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [dropdownMediaReady]);

  useEffect(() => {
    // Reset UI state on navigation — intentional synchronous setState
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
    setActiveDropdown(null);
  }, [location.pathname]);

  const handleDropdownEnter = useCallback((href: string) => {
    if (dropdownTimeoutRef.current) clearTimeout(dropdownTimeoutRef.current);
    setActiveDropdown(href);
  }, []);

  const handleDropdownLeave = useCallback(() => {
    dropdownTimeoutRef.current = setTimeout(() => setActiveDropdown(null), 200);
  }, []);

  const renderDropdownLink = (link: NavChild) => (
    <NavLink
      key={link.href}
      href={link.href}
      isExternal={link.isExternal}
      onClick={() => setActiveDropdown(null)}
      className="block py-2 text-[13.6px] font-body text-black hover:opacity-60 transition-opacity"
    >
      {link.label}
      {link.badge && (
        <span
          className="inline-block ml-2 px-[7px] py-0.5 rounded-full bg-accent text-white uppercase align-[1px]"
          style={{ fontSize: '10px', fontWeight: 700, lineHeight: 1.4, letterSpacing: '0.06em' }}
        >
          {link.badge}
        </span>
      )}
    </NavLink>
  );

  const renderDesktopNavItem = (item: NavItemConfig, fontSize: string, alignRight = false) => {
    const hasDropdown = !!item.columns?.length;
    const isOpen = activeDropdown === item.href;

    return (
      <div
        key={item.href}
        className="relative"
        onMouseEnter={hasDropdown ? () => handleDropdownEnter(item.href) : undefined}
        onMouseLeave={hasDropdown ? handleDropdownLeave : undefined}
      >
        <NavLink
          href={item.href}
          isExternal={item.isExternal}
          className="px-3 py-1.5 font-body uppercase tracking-[0.04em] transition-colors duration-200 inline-flex items-center whitespace-nowrap border-b border-accent/0 text-[#F5F4F2] hover:border-accent"
          style={{ fontSize }}
        >
          {item.label}
        </NavLink>

        {hasDropdown && (
          <div
            aria-hidden={!isOpen || undefined}
            inert={!isOpen || undefined}
            className={`absolute ${alignRight ? 'right-0' : 'left-0'} top-full z-50 transition-all duration-200 ease-in-out`}
            style={{
              opacity: isOpen ? 1 : 0,
              pointerEvents: isOpen ? 'auto' : 'none',
              transform: isOpen ? 'translateY(0)' : 'translateY(-8px)',
            }}
          >
            <div className="pt-4">
              <div
                className="bg-white p-10 flex gap-8 w-fit"
                style={{
                  borderRadius: '24px',
                  boxShadow: '0 10px 20px rgba(0, 0, 0, 0.05)',
                }}
              >
                {item.columns!.map((col, ci) =>
                  col.image ? (
                    <div key={ci} className="flex-shrink-0 w-48 h-full">
                      <NavLink
                        href={col.imageLink ?? item.href}
                        ariaLabel={`Explore ${item.label}`}
                        onClick={() => setActiveDropdown(null)}
                      >
                        {dropdownMediaReady || isOpen ? (
                          <img
                            {...responsiveImageProps(col.image, 'collage')}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="w-48 h-full min-h-[200px] object-cover rounded-2xl hover:opacity-90 transition-opacity"
                          />
                        ) : (
                          <div className="w-48 h-full min-h-[200px] rounded-2xl bg-neutral-100" aria-hidden="true" />
                        )}
                      </NavLink>
                    </div>
                  ) : (
                    <div key={ci} className="flex-1 min-w-[160px]">
                      {col.heading && (
                        <p className="text-[13.6px] font-body uppercase tracking-[0.04em] text-black/50 mb-3 font-semibold">
                          {col.heading}
                        </p>
                      )}
                      <div className="flex flex-col gap-0.5">
                        {col.links?.map(renderDropdownLink)}
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <header
        onPointerEnter={dropdownMediaReady ? undefined : () => setDropdownMediaReady(true)}
        onFocusCapture={dropdownMediaReady ? undefined : () => setDropdownMediaReady(true)}
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ease-in-out 2xl:flex 2xl:justify-center ${
          scrolled ? '' : '2xl:pt-[60px] 2xl:px-6'
        }`}
      >
        <div
          className={`relative w-full transition-transform duration-300 ease-in-out origin-top 2xl:max-w-[1280px] ${
            scrolled
              ? 'xl:rounded-b-[20px] 2xl:scale-90'
              : '2xl:rounded-[20px] 2xl:scale-100'
          }`}
          style={{
            backgroundColor: 'rgba(0, 29, 97, 0.75)',
            backdropFilter: 'blur(22px)',
            WebkitBackdropFilter: 'blur(22px)',
          }}
        >
          {/* Noise texture overlay */}
          <div
            className="absolute inset-0 pointer-events-none overflow-hidden"
            style={{ opacity: 0.1, borderRadius: 'inherit' }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundImage: 'url(/branding/menu-icon.png)',
                backgroundRepeat: 'repeat',
                backgroundPosition: 'left top',
                backgroundSize: '155px auto',
              }}
            />
          </div>

          {/* ===== Desktop XL (≥1440px) — floating bar ===== */}
          <div
            className="hidden 2xl:block relative transition-all duration-300"
            style={{ padding: scrolled ? '18px 32px 18px' : '30px 32px 23px' }}
          >
            {/* CTA button (Member Login) — inside bar, top-right (matches Framer) */}
            {ctaButton && (
              <NavLink
                href={ctaButton.href}
                isExternal={ctaButton.isExternal}
                className="absolute top-5 right-8 z-10 inline-flex items-center gap-2 px-5 py-2.5 text-white text-xs font-body uppercase tracking-wider hover:opacity-90 transition-opacity duration-300"
                style={{
                  backgroundColor: 'rgb(0, 22, 74)',
                  borderRadius: '100px',
                  opacity: scrolled ? 0 : 1,
                  pointerEvents: scrolled ? 'none' : 'auto',
                }}
              >
                <UserIcon className="text-[#6BBBAE]" />
                {ctaButton.label}
              </NavLink>
            )}

            {/* Nav row: left links | logo (center) | right links */}
            <div className="flex items-end justify-center">
              <nav className="flex-1 flex items-center justify-end gap-0.5 pb-0.5">
                {leftItems.map((item) => renderDesktopNavItem(item, '13.6px'))}
              </nav>

              {/* Logo — centered. On scroll the container clips to 33px while the
                  image stays full height, so only the top half of the eagle crest shows. */}
              <Link
                to="/home"
                className="flex-shrink-0 mx-5 overflow-hidden transition-all duration-300"
                style={{ height: scrolled ? '33px' : '87px' }}
              >
                <img
                  {...responsiveImageProps(logoUrl, 'logo')}
                  alt="The American Club Singapore"
                  decoding="async"
                  style={{ width: '180px', height: '87px' }}
                />
              </Link>

              <nav className="flex-1 flex items-center justify-start gap-0.5 pb-0.5">
                {rightItems.map((item) => renderDesktopNavItem(item, '13.6px', true))}
              </nav>
            </div>
          </div>

          {/* ===== Desktop L (1200px–1439px) — full-width, touching top, full logo ===== */}
          <div
            className="hidden xl:block 2xl:hidden relative transition-all duration-300"
            style={{ padding: scrolled ? '14px 16px 16px' : '28px 16px 22px' }}
          >
            {/* CTA button — absolute top-right, fades out on scroll */}
            {ctaButton && (
              <NavLink
                href={ctaButton.href}
                isExternal={ctaButton.isExternal}
                className="absolute top-5 right-8 z-10 inline-flex items-center gap-2 px-5 py-2.5 text-white text-xs font-body uppercase tracking-wider hover:opacity-90 transition-opacity duration-300"
                style={{
                  backgroundColor: 'rgb(0, 22, 74)',
                  borderRadius: '100px',
                  opacity: scrolled ? 0 : 1,
                  pointerEvents: scrolled ? 'none' : 'auto',
                }}
              >
                <UserIcon className="text-[#6BBBAE]" />
                {ctaButton.label}
              </NavLink>
            )}

            {/* Single row: left links | logo (center) | right links.
                Items pack from the outer edges (justify-start / justify-end) so
                any extra space lands next to the logo instead of stretching the
                gap between items. On scroll the logo container clips down to
                reveal only the top half of the eagle crest. */}
            <div className="flex items-end justify-center">
              <nav className="flex-1 flex items-center justify-start gap-3 pb-0.5">
                {leftItems.map((item) => renderDesktopNavItem(item, '13.6px'))}
              </nav>

              <Link
                to="/home"
                className="flex-shrink-0 mx-5 overflow-hidden transition-all duration-300"
                style={{ height: scrolled ? '33px' : '87px' }}
              >
                <img
                  {...responsiveImageProps(logoUrl, 'logo')}
                  alt="The American Club Singapore"
                  decoding="async"
                  style={{ width: '180px', height: '87px' }}
                />
              </Link>

              <nav className="flex-1 flex items-center justify-end gap-3 pb-0.5">
                {rightItems.map((item) => renderDesktopNavItem(item, '13.6px', true))}
              </nav>
            </div>
          </div>

          {/* ===== Tablet + Mobile (< 1200px) — hamburger ===== */}
          <div className="xl:hidden flex items-center justify-between px-6 h-[64px]">
            <Link to="/home" className="flex-shrink-0">
              <img
                {...responsiveImageProps(logoUrl, 'logo')}
                alt="The American Club Singapore"
                decoding="async"
                className="h-9 w-auto"
              />
            </Link>
            <button
              type="button"
              className="p-2 text-white"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
            >
              <HamburgerIcon />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile/Tablet full-screen overlay (< 1200px) */}
      <div
        aria-hidden={!mobileOpen || undefined}
        inert={!mobileOpen || undefined}
        className={`fixed inset-0 z-[60] xl:hidden transition-opacity duration-300 ${
          mobileOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{
          backgroundColor: 'rgba(0,29,97,0.95)',
          backdropFilter: 'blur(15px)',
          WebkitBackdropFilter: 'blur(15px)',
        }}
      >
        <div className="flex flex-col h-full">
          {/* Top bar: centered logo, mint-green close button */}
          <div className="relative flex items-center justify-center px-5 pt-6 pb-4">
            <Link to="/home" onClick={() => setMobileOpen(false)} className="flex-shrink-0">
              <img
                {...responsiveImageProps(logoUrl, 'logo')}
                alt="The American Club Singapore"
                loading="lazy"
                decoding="async"
                className="h-20 w-auto"
              />
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-5 top-6 p-2 text-secondary hover:opacity-80 transition-opacity"
              aria-label="Close menu"
            >
              <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Nav links — top-level only, serif italic with red up-right arrows.
              Submenus are intentionally collapsed: tapping the parent link
              navigates to its destination instead of expanding a tree. */}
          <nav className="flex-1 overflow-y-auto px-8 pt-2">
            {navItems.map((item) => (
              <div key={item.href}>
                <NavLink
                  href={item.href}
                  isExternal={item.isExternal}
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center gap-3 py-3 text-white font-heading italic text-[34px] leading-tight tracking-[-0.02em]"
                >
                  <span>{item.label}</span>
                  <UpRightArrow className="text-accent" />
                </NavLink>
              </div>
            ))}
          </nav>

          {/* "Already a Member?" + pill LOGIN button at bottom */}
          {ctaButton && (
            <div className="px-8 pb-10 pt-6 border-t border-white/15">
              <p className="text-white/80 font-body text-sm mb-4">Already a Member?</p>
              <NavLink
                href={ctaButton.href}
                isExternal={ctaButton.isExternal}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-white text-xs font-body uppercase tracking-wider hover:opacity-90 transition-opacity"
                style={{ backgroundColor: 'rgb(0, 22, 74)' }}
              >
                <UserIcon className="text-secondary" />
                {ctaButton.label}
              </NavLink>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function UpRightArrow({ className }: { className?: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 14 14"
      fill="none"
      className={`shrink-0 ${className ?? ''}`}
      aria-hidden="true"
    >
      <path
        d="M2 12L12 2M12 2H4M12 2V10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HamburgerIcon() {
  return (
    <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function UserIcon({ className }: { className?: string }) {
  return (
    <svg className={`h-4 w-4 ${className ?? ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  );
}
