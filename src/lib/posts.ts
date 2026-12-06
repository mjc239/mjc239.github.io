import { getCollection, type CollectionEntry } from 'astro:content';
import { SERIES, type Series } from '../config';

export type Post = {
  entry: CollectionEntry<'posts'>;
  slug: string;
  url: string;
  title: string;
  date: Date;
  excerpt: string;
  image?: string;
  /** The banner shown above the post, from the front matter's header.image. */
  banner?: string;
  minutes: number;
  tags: string[];
  series?: { series: Series; part: number; total: number };
};

const DATED = /^(\d{4})-(\d{2})-(\d{2})-(.+)$/;
const GENERIC_TEASERS = ['darts_frontpage.jpg'];

function absolute(src?: string) {
  if (!src) return undefined;
  return src.startsWith('http') || src.startsWith('/') ? src : `/${src}`;
}

function firstImage(body: string) {
  const md = body.match(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/);
  const html = body.match(/<img[^>]+src=["']([^"']+)["']/);
  const candidates = [md, html].filter(Boolean).sort((a, b) => a!.index! - b!.index!);
  return candidates[0]?.[1];
}

function plainText(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstParagraph(body: string) {
  const para = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !/^(#|<|!\[|\$\$|\||```)/.test(p));
  const text = plainText(para ?? '');
  return text.length > 180 ? text.slice(0, 177).replace(/\s+\S*$/, '') + '…' : text;
}

function seriesFor(slug: string, tags: string[]) {
  return SERIES.find((s) => (s.tag && tags.includes(s.tag)) || (s.slugPrefix && slug.startsWith(s.slugPrefix)));
}

let cache: Post[] | undefined;

/** Published posts, newest first. Posts dated in the future appear once a build runs on or after their date. */
export async function getPosts(): Promise<Post[]> {
  if (cache) return cache;
  const now = new Date();
  const entries = await getCollection('posts');
  const posts: Post[] = entries.map((entry) => {
    const m = entry.id.match(DATED);
    const slug = m ? m[4] : entry.id;
    const date = entry.data.date ?? (m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : new Date(0));
    const body = entry.body ?? '';
    const teaser = entry.data.header?.teaser;
    const genericTeaser = teaser && GENERIC_TEASERS.some((g) => teaser.endsWith(g));
    return {
      entry,
      slug,
      url: `/${slug}/`,
      title: entry.data.title,
      date,
      excerpt: entry.data.excerpt ?? firstParagraph(body),
      image: absolute(entry.data.image ?? (genericTeaser ? firstImage(body) ?? teaser : teaser ?? firstImage(body))),
      banner: absolute(entry.data.header?.image),
      minutes: Math.max(1, Math.round(plainText(body.replace(/\$\$[\s\S]*?\$\$/g, ' ').replace(/\$[^$\n]+\$/g, 'x')).split(' ').length / 200)),
      tags: entry.data.tags,
    };
  });
  const visible = posts
    .filter((p) => p.entry.data.published && (import.meta.env.DEV || p.date <= now))
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  for (const s of SERIES) {
    const members = visible.filter((p) => seriesFor(p.slug, p.tags) === s).reverse();
    members.forEach((p, i) => (p.series = { series: s, part: i + 1, total: members.length }));
  }
  cache = visible;
  return visible;
}

export async function getSeriesPosts(id: string) {
  const posts = await getPosts();
  return posts.filter((p) => p.series?.series.id === id).reverse();
}

export function formatDate(d: Date, style: 'long' | 'short' = 'long') {
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
