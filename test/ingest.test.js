import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ingestRaw } from '../src/ingest.js';
import { writeRaw } from '../src/raw.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => fs.readFileSync(path.join(here, 'fixtures', name), 'utf8');

async function harvested() {
  const rawDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'thomann-raw-'));
  await writeRaw(rawDir, 'list', 'pg-0001', fixture('order-list.html'));
  await writeRaw(rawDir, 'entry', '90000002', fixture('order-entry.html'));
  await writeRaw(rawDir, 'product', 'example_gigbag.htm', fixture('product.html'));
  return { rawDir, ...(await ingestRaw(rawDir)) };
}

test('an order list page and its detail page become one complete order', async () => {
  const { orders } = await harvested();
  const order = orders.find((one) => one.id === '90000002');

  assert.equal(order.number, '202600.000001');
  assert.equal(order.date, '2026-09-30');
  assert.equal(order.complete, true);
  assert.equal(order.items.length, 2);
  assert.deepEqual(order.itemNames, ['Example Strings 10-46', 'Example Gigbag']);
});

test('an order whose detail page is missing is still listed, marked incomplete', async () => {
  const { orders, stats } = await harvested();
  const teaserOnly = orders.find((one) => one.id === '90000001');

  assert.equal(teaserOnly.complete, false);
  assert.equal(teaserOnly.total, 18.9);
  assert.deepEqual(teaserOnly.items, []);
  assert.deepEqual(teaserOnly.itemNames, ['Example Bass Strings']);
  assert.deepEqual(stats.withoutEntry, ['90000001']);
});

test('orders come out newest first', async () => {
  const { orders } = await harvested();
  assert.deepEqual(orders.map((order) => order.date), ['2026-09-30', '2025-10-10']);
});

test('the products read from their pages carry the category path', async () => {
  const { products } = await harvested();
  assert.equal(products.length, 1);
  assert.equal(products[0].slug, 'example_gigbag.htm');
  assert.equal(products[0].brand, 'Example');
  assert.equal(products[0].categories[0], 'Gitarren und Bässe');
});

test('the harvest carries no name, address, customer, invoice or tracking number', async () => {
  const { orders, products } = await harvested();
  // The invoice file name is the one identifier the harvest keeps on purpose.
  const record = JSON.stringify({ orders: orders.map((order) => ({ ...order, invoice: undefined })), products });

  for (const personal of [
    'Example Customer',
    'customer@example.org',
    'Example Street',
    '12345',
    '999999',
    '90000003',
    '140000000001',
    'Rechnungsadresse',
  ]) {
    assert.ok(!record.includes(personal), `leaked "${personal}"`);
  }
});

test('a raw folder that was never harvested is an empty result, not an error', async () => {
  const rawDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'thomann-empty-'));
  assert.deepEqual(await ingestRaw(rawDir), {
    orders: [],
    products: [],
    problems: [],
    stats: { listPages: 0, entries: 0, products: 0, categories: 0, withoutEntry: [] },
  });
});

test('a discontinued article takes its place from the category page it names', async () => {
  const rawDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'thomann-retired-'));
  await writeRaw(rawDir, 'product', 'thomann_gibson_robot_power_set.htm', fixture('product-retired.html'));
  await writeRaw(rawDir, 'category', 'sonstige_netzteile.html', fixture('category.html'));

  const { products, stats } = await ingestRaw(rawDir);
  assert.deepEqual(products[0].categories, ['Zubehör und Kopfhörer', 'Netzteile', 'Sonstige Netzteile']);
  assert.equal(products[0].retired, true);
  assert.equal(stats.categories, 1);
});
