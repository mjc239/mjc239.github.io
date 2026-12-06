import { getPosts } from '../lib/posts';
import { SERIES, SITE } from '../config';

export async function GET() {
  const posts = await getPosts();
  const pages = ['/', '/posts/', '/series/', '/apps/', '/about/', '/tags/', ...SERIES.map((s) => s.href)];
  const urls = [
    ...pages.map((p) => `<url><loc>${SITE.url}${p}</loc></url>`),
    ...posts.map((p) => `<url><loc>${SITE.url}${p.url}</loc><lastmod>${p.date.toISOString().slice(0, 10)}</lastmod></url>`),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
}
