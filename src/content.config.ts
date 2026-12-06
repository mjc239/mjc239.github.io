import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Posts keep Jekyll's naming: YYYY-MM-DD-slug.md. The date and the URL (/slug/)
// both come from the file name, so old links keep working.
const posts = defineCollection({
  loader: glob({
    pattern: '*.md',
    base: './src/content/posts',
    generateId: ({ entry }) => entry.replace(/\.md$/, ''),
  }),
  schema: z
    .object({
      title: z.string(),
      excerpt: z.string().optional(),
      date: z.coerce.date().optional(),
      tags: z.array(z.string()).default([]),
      toc: z.boolean().default(false),
      published: z.boolean().default(true),
      /** Card and social image. Defaults to the first figure in the post. */
      image: z.string().optional(),
      header: z.object({ image: z.string().optional(), teaser: z.string().optional() }).passthrough().optional(),
    })
    .passthrough(),
});

export const collections = { posts };
