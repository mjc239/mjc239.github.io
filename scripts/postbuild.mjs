// Runs after `astro build`: builds the search index, and adds the analytics
// snippet to the standalone apps (their HTML is copied from public/ untouched).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

execFileSync('npx', ['pagefind', '--site', 'dist'], { stdio: 'inherit' });

const config = readFileSync('src/config.ts', 'utf8');
const code = config.match(/goatcounter:\s*'([^']*)'/)?.[1];
if (code) {
  const snippet = `<script async data-goatcounter="https://${code}.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>`;
  for (const app of readdirSync('dist/apps')) {
    const file = join('dist/apps', app, 'index.html');
    if (!existsSync(file)) continue;
    const html = readFileSync(file, 'utf8');
    if (!html.includes('goatcounter')) writeFileSync(file, html.replace('</head>', `  ${snippet}\n</head>`));
  }
  console.log(`Analytics snippet added to the apps (GoatCounter site "${code}").`);
}
