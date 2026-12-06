import path from 'node:path';
import sharp from 'sharp';

/** Widths of the resized copies: post banners fill the 920px reading column (at 1x and 2x), cards are about 360px wide. */
export const SIZES = { banner: 1840, 'banner-small': 960, card: 720 } as const;
export type Size = keyof typeof SIZES;

const PUBLIC = path.resolve('public');

/** Local PNG and JPEG files get a resized WebP copy; anything else is used as it is. */
export function resizable(src: string | undefined): src is string {
  return !!src && src.startsWith('/') && /\.(png|jpe?g)$/i.test(src);
}

export function resizedName(src: string) {
  return src.replace(/^\//, '').replace(/\.\w+$/, '').replace(/[^\w-]+/g, '-');
}

export function resizedUrl(src: string, size: Size) {
  return resizable(src) ? `/img/${size}/${resizedName(src)}.webp` : src;
}

const pipeline = (src: string, size: Size) =>
  sharp(path.join(PUBLIC, src)).rotate().resize({ width: SIZES[size], withoutEnlargement: true });

const renders = new Map<string, Promise<Buffer>>();

/** Lossy suits photos and illustrations, lossless suits flat plots and diagrams: keep whichever is smaller. */
export function renderResized(src: string, size: Size): Promise<Buffer> {
  const k = `${size}:${src}`;
  if (!renders.has(k)) renders.set(k, encode(src, size));
  return renders.get(k)!;
}

async function encode(src: string, size: Size) {
  const tries = [pipeline(src, size).webp({ quality: 76, effort: 4 }).toBuffer()];
  if (/\.png$/i.test(src)) tries.push(pipeline(src, size).webp({ lossless: true, effort: 2 }).toBuffer());
  // Pixel-sharp graphics can compress better at full size than scaled down.
  if (size === 'banner-small') tries.push(renderResized(src, 'banner'));
  const results = await Promise.all(tries);
  return results.reduce((a, b) => (b.length < a.length ? b : a));
}

const dims = new Map<string, Promise<{ width: number; height: number }>>();

/** Width and height of the resized copy, so the page can reserve its space before it loads. */
export function resizedSize(src: string, size: Size) {
  const k = `${size}:${src}`;
  if (!dims.has(k)) {
    dims.set(k, sharp(path.join(PUBLIC, src)).metadata().then(({ width = 0, height = 0, orientation }) => {
      if (orientation && orientation >= 5) [width, height] = [height, width];
      const w = Math.min(width, SIZES[size]);
      return { width: w, height: Math.round((height * w) / width) };
    }));
  }
  return dims.get(k)!;
}
