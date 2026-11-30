import { JSDOM } from 'jsdom';

/** Parse a captured page. No scripts run, no resources load: parsing only. */
export function parseDocument(html) {
  return new JSDOM(html).window.document;
}

/** Trimmed text with non-breaking spaces folded to plain spaces. */
export function text(node) {
  if (!node) return '';
  return node.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function attr(node, name) {
  return node ? node.getAttribute(name) : null;
}
