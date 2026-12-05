import { toHtml } from 'hast-util-to-html';

// KaTeX writes each formula twice: visible HTML, plus hidden MathML that holds
// the TeX source. Astro builds heading anchors and the contents list from a
// heading's text, so a heading like "ε-greedy strategy" came out as
// "ε\varepsilonε-greedy strategy". Collapsing the hidden MathML in headings into
// one raw HTML node keeps it in the page but out of the heading text.
const isHeading = (n) => n.type === 'element' && /^h[1-6]$/.test(n.tagName);
const isMathml = (n) => n.type === 'element' && (n.properties?.className ?? []).includes('katex-mathml');

function collapse(node) {
  for (const child of node.children ?? []) {
    if (isMathml(child)) child.children = [{ type: 'raw', value: toHtml(child.children).replace(/\n/g, ' ') }];
    else collapse(child);
  }
}

export function rehypeHeadingMath() {
  const walk = (node) => {
    // Keep the hidden copy out of the search index too, so results read "15ms", not "151515ms".
    if (isMathml(node)) node.properties.dataPagefindIgnore = '';
    if (isHeading(node)) collapse(node);
    for (const child of node.children ?? []) walk(child);
  };
  return walk;
}
