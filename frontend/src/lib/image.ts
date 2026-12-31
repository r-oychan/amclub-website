export type ImagePreset = 'hero' | 'logo' | 'card' | 'panel' | 'collage' | 'portrait';

export interface ResponsiveImageAttrs {
  src?: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
}

export const PRESET_DIMENSIONS: Record<ImagePreset, { width: number; height: number; sizes: string }> = {
  hero: { width: 1920, height: 1080, sizes: '100vw' },
  logo: { width: 180, height: 87, sizes: '180px' },
  card: { width: 688, height: 434, sizes: '(max-width: 768px) 92vw, (max-width: 1280px) 45vw, 384px' },
  panel: { width: 1080, height: 675, sizes: '(max-width: 768px) 95vw, 55vw' },
  collage: { width: 640, height: 428, sizes: '(max-width: 768px) 48vw, 340px' },
  portrait: { width: 320, height: 520, sizes: '(max-width: 768px) 280px, 320px' },
};

export function responsiveImageProps(
  src: string | undefined,
  preset: ImagePreset,
): ResponsiveImageAttrs {
  const url =
    typeof src === 'string'
      ? src
      : (src as { url?: string } | null | undefined)?.url;
  const { width, height } = PRESET_DIMENSIONS[preset];
  return { src: url, width, height };
}
