import { listRaw } from './raw.js';
import { parseOrderList } from './parse/order-list.js';
import { parseOrderEntry } from './parse/order-entry.js';
import { parseProduct } from './parse/product.js';
import { parseCategoryPage } from './parse/category.js';

/**
 * Turn the stored pages into orders and products.
 *
 * Raw pages are the durable store: they are never rewritten, so ingesting is
 * repeatable and costs nothing when the harvest is re-run. A page that fails to
 * parse is reported and skipped rather than aborting the ingest.
 *
 * @returns {Promise<{
 *   orders: Array<object>, products: Array<object>, problems: string[],
 *   stats: {listPages: number, entries: number, products: number, withoutEntry: string[]}
 * }>}
 */
export async function ingestRaw(rawDir) {
  const problems = [];

  const teasers = new Map();
  const listPages = await listRaw(rawDir, 'list');
  for (const page of listPages) {
    try {
      for (const order of parseOrderList(page.html).orders) teasers.set(order.id, order);
    } catch (error) {
      problems.push(`list page ${page.key}: ${error.message}`);
    }
  }

  const entries = new Map();
  for (const page of await listRaw(rawDir, 'entry')) {
    try {
      entries.set(page.key, parseOrderEntry(page.html, { id: page.key }));
    } catch (error) {
      problems.push(`order ${page.key}: ${error.message}`);
    }
  }

  const products = [];
  for (const page of await listRaw(rawDir, 'product')) {
    try {
      products.push(parseProduct(page.html, { slug: page.key }));
    } catch (error) {
      problems.push(`product ${page.key}: ${error.message}`);
    }
  }

  const categoryPaths = new Map();
  for (const page of await listRaw(rawDir, 'category')) {
    try {
      const category = parseCategoryPage(page.html, { slug: page.key });
      if (category.path.length) categoryPaths.set(category.slug, category.path);
    } catch (error) {
      problems.push(`category ${page.key}: ${error.message}`);
    }
  }

  const orders = mergeOrders(teasers, entries);
  return {
    orders,
    products: withCategoryPaths(products, categoryPaths),
    problems,
    stats: {
      listPages: listPages.length,
      entries: entries.size,
      products: products.length,
      categories: categoryPaths.size,
      withoutEntry: [...teasers.keys()].filter((id) => !entries.has(id)),
    },
  };
}

/** An article that is no longer sold only names a category page; that path wins. */
function withCategoryPaths(products, categoryPaths) {
  return products.map((product) => {
    const path = product.categorySlug ? categoryPaths.get(product.categorySlug) : null;
    return path ? { ...product, categories: path } : product;
  });
}

/**
 * An order list page already knows an order's number, date, total and status;
 * its detail page adds the articles. The detail page wins wherever both answer.
 */
function mergeOrders(teasers, entries) {
  const ids = new Set([...teasers.keys(), ...entries.keys()]);
  return [...ids]
    .map((id) => {
      const teaser = teasers.get(id);
      const entry = entries.get(id);
      if (!entry) return { ...teaser, items: [], complete: false };
      return {
        ...teaser,
        ...entry,
        itemNames: entry.items.map((item) => item.name),
        complete: true,
      };
    })
    .sort(byDateDescending);
}

function byDateDescending(a, b) {
  return (b.date || '').localeCompare(a.date || '') || (b.number || '').localeCompare(a.number || '');
}
