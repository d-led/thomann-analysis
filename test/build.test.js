import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { build } from '../src/build.js';
import { writeJson } from '../src/fsx.js';

const orders = [
  {
    id: '90000002',
    number: '202600.000001',
    date: '2026-09-30',
    status: 'Abgeschlossen',
    invoice: 'mythomann_invoice_55500002.pdf',
    complete: true,
    total: 113.1,
    itemsTotal: 109.1,
    shipping: 4,
    items: [
      { articleNo: '100002', name: 'Example Gigbag', qty: 4, unitPrice: 14.9, lineTotal: 59.6, slug: 'example_gigbag.htm', description: 'padded' },
    ],
  },
];

const products = [
  { slug: 'example_gigbag.htm', title: 'Example Gigbag', brand: 'Example', categories: ['Gitarren und Bässe', 'Taschen, Koffer & Cases'] },
];

async function built() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-build-'));
  const dataDir = path.join(root, 'data');
  const reportDir = path.join(root, 'report');
  await writeJson(path.join(dataDir, 'orders.json'), orders);
  await writeJson(path.join(dataDir, 'products.json'), products);
  const result = await build({ dataDir, reportDir, generatedAt: '2026-11-29T12:00:00.000Z' });
  return { reportDir, ...result };
}

test('the report is the site plus one dataset file and what it shows', async () => {
  const { reportDir } = await built();
  assert.deepEqual((await fs.readdir(reportDir)).sort(), [
    'app.js', 'data.js', 'engine.js', 'index.html', 'minisearch.js', 'pages', 'styles.css',
  ]);
});

test('each order gets a document of our own, not the shop\u2019s page', async () => {
  const { reportDir, pages } = await built();
  assert.equal(pages.written, 1);

  const page = await fs.readFile(path.join(reportDir, 'pages', 'order-90000002.html'), 'utf8');
  assert.match(page, /<h1>Order 202600\.000001<\/h1>/, 'our heading, from our data');
  assert.match(page, /Example Gigbag/);
  assert.doesNotMatch(page, /<script/i, 'nothing runs');
  assert.doesNotMatch(page, /fx-|<svg/i, 'none of the shop\u2019s markup or icons survives');
  assert.doesNotMatch(page, /Lieferanschrift/, 'no address travels with the report');
});

test('the dataset points at the order document', async () => {
  const { reportDir } = await built();
  const source = await fs.readFile(path.join(reportDir, 'data.js'), 'utf8');
  const dataset = JSON.parse(source.slice('window.THOMANN_DB = '.length).replace(/;\s*$/, ''));

  assert.equal(dataset.orders[0].pageLocal, 'pages/order-90000002.html');
});

test('the dataset in data.js is the joined dataset, ready for the page', async () => {
  const { reportDir } = await built();
  const source = await fs.readFile(path.join(reportDir, 'data.js'), 'utf8');

  assert.ok(source.startsWith('window.THOMANN_DB = {'));
  const dataset = JSON.parse(source.slice('window.THOMANN_DB = '.length).replace(/;\s*$/, ''));
  assert.equal(dataset.meta.orders, 1);
  assert.equal(dataset.orders[0].items[0].brand, 'Example');
  assert.equal(dataset.purchases[0].path, 'Gitarren und Bässe > Taschen, Koffer & Cases');
});

test('building reports what it built', async () => {
  const { meta } = await built();
  assert.equal(meta.orders, 1);
  assert.equal(meta.spend, 59.6);
  assert.equal(meta.firstDate, '2026-09-30');
});

test('each bought article gets a document of our own: the offline product page', async () => {
  const { reportDir, pages } = await built();
  assert.equal(pages.articles, 1);

  const page = await fs.readFile(path.join(reportDir, 'pages', 'article-example_gigbag.html'), 'utf8');
  assert.match(page, /<h1>Example Gigbag<\/h1>/);
  assert.match(page, /Gitarren und Bässe &gt; Taschen, Koffer &amp; Cases/);
  assert.match(page, /202600\.000001/, 'the order it came in, by our own number');
  assert.doesNotMatch(page, /<script/i);
});

test('the dataset points at the article document', async () => {
  const { reportDir } = await built();
  const source = await fs.readFile(path.join(reportDir, 'data.js'), 'utf8');
  const dataset = JSON.parse(source.slice('window.THOMANN_DB = '.length).replace(/;\s*$/, ''));

  assert.equal(dataset.purchases[0].articlePage, 'pages/article-example_gigbag.html');
});

test('the report asks the browser for its own scripts by build, not by memory', async () => {
  const { reportDir } = await built();
  const html = await fs.readFile(path.join(reportDir, 'index.html'), 'utf8');

  assert.match(html, /src="app\.js\?v=20261129120000"/);
  assert.match(html, /src="data\.js\?v=20261129120000"/, 'the dataset is stamped too: it changes at every harvest');
  assert.match(html, /src="engine\.js\?v=20261129120000"/);
  assert.match(html, /href="styles\.css\?v=20261129120000"/);
});

test('the order document and the article document point at each other', async () => {
  const { reportDir } = await built();
  const order = await fs.readFile(path.join(reportDir, 'pages', 'order-90000002.html'), 'utf8');
  const article = await fs.readFile(path.join(reportDir, 'pages', 'article-example_gigbag.html'), 'utf8');

  assert.match(order, /href="\.\/article-example_gigbag\.html"/, 'the article name is a door');
  assert.match(article, /href="\.\/order-90000002\.html"/, 'and the order number too');
});

test('an article document counts what was kept apart from what came back', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-credit-'));
  const dataDir = path.join(root, 'data');
  const reportDir = path.join(root, 'report');
  await writeJson(path.join(dataDir, 'orders.json'), [
    { ...orders[0], kind: 'credit', id: 'c1', number: '202600.000002' },
    orders[0],
  ]);
  await writeJson(path.join(dataDir, 'products.json'), products);
  await build({ dataDir, reportDir, generatedAt: '2026-11-29T12:00:00.000Z' });

  const page = await fs.readFile(path.join(reportDir, 'pages', 'article-example_gigbag.html'), 'utf8');
  assert.match(page, /<td colspan="2">Bought<\/td><td class="num">4<\/td>/, 'the credit note is not a purchase');
  assert.match(page, /<td colspan="4">Returned<\/td><td class="num">59,60/);
});

test('the order document links the shop page it came from and its invoice', async () => {
  const { reportDir } = await built();
  const page = await fs.readFile(path.join(reportDir, 'pages', 'order-90000002.html'), 'utf8');

  assert.match(page, /<a href="https:\/\/www\.thomann\.de\/de\/mythomann_orderentry\.html\?id=90000002">this order on thomann\.de<\/a>/);
  assert.match(page, /invoice \(PDF, at the shop\)/, 'no copy harvested yet, so the shop is named');
});

test('a harvested invoice PDF is copied into the report and linked from its order', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-invoice-'));
  const dataDir = path.join(root, 'data');
  const reportDir = path.join(root, 'report');
  const invoiceDir = path.join(root, 'invoices');
  const name = 'mythomann_invoice_55500001.pdf';

  await writeJson(path.join(dataDir, 'orders.json'), [{ ...orders[0], invoice: name }]);
  await writeJson(path.join(dataDir, 'products.json'), products);
  await fs.mkdir(path.join(invoiceDir, 'invoice'), { recursive: true });
  await fs.writeFile(path.join(invoiceDir, 'invoice', name), Buffer.from('%PDF-1.4 example'));

  const result = await build({ dataDir, reportDir, invoiceDir, generatedAt: '2026-11-29T12:00:00.000Z' });

  assert.equal(result.invoices.copied, 1);
  assert.equal(await fs.readFile(path.join(reportDir, 'invoices', name), 'utf8'), '%PDF-1.4 example');
  const page = await fs.readFile(path.join(reportDir, 'pages', 'order-90000002.html'), 'utf8');
  assert.match(page, /<a href="\.\.\/invoices\/mythomann_invoice_55500001\.pdf">invoice \(PDF\)<\/a>/);
});

test('an order whose lines cost more than it charged says what was included', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-included-'));
  const dataDir = path.join(root, 'data');
  const reportDir = path.join(root, 'report');
  await writeJson(path.join(dataDir, 'orders.json'), [{ ...orders[0], itemsTotal: 180, total: 120 }]);
  await writeJson(path.join(dataDir, 'products.json'), products);
  await build({ dataDir, reportDir, generatedAt: '2026-11-29T12:00:00.000Z' });

  const page = await fs.readFile(path.join(reportDir, 'pages', 'order-90000002.html'), 'utf8');
  assert.match(page, /Included in the price<\/td><td class="num">60,00/);
});
