import fs from 'node:fs/promises';
import path from 'node:path';

import { ROOT } from './config.js';
import { ensureDir, readJson, readText, writeText } from './fsx.js';
import { buildDataset } from './dataset.js';
import { createFileCache } from './cache.js';
import { pictureKey } from './images.js';
import { orderDocument } from './order-page.js';
import { articleDocument } from './article-page.js';
import { invoiceKey } from './invoices.js';
const SITE_FILES = ['index.html', 'styles.css', 'app.js', 'engine.js', 'minisearch.js'];

/**
 * Write the static report: the dataset as `data.js` (so the page needs no fetch
 * and opens from file://), the site's own files, the pictures that were
 * harvested into `imageDir`, and one document per order drawn by us.
 *
 * @returns {{meta: object, pictures: {copied: number, missing: number},
 *            pages: {written: number}}}
 */
export async function build({ dataDir, reportDir, imageDir, invoiceDir, generatedAt = new Date().toISOString() }) {
  const orders = await readJson(path.join(dataDir, 'orders.json'), []);
  const products = await readJson(path.join(dataDir, 'products.json'), []);
  const dataset = buildDataset({ orders, products, generatedAt });

  await ensureDir(reportDir);
  const pictures = await copyPictures({ dataset, imageDir, reportDir });
  const invoices = await copyInvoices({ dataset, invoiceDir, reportDir });
  // Articles first: an order document links every article line to its own page.
  const articles = await writeArticlePages({ products, dataset, reportDir, generatedAt });
  const pages = await writeOrderPages({ dataset, reportDir, generatedAt });
  await writeText(path.join(reportDir, 'data.js'), `window.THOMANN_DB = ${JSON.stringify(dataset)};\n`);

  const stamp = generatedAt.replace(/[^0-9]/g, '').slice(0, 14);
  const files = {};
  for (const name of SITE_FILES) {
    const source = await readText(path.join(ROOT, 'site', name));
    if (source === null) throw new Error(`site file missing: site/${name}`);
    files[name] = source;
  }
  await writeText(path.join(reportDir, 'index.html'), withStamp(files['index.html'], stamp));
  for (const name of SITE_FILES) {
    if (name === 'index.html') continue;
    await writeText(path.join(reportDir, name), files[name]);
  }

  return { meta: dataset.meta, pictures, invoices, pages: { ...pages, articles: articles.written, unread: articles.unread } };
}

/**
 * `app.js?v=20261129120000` — a browser holds on to a file:// script it has
 * already run, so a rebuilt report would otherwise keep its old behaviour. The
 * dataset carries the stamp too: it is the one file that changes at every
 * harvest, and a new page showing yesterday's numbers is the worse mistake.
 */
function withStamp(html, stamp) {
  return ['data.js', ...SITE_FILES].reduce(
    (marked, name) => marked.split(`"${name}"`).join(`"${name}?v=${stamp}"`),
    html,
  );
}

/**
 * One document per order, drawn by us from the parsed order — no shop HTML.
 * A viewer and a printout: every article, its pieces, the prices, and the
 * current state of the article; it links to the shop only while the article is
 * still on sale.
 */
async function writeOrderPages({ dataset, reportDir, generatedAt }) {
  const target = path.join(reportDir, 'pages');
  await ensureDir(target);

  for (const order of dataset.orders) {
    const name = `order-${order.id}.html`;
    await writeText(path.join(target, name), orderDocument(order, { generatedAt }));
    order.pageLocal = `pages/${name}`;
  }

  return { written: dataset.orders.length };
}

/**
 * One document per article that was ever bought: what it is, what it costs
 * today, and every line it appears on — the offline copy of a product page.
 */
async function writeArticlePages({ products, dataset, reportDir, generatedAt }) {
  const target = path.join(reportDir, 'pages');
  await ensureDir(target);

  const bySlug = new Map(products.map((product) => [product.slug, product]));
  const lines = new Map();
  for (const purchase of dataset.purchases) {
    if (!purchase.slug) continue;
    if (!lines.has(purchase.slug)) lines.set(purchase.slug, []);
    lines.get(purchase.slug).push(purchase);
  }

  const used = new Set();
  let written = 0;
  let unread = 0;
  // Every article that was ever bought, not only the ones whose page the harvest
  // has got to: a document says what we know and what we do not.
  for (const [slug, found] of lines) {
    const purchases = found.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const product = bySlug.get(slug) || null;

    const name = uniqueName(`article-${fileSafe(slug)}.html`, used);
    await writeText(path.join(target, name), articleDocument(product, purchases, { generatedAt }));
    purchases.forEach((purchase) => { purchase.articlePage = `pages/${name}`; });
    written += 1;
    if (!product) unread += 1;
  }

  return { written, unread };
}

/** "daddario_eps_1706.htm" -> "daddario_eps_1706"; anything odd becomes a dash. */
function fileSafe(slug) {
  return String(slug).replace(/\.html?$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
}

function uniqueName(name, used) {
  let candidate = name;
  let index = 2;
  while (used.has(candidate)) {
    candidate = name.replace(/\.html$/, `-${index}.html`);
    index += 1;
  }
  used.add(candidate);
  return candidate;
}

/**
 * Copy each harvested invoice PDF into the report and give the order the path to
 * it. These files carry the customer's address, so the whole report stays under
 * the gitignored `output/`.
 */
async function copyInvoices({ dataset, invoiceDir, reportDir }) {
  if (!invoiceDir) return { copied: 0, missing: 0 };

  const cache = createFileCache(invoiceDir, { encoding: null });
  const target = path.join(reportDir, 'invoices');
  let copied = 0;
  let missing = 0;

  for (const order of dataset.orders) {
    const key = invoiceKey(order);
    if (!key) {
      missing += 1;
      continue;
    }
    const bytes = await cache.read(key);
    if (!bytes) {
      missing += 1;
      continue;
    }
    await ensureDir(target);
    const name = path.basename(key);
    await fs.writeFile(path.join(target, name), bytes);
    order.invoiceLocal = `invoices/${name}`;
    copied += 1;
  }
  return { copied, missing };
}

/**
 * Copy each harvested picture into the report and tell the page where it is.
 * A picture that was never harvested leaves the shop's own URL in place.
 */
async function copyPictures({ dataset, imageDir, reportDir }) {
  if (!imageDir) return { copied: 0, missing: 0 };

  const cache = createFileCache(imageDir, { encoding: null });
  const target = path.join(reportDir, 'images');
  const copied = new Set();
  let missing = 0;

  for (const purchase of dataset.purchases) {
    if (!purchase.image) continue;
    const key = pictureKey(purchase);
    const bytes = await cache.read(key);
    if (!bytes) {
      missing += 1;
      continue;
    }
    const name = path.basename(key);
    if (!copied.has(name)) {
      await ensureDir(target);
      await fs.writeFile(path.join(target, name), bytes);
      copied.add(name);
    }
    purchase.imageLocal = `images/${name}`;
  }

  return { copied: copied.size, missing };
}
