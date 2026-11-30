import { listRaw } from './raw.js';
import { parseOrderList } from './parse/order-list.js';
import { parseOrderEntry } from './parse/order-entry.js';
import { parseProduct } from './parse/product.js';

/* What is still missing from a harvest, so a second run fetches only that. */

/**
 * Orders known from the list pages whose detail page has never been stored.
 * @returns {Promise<string[]>} order ids, ascending
 */
export async function neededEntryIds(rawDir) {
  const known = new Set();
  for (const page of await listRaw(rawDir, 'list')) {
    for (const order of parseOrderList(page.html).orders) known.add(order.id);
  }
  const stored = new Set((await listRaw(rawDir, 'entry')).map((page) => page.key));
  return [...known].filter((id) => !stored.has(id)).sort();
}

/**
 * Products reachable from the stored order pages whose own page was never
 * stored — the pages that carry the category path and the brand.
 * @returns {Promise<Array<{slug: string}>>} slugs, ascending
 */
export async function neededProducts(rawDir) {
  const wanted = new Set();
  for (const page of await listRaw(rawDir, 'entry')) {
    for (const item of parseOrderEntry(page.html, { id: page.key }).items) {
      if (item.slug) wanted.add(item.slug);
    }
  }
  const stored = new Set((await listRaw(rawDir, 'product')).map((page) => page.key));
  return [...wanted].filter((slug) => !stored.has(slug)).sort().map((slug) => ({ slug }));
}

/**
 * Category pages still missing, for the discontinued articles that name one.
 * Their breadcrumb is where such an article's place in the taxonomy comes from.
 * @returns {Promise<Array<{slug: string}>>}
 */
export async function neededCategoryPages(rawDir) {
  const wanted = new Set();
  for (const page of await listRaw(rawDir, 'product')) {
    const product = parseProduct(page.html, { slug: page.key });
    if (product.categorySlug) wanted.add(product.categorySlug);
  }
  const stored = new Set((await listRaw(rawDir, 'category')).map((page) => page.key));
  return [...wanted].filter((slug) => !stored.has(slug)).sort().map((slug) => ({ slug }));
}
