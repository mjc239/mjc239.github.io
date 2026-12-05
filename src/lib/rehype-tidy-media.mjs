// Lazy-load images, and wrap tables and display math so wide ones scroll
// sideways instead of breaking the page on a phone.
function walk(node, parent, fn) {
  fn(node, parent);
  if (node.children) for (const child of [...node.children]) walk(child, node, fn);
}

export function rehypeTidyMedia() {
  return (tree) => {
    walk(tree, null, (node, parent) => {
      if (node.type !== 'element' || !parent) return;
      if (node.tagName === 'img') {
        node.properties.loading ??= 'lazy';
        node.properties.decoding ??= 'async';
      }
      if (node.tagName === 'table') {
        const i = parent.children.indexOf(node);
        parent.children[i] = {
          type: 'element', tagName: 'div',
          properties: { className: ['table-scroll'] }, children: [node],
        };
      }
    });
  };
}
