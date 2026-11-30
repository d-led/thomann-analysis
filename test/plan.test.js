import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { neededEntryIds, neededProducts } from '../src/plan.js';
import { writeRaw } from '../src/raw.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => fs.readFileSync(path.join(here, 'fixtures', name), 'utf8');

async function withPages({ entries = [], products = [] } = {}) {
  const rawDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'thomann-plan-'));
  await writeRaw(rawDir, 'list', 'pg-0001', fixture('order-list.html'));
  for (const id of entries) await writeRaw(rawDir, 'entry', id, fixture('order-entry.html'));
  for (const slug of products) await writeRaw(rawDir, 'product', slug, fixture('product.html'));
  return rawDir;
}

test('a fresh harvest needs every order the list pages know and its products', async () => {
  const rawDir = await withPages();
  assert.deepEqual(await neededEntryIds(rawDir), ['90000001', '90000002']);
  assert.deepEqual(await neededProducts(rawDir), []);
});

test('stored order pages are not fetched again', async () => {
  const rawDir = await withPages({ entries: ['90000002'] });
  assert.deepEqual(await neededEntryIds(rawDir), ['90000001']);
  assert.deepEqual(await neededProducts(rawDir), [
    { slug: 'example_gigbag.htm' },
    { slug: 'example_strings_10_46.htm' },
  ]);
});

test('stored product pages are not fetched again', async () => {
  const rawDir = await withPages({
    entries: ['90000002', '90000001'],
    products: ['example_gigbag.htm'],
  });
  assert.deepEqual(await neededEntryIds(rawDir), []);
  assert.deepEqual(await neededProducts(rawDir), [{ slug: 'example_strings_10_46.htm' }]);
});
