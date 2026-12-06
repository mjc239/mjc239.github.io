// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { rehypeTidyMedia } from './src/lib/rehype-tidy-media.mjs';
import { rehypeHeadingMath } from './src/lib/rehype-heading-math.mjs';

// Old Jekyll pagination pages, kept so existing links still land somewhere useful.
const oldPages = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => [`/page${i + 2}/`, '/posts/'])
);

export default defineConfig({
  site: 'https://mjc239.github.io',
  trailingSlash: 'always',
  build: { format: 'directory', concurrency: 4 },
  redirects: { ...oldPages, '/year-archive/': '/posts/' },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [[rehypeKatex, { throwOnError: false, strict: false }], rehypeHeadingMath, rehypeTidyMedia],
      smartypants: true,
    }),
    shikiConfig: { theme: 'github-light' },
  },
});
