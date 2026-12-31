import type { ImagePreset, ResponsiveImageAttrs } from '../../frontend/src/lib/image';

const PRESET_SPECS: Record<
  ImagePreset,
  { width: number; height: number; defaultW: number; widths: number[]; sizes: string }
> = {
  hero: {
    width: 1920,
    height: 1080,
    defaultW: 1920,
    widths: [640, 1080, 1200, 1920],
    sizes: '100vw',
  },
  logo: {
    width: 180,
    height: 87,
    defaultW: 256,
    widths: [128, 256, 384],
    sizes: '180px',
  },
  card: {
    width: 688,
    height: 434,
    defaultW: 640,
    widths: [384, 640, 828],
    sizes: '(max-width: 768px) 92vw, (max-width: 1280px) 45vw, 384px',
  },
  panel: {
    width: 1080,
    height: 675,
    defaultW: 1080,
    widths: [640, 828, 1080],
    sizes: '(max-width: 768px) 95vw, 55vw',
  },
  collage: {
    width: 640,
    height: 428,
    defaultW: 640,
    widths: [256, 384, 640],
    sizes: '(max-width: 768px) 48vw, 340px',
  },
  portrait: {
    width: 320,
    height: 520,
    defaultW: 384,
    widths: [256, 384, 640],
    sizes: '(max-width: 768px) 280px, 320px',
  },
};

const OPTIMIZABLE_UPLOAD_RE =
  /^https:\/\/(?:(?:[a-z0-9-]+\.)*amclub\.org\.sg|[a-z0-9-]+\.[a-z0-9.-]+\.azurecontainerapps\.io|[a-z0-9-]+\.blob\.core\.windows\.net(?:\/[a-z0-9-]+)?)\/uploads\/.+\.(?:jpe?g|png|webp)$/i;

function nextImageUrl(rawUrl: string, w: number, q = 75): string {
  return `/_next/image?url=${encodeURIComponent(rawUrl)}&w=${w}&q=${q}`;
}

export function responsiveImageProps(
  src: string | undefined,
  preset: ImagePreset,
): ResponsiveImageAttrs {
  const url =
    typeof src === 'string'
      ? src
      : (src as { url?: string } | null | undefined)?.url;
  const spec = PRESET_SPECS[preset];
  if (!url || !OPTIMIZABLE_UPLOAD_RE.test(url)) {
    return { src: url, width: spec.width, height: spec.height };
  }
  return {
    src: nextImageUrl(url, spec.defaultW),
    srcSet: spec.widths.map((w) => `${nextImageUrl(url, w)} ${w}w`).join(', '),
    sizes: spec.sizes,
    width: spec.width,
    height: spec.height,
  };
}
