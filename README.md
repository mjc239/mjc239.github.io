# mjc239.github.io

Personal site and blog, built with [Astro](https://astro.build) and deployed to GitHub Pages by
`.github/workflows/deploy.yml` on every push to `master`.

## Writing a post

Add `src/content/posts/YYYY-MM-DD-slug.md`. The post appears at `/slug/`, dated from the file name.

```yaml
---
title: Does Alice need to watch Bob?
excerpt: One sentence shown under the title and on cards.
tags: [darts]          # 'darts' or 'advent' also put the post in that series
toc: true              # contents list for long posts
image: /assets/images/2026-12-two-player/the-race.png   # optional card image; defaults to the first figure
header:
  image: assets/images/day10.png   # optional banner above the post
published: true        # false keeps it off the site
---
```

- Math: `$inline$` and `$$display$$` (on their own lines), rendered at build time with KaTeX.
- Images: put them in `public/assets/images/` and link them as `/assets/images/...`. Banners and card images are resized to WebP at build time (`src/lib/images.ts`), so the originals can be any size.
- A post dated in the future goes live at the first build on or after its date (the workflow rebuilds every morning).
- Series, apps, links and the analytics code live in `src/config.ts`.

## Running locally

```sh
npm install
npm run dev       # http://localhost:4321, shows drafts and future posts
npm run build     # the production site in dist/, with the search index
npm run preview
```

## Apps

The apps under `/apps/` are built separately from `_apps/<name>` (see each `DEPLOY.md`), and the
bundles are committed to `public/apps/<name>/`.
