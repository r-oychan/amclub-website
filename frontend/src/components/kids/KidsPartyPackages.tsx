import { useScrollFadeIn } from '../../hooks/useScrollFadeIn';
import { createSlugger, slugifyAnchor } from '../../lib/anchor';
import { responsiveImageProps } from '../../lib/image';
import { ArrowLink } from '../shared/ArrowLink';

export interface PartyPackageItem {
  name: string;
  image: string | { url?: string; alternativeText?: string | null } | null;
  imageAlt?: string;
  cta?: { label: string; href: string; isExternal?: boolean };
}

const resolveSrc = (img: PartyPackageItem['image']): string | undefined =>
  typeof img === 'string' ? img || undefined : img?.url || undefined;

const resolveAlt = (item: PartyPackageItem): string =>
  item.imageAlt ??
  (typeof item.image === 'object' && item.image !== null
    ? (item.image.alternativeText ?? undefined)
    : undefined) ??
  item.name;

export function KidsPartyPackages({
  heading = 'Parties Made Easy',
  subheading = "Fun-filled kids' party packages designed for memorable celebrations.",
  items,
}: {
  heading?: string;
  subheading?: string;
  items: PartyPackageItem[];
}) {
  const { ref, isVisible } = useScrollFadeIn({ threshold: 0.05, replay: false });
  const fade = (delay: string) =>
    `transition-all duration-700 ease-out ${delay} ${
      isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
    }`;

  const sectionId = slugifyAnchor(heading, 'party-packages');
  const pkgSlug = createSlugger();

  return (
    <section
      id={sectionId}
      data-spy-anchor={sectionId ? 'true' : undefined}
      ref={ref}
      className="bg-bg pt-16 pb-20 md:pt-24 md:pb-28"
    >
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className={`text-center max-w-3xl mx-auto mb-10 md:mb-14 ${fade('delay-0')}`}>
          <h2
            data-anchor-heading={sectionId ? '' : undefined}
            className="font-heading italic font-light text-[2rem] md:text-[2.4rem] leading-[1.1] tracking-[-0.03em] text-primary"
          >
            {heading}
          </h2>
          {subheading && (
            <p className="mt-3 font-body text-[15px] md:text-[17.6px] font-light leading-[1.4] text-text-dark/80">
              {subheading}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {items.map((item, i) => (
            <div key={item.name} className={fade(`delay-[${100 + i * 120}ms]`)}>
              <PackageCard item={item} anchorId={pkgSlug(item.name)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PackageCard({ item, anchorId }: { item: PartyPackageItem; anchorId?: string }) {
  const src = resolveSrc(item.image);
  return (
    <article id={anchorId} className="group bg-white flex flex-col h-full">
      <div className="relative w-full aspect-[3/2] overflow-hidden bg-bg">
        {src && (
          <img
            {...responsiveImageProps(src, 'card')}
            alt={resolveAlt(item)}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
            decoding="async"
          />
        )}
      </div>
      <div className="flex flex-col gap-5 px-8 py-8 md:px-10 md:py-10 flex-1">
        <div>
          <h3
            data-anchor-heading={anchorId ? '' : undefined}
            className="font-heading italic font-light text-[1.66rem] leading-[1.1] text-primary"
          >
            {item.name}
          </h3>
          <div className="mt-3 h-px w-[90px] bg-secondary" />
        </div>
        {item.cta && (
          <div className="mt-auto">
            <ArrowLink
              label={item.cta.label}
              href={item.cta.href}
              isExternal={item.cta.isExternal}
            />
          </div>
        )}
      </div>
    </article>
  );
}
