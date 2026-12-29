import { useEffect, useRef, useState } from 'react';
import { createSlugger, slugifyAnchor } from '../../lib/anchor';

/* ─── Icons (inlined from Framer SVG sources) ─────────────────── */

function ShieldPersonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 79.848 89.945" className={className} aria-hidden="true">
      <path
        fill="#6BBBAE"
        d="M12.353 72.084c6.323 6.84 15.3 11.622 25.819 14.875l1.754.542 1.754-.542c10.518-3.253 19.5-8.035 25.819-14.875 6.276-6.788 9.959-15.651 9.959-27.124V12.244L39.926 2.428 2.394 12.244V44.96c0 11.473 3.683 20.336 9.959 27.124ZM37.471 89.24c-10.9-3.369-20.232-8.361-26.867-15.538C3.926 66.473 0 57.078 0 44.96V11.324a1.2 1.2 0 0 1 .991-1.179L39.626.04a1.22 1.22 0 0 1 .618 0l38.71 10.133c.526.137.894.612.894 1.155V44.96c0 12.118-3.922 21.514-10.6 28.742-6.635 7.177-15.97 12.171-26.867 15.538l-2.1.651a1.175 1.175 0 0 1-.709 0l-2.1-.649ZM15.452 63.144c.02-7.497 6.093-13.57 13.59-13.59H50.81c7.497.02 13.57 6.093 13.59 13.59v1.567c.095-.127.188-.256.281-.386 4.417-6.178 5.653-12.978 5.653-19.318V17.791L39.926 9.839 9.518 17.791v27.216c0 6.34 1.236 13.14 5.653 19.318.093.13.186.259.281.386Zm.387 5.767a1.214 1.214 0 0 1-.133-.144 32.8 32.8 0 0 1-2.48-3.059c-4.768-6.668-6.1-13.942-6.1-20.7V16.873a1.2 1.2 0 0 1 .991-1.179L39.626 7.45a1.2 1.2 0 0 1 .618.006l31.582 8.26c.529.135.9.611.9 1.157v28.134c0 6.76-1.334 14.034-6.1 20.7a32.89 32.89 0 0 1-2.48 3.066c-.041.052-.085.1-.133.144-4.927 5.324-12.439 10.071-23.736 13.564a1.18 1.18 0 0 1-.715 0c-11.29-3.493-18.8-8.238-23.723-13.565Zm24.087-43.013a7.932 7.932 0 1 0 .001 15.864 7.932 7.932 0 0 0-.001-15.864Zm0-2.394a10.325 10.325 0 1 1 .001 20.65 10.325 10.325 0 0 1-.001-20.65Zm11.801 43.238a1.198 1.198 0 0 1 1.821 1.109v6.345a38.658 38.658 0 0 0 8.457-6.632v-4.42c-.017-6.176-5.018-11.18-11.195-11.2H29.046c-6.178.019-11.182 5.022-11.2 11.2v4.42a38.747 38.747 0 0 0 8.458 6.632v-6.345a1.198 1.198 0 0 1 1.821-1.109c.384.233.605.662.573 1.109v7.678a68.254 68.254 0 0 0 11.228 4.56 68.254 68.254 0 0 0 11.228-4.56v-7.678a1.198 1.198 0 0 1 .573-1.109Z"
      />
    </svg>
  );
}

function HandsHeartsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 104.881 116.285" className={className} aria-hidden="true">
      <g fill="#6BBBAE">
        <path d="M22.004 67.784h60.628a1.5 1.5 0 0 0 1.5-1.5v-7.028a12.476 12.476 0 0 0-7.1-11.239 9.086 9.086 0 1 0-10.754 0 12.528 12.528 0 0 0-6.175 6.55 9.44 9.44 0 0 0-2.894-2.4 7.283 7.283 0 1 0-9.789 0 9.452 9.452 0 0 0-2.866 2.364 12.528 12.528 0 0 0-6.2-6.621 9.086 9.086 0 1 0-10.754 0 12.476 12.476 0 0 0-7.1 11.239v7.135a1.5 1.5 0 0 0 1.504 1.5ZM65.572 40.71a6.085 6.085 0 0 1 6.034-6.091 6.085 6.085 0 0 1 .196 12.17c-.048 0-.095-.008-.144-.008-.049 0-.1.007-.145.008a6.09 6.09 0 0 1-5.941-6.079Zm-3.389 18.546a9.481 9.481 0 0 1 9.33-9.467c.049 0 .1.007.145.007.045 0 .1-.007.144-.007a9.48 9.48 0 0 1 9.33 9.467v5.528H62.183ZM52.318 42.51a4.277 4.277 0 0 1 .106 8.553h-.212a4.276 4.276 0 0 1 .106-8.553Zm-.488 11.553h.276c.071 0 .14.01.212.01.072 0 .141-.008.212-.01h.275a6.384 6.384 0 0 1 6.378 6.374v4.344h-13.73v-4.344a6.383 6.383 0 0 1 6.377-6.374Zm-24.938-13.46a6.086 6.086 0 1 1 6.231 6.078c-.049 0-.1-.007-.145-.007-.045 0-.1.007-.144.007a6.09 6.09 0 0 1-5.942-6.078Zm-3.388 18.546a9.482 9.482 0 0 1 9.33-9.468c.048 0 .095.008.144.008.049 0 .1-.007.145-.008a9.482 9.482 0 0 1 9.33 9.468v5.635H23.504Z" />
        <path d="m43.735 30.614.031.025c4.319 3.35 6.738 5.027 9.147 5.027s4.826-1.691 9.134-5.075l.021-.017c11.334-8.916 10.64-17.662 9.815-21.01a12.239 12.239 0 0 0-9.3-9.394c-3.655-.679-7.194.7-9.944 3.791C49.507.746 45.671-.594 41.887.268a11.8 11.8 0 0 0-8.559 9.163c-.747 3.362-1.221 12.149 10.407 21.183ZM36.253 10.08a8.8 8.8 0 0 1 6.3-6.887c3.124-.711 6.391.763 8.966 4.041.292.376.748.589 1.224.572a1.5 1.5 0 0 0 1.187-.642c2.2-3.167 5.08-4.6 8.106-4.045 3.241.6 6.029 3.478 6.937 7.163 1.45 5.884-1.747 12.424-8.77 17.944l-.02.016c-3.817 3-5.722 4.441-7.265 4.444h-.005c-1.536 0-3.451-1.428-7.278-4.4l-.031-.025c-10.305-7.986-9.972-15.375-9.351-18.181Z" />
        <path d="M49.477 22.302a1.5 1.5 0 0 0 2.121 0l7.723-7.723a1.5 1.5 0 1 0-2.121-2.121l-6.659 6.662-2.856-2.856a1.5 1.5 0 1 0-2.124 2.121ZM38.962 85.064l-5.141-2.274-14.1-12.82c-.035-.032-.074-.059-.109-.09a7.639 7.639 0 0 0-.42-.342l-.037-.025a6.488 6.488 0 0 0-4.414-1.218L13.1 52.64a6.567 6.567 0 0 0-13.1.686v25.831a16.107 16.107 0 0 0 5.32 11.95l11.746 10.578a7.702 7.702 0 0 1 2.548 5.72v7.38a1.5 1.5 0 0 0 1.5 1.5H46.46a1.5 1.5 0 0 0 1.5-1.5V98.861a15.074 15.074 0 0 0-8.998-13.797Zm6 28.218H22.614v-5.877a10.701 10.701 0 0 0-3.542-7.951L7.329 88.879a13.105 13.105 0 0 1-4.328-9.722V53.326a3.566 3.566 0 0 1 7.115-.374l1.71 16.341a6.53 6.53 0 0 0-1.069 10.178l13.035 12.765a1.5 1.5 0 1 0 2.1-2.142L12.856 77.327a3.53 3.53 0 0 1 1.641-5.955c.093-.023.187-.035.281-.05a3.43 3.43 0 0 1 .596-.045c.108.002.181.009.271.017.139.012.278.033.415.061.131.026.261.059.388.1.082.027.162.064.242.1a3.638 3.638 0 0 1 .526.271c.174.108.338.23.491.365l14.28 12.988c.008.007.018.008.025.015.112.099.237.181.373.244l5.368 2.373a12.074 12.074 0 0 1 7.207 11.052Zm57.998-64.597a6.571 6.571 0 0 0-11.178 3.959l-1.641 15.651a6.5 6.5 0 0 0-4.986 1.676L71.061 82.79l-5.139 2.273a15.075 15.075 0 0 0-9 13.8v15.922a1.5 1.5 0 0 0 1.5 1.5h25.346a1.5 1.5 0 0 0 1.5-1.5v-7.38a7.703 7.703 0 0 1 2.55-5.722l11.743-10.576a16.107 16.107 0 0 0 5.32-11.95V53.326a6.524 6.524 0 0 0-1.921-4.641Zm-1.079 30.472a13.105 13.105 0 0 1-4.328 9.722L85.812 99.452a10.704 10.704 0 0 0-3.544 7.953v5.88H59.922V98.861a12.074 12.074 0 0 1 7.21-11.053l5.365-2.372c.135-.063.261-.145.372-.244.008-.006.018-.008.026-.015l3.8-3.456 10.48-9.531.024-.018c.146-.128.301-.244.465-.347.064-.04.13-.077.2-.113.109-.059.22-.112.334-.16.079-.033.156-.068.237-.095.148-.049.3-.089.453-.118a3.72 3.72 0 0 1 .334-.044 3.265 3.265 0 0 1 .59-.009c.097.01.208.021.311.038.088.014.177.025.264.046a3.53 3.53 0 0 1 1.644 5.958l-13.04 12.766a1.5 1.5 0 1 0 2.1 2.142l13.034-12.764a6.534 6.534 0 0 0 .1-9.24 6.615 6.615 0 0 0-1.164-.939l1.71-16.341a3.566 3.566 0 0 1 7.115.374Z" />
      </g>
    </svg>
  );
}

function HardHatGogglesIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 93 93.001" className={className} aria-hidden="true">
      <g fill="#6BBBAE">
        <path d="M4.227 86.559h4.362c-.319 3.386 2.241 6.463 5.703 6.442h14.426a18.55 18.55 0 0 0 15.465-8.277l1.703-2.554a.738.738 0 0 1 1.229 0l1.702 2.554A18.553 18.553 0 0 0 64.282 93h14.426c3.456.021 6.028-3.055 5.703-6.441h4.362A4.233 4.233 0 0 0 93 82.332v-9.394a4.233 4.233 0 0 0-4.227-4.228h-4.362v-3.623c9.33.753 11.474-12.226 2.416-14.351v-6.517c.017-18.808-12.989-35.123-31.328-39.298-.126-2.707-2.544-4.977-5.263-4.92h-7.462c-2.721-.021-5.12 2.207-5.303 4.929C18.067 9.564 6.173 26.242 6.173 44.219v6.521c-9.05 2.148-6.923 15.111 2.416 14.347v3.623H4.227A4.233 4.233 0 0 0 0 72.938v9.394a4.231 4.231 0 0 0 4.227 4.227Zm77.366.738a2.889 2.889 0 0 1-2.885 2.885H64.282a15.742 15.742 0 0 1-13.121-7.021c-1.137-1.615-2.285-4.277-4.661-4.139-2.783 0-4.78 4.28-4.661 4.139a15.742 15.742 0 0 1-13.121 7.021H14.292a2.889 2.889 0 0 1-2.885-2.885v-22.21h70.186c-.003 17.05-.001 22.068 0 22.21Zm7.18-15.768a1.41 1.41 0 0 1 1.409 1.409v9.394a1.411 1.411 0 0 1-1.409 1.409h-4.362V71.529ZM55.452 7.789a37.185 37.185 0 0 1 13.69 6.55v16.259c.008 1.841 2.81 1.845 2.818 0V16.714a37.191 37.191 0 0 1 12.049 27.504v6.375H53.802Zm-14.52-4.154a2.496 2.496 0 0 1 1.832-.816h7.472a2.495 2.495 0 0 1 2.483 2.589v.005l-1.737 45.181h-8.964L40.3 6.006a2.87 2.87 0 0 1 .632-2.371ZM8.991 44.219A37.19 37.19 0 0 1 21.04 16.714v13.884c.008 1.84 2.81 1.844 2.818 0V14.333a37.519 37.519 0 0 1 13.69-6.544l1.65 42.805H8.991Zm-1.409 18.05c-5.822-.149-5.846-8.682 0-8.857 70.443-.003 77.983.004 77.836 0 5.819.149 5.848 8.682 0 8.857-1.804.054-44.85 0-77.836 0ZM2.818 72.938a1.411 1.411 0 0 1 1.409-1.409h4.362v12.212H4.227a1.412 1.412 0 0 1-1.409-1.409Z" />
        <path d="M63.941 81.176c.681.377 1.538.13 1.914-.551l5.073-9.174a1.409 1.409 0 0 0-2.466-1.364l-5.072 9.174a1.409 1.409 0 0 0 .551 1.915Zm4.283 4.443a1.411 1.411 0 0 0 1.915-.553l7.476-13.541a1.41 1.41 0 0 0-2.467-1.362l-7.476 13.541a1.411 1.411 0 0 0 .552 1.915Z" />
      </g>
    </svg>
  );
}

/* ─── Section ─────────────────────────────────────────────────── */

// Decorative icons stay inline (per design); CMS supplies only the labels, in order.
const FEATURE_ICONS = [ShieldPersonIcon, HandsHeartsIcon, HardHatGogglesIcon];
const FEATURE_LABELS = [
  'Trained & Certified Team Members',
  'Dedicated Attention & Supervision',
  'Safe & Secure Environment',
];

const HEADING = "Your Child's Safety Is Our Priority";
const BODY =
  'All instructors and supervisors are certified professionals, and low child-to-staff ratios ensure personalized attention and close supervision. Comprehensive safety procedures and on-site, first-aid-trained staff further support a safe, secure environment.';
const BADGE_LABEL = 'Recognized Company';
const BADGE_LOGO = '/images/kids/safety/childsafeguarding-logo.png';
const BACKGROUND = '/images/kids/safety/climbing-wall.jpg';

export interface ChildSafetyProps {
  heading?: string;
  body?: string;
  badgeLabel?: string;
  badgeLogo?: string;
  backgroundImage?: string;
  /** Feature labels in order; decorative icons are matched by index. */
  features?: string[];
}

export function ChildSafetySection(props: ChildSafetyProps = {}) {
  const heading = props.heading || HEADING;
  const body = props.body || BODY;
  const badgeLabel = props.badgeLabel || BADGE_LABEL;
  const badgeLogo = props.badgeLogo || BADGE_LOGO;
  const background = props.backgroundImage || BACKGROUND;
  const labels = props.features !== undefined ? props.features : FEATURE_LABELS;
  const features = labels.map((label, i) => ({ Icon: FEATURE_ICONS[i % FEATURE_ICONS.length], label }));
  const sectionRef = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setVisible(true)),
      { threshold: 0.15 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const sectionId = slugifyAnchor(heading, 'child-safety');
  const featureSlug = createSlugger();

  return (
    <section
      id={sectionId}
      data-spy-anchor={sectionId ? 'true' : undefined}
      ref={sectionRef}
      className="relative bg-white"
    >
      {/* Layered wrapper: green band on top, climbing-wall image bleeding below.
          No overflow-hidden — the floating badge sits 40-48px above the green band
          and would be clipped if any ancestor hid overflow. The climbing-wall image
          is explicitly sized so it doesn't spill on its own. */}
      <div className="relative">
        {/* Climbing wall image — pinned to bottom of wrapper, partially behind the gradient fade */}
        <div className="absolute inset-x-0 bottom-0 h-[260px] sm:h-[400px] md:h-[560px] lg:h-[645px]">
          <img
            src={background}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover"
          />
        </div>

        {/* Green band */}
        <div
          className="relative pt-20 pb-8 md:pt-[100px] md:pb-10 px-6"
          style={{
            backgroundImage:
              'linear-gradient(rgb(57, 117, 108) 65%, rgba(57, 117, 108, 0.85) 100%)',
          }}
        >
          {/* Recognized-company badge — straddles the top edge */}
          <div className="absolute left-1/2 -top-10 md:-top-12 z-20 -translate-x-1/2">
            <div className="flex flex-col items-center gap-1 rounded-full bg-white px-7 pt-5 pb-3 md:px-9 md:pt-6 md:pb-4 shadow-md">
              <img
                src={badgeLogo}
                alt="childsafeguarding.com"
                className="h-7 md:h-9 w-auto"
              />
              <p className="text-[11px] md:text-[12.8px] font-bold tracking-wide text-[#001E62] uppercase">
                {badgeLabel}
              </p>
            </div>
          </div>

          {/* Copy */}
          <div
            className={`relative z-10 mx-auto max-w-[900px] text-center transition-all duration-700 ease-out ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
            }`}
          >
            <h2
              data-anchor-heading={sectionId ? '' : undefined}
              className="font-serif italic font-light text-white text-[28px] md:text-[38.4px]"
              style={{ lineHeight: 1.1, letterSpacing: '-0.03em' }}
            >
              {heading}
            </h2>
            <p className="mt-5 md:mt-6 text-[#F5F4F2] text-[15px] md:text-[17.6px] font-light leading-[1.4]">
              {body}
            </p>
          </div>

          {/* Feature columns */}
          {features.length > 0 && (
            <div
              className={`relative z-10 mx-auto mt-10 md:mt-14 grid max-w-[1200px] grid-cols-1 md:grid-cols-3 gap-y-8 md:gap-x-8 transition-all duration-700 delay-150 ease-out ${
                visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
              }`}
            >
              {features.map(({ Icon, label }) => {
                const featId = featureSlug(label);
                return (
                  <div key={label} id={featId} className="flex flex-col items-center text-center">
                    <Icon className="h-[60px] w-[60px] md:h-[70px] md:w-[70px]" />
                    <h3
                      data-anchor-heading={featId ? '' : undefined}
                      className="mt-3 md:mt-4 text-[15px] md:text-[17.6px] font-bold text-white"
                    >
                      {label}
                    </h3>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom spacer so the image extends below the green band */}
        <div className="h-[180px] sm:h-[280px] md:h-[380px] lg:h-[420px]" />
      </div>
    </section>
  );
}
