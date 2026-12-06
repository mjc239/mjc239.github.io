import type { APIRoute } from 'astro';
import { getPosts } from '../../../lib/posts';
import { renderResized, resizable, resizedName, type Size } from '../../../lib/images';

// Resized WebP copies of post banners and card images, written at build time.
export async function getStaticPaths() {
  const wanted = new Map<string, { size: Size; src: string }>();
  const add = (src: string | undefined, size: Size) => {
    if (resizable(src)) wanted.set(`${size}/${resizedName(src)}`, { size, src });
  };
  for (const post of await getPosts()) {
    add(post.banner, 'banner');
    add(post.banner, 'banner-small');
    add(post.image, 'card');
  }
  return [...wanted.values()].map(({ size, src }) => ({ params: { size, name: resizedName(src) }, props: { src } }));
}

export const GET: APIRoute = async ({ params, props }) => {
  const body = await renderResized(props.src as string, params.size as Size);
  return new Response(new Uint8Array(body), { headers: { 'Content-Type': 'image/webp' } });
};
