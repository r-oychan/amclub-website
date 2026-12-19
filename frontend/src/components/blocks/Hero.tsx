import type { HeroContent } from '../../lib/types';
import { responsiveImageProps } from '../../lib/image';
import { Button } from '../shared/Button';
import { HeroCarousel } from './HeroCarousel';

export function Hero({ heading, subheading, cta, backgroundImage, slides, variant = 'full', autoPlayInterval, titlePosition = 'bottom-left', subtitlePosition = 'bottom-right', mobileFitMedia }: HeroContent) {
  if (slides && slides.length > 1) {
    return <HeroCarousel slides={slides} autoPlayInterval={autoPlayInterval} titlePosition={titlePosition} subtitlePosition={subtitlePosition} mobileFitMedia={mobileFitMedia} />;
  }

  const isCompact = variant === 'compact';
  const heightClass = isCompact ? 'h-[380px]' : 'min-h-screen';

  const bg = slides && slides.length === 1 ? slides[0].backgroundImage : backgroundImage;

  const headingClass = isCompact
    ? 'font-heading italic text-white'
    : 'font-heading text-4xl sm:text-5xl md:text-6xl font-bold mb-6 italic';
  const headingStyle = isCompact
    ? {
        fontSize: 'clamp(2rem, 1.6vw + 1.2rem, 2.4rem)',
        fontWeight: 300,
        fontStyle: 'italic' as const,
        letterSpacing: '-0.03em',
        lineHeight: 1.1,
      }
    : undefined;
  const subClass = isCompact
    ? 'font-body text-[15px] md:text-[17.6px] font-light leading-[1.4] text-white/85 mt-3 max-w-2xl mx-auto'
    : 'text-lg sm:text-xl text-text-light mb-8 max-w-2xl mx-auto';

  const sectionLayout = isCompact
    ? 'items-end justify-center pt-[96px] pb-[60px]'
    : 'items-center justify-center';

  return (
    <section
      className={`relative overflow-hidden ${heightClass} flex ${sectionLayout} text-center text-white`}
    >
      {bg && (
        <img
          {...responsiveImageProps(bg, 'hero')}
          alt=""
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
        />
      )}
      <div className={`absolute inset-0 ${bg ? 'bg-primary/60' : 'bg-primary'}`} />
      <div className={`relative z-10 max-w-3xl mx-auto px-4 ${isCompact ? '' : 'py-24'}`}>
        {isCompact ? (
          <h2 className={headingClass} style={headingStyle}>{heading}</h2>
        ) : (
          <h1 className={headingClass}>{heading}</h1>
        )}
        {subheading && <p className={subClass}>{subheading}</p>}
        {cta && (
          <Button
            label={cta.label}
            href={cta.href}
            variant="white"
            className="uppercase tracking-[0.04em] text-[13.6px]"
            iconRight={
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="shrink-0" aria-hidden="true">
                <path d="M1 13L13 1M13 1H3M13 1V11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
          />
        )}
      </div>
    </section>
  );
}
