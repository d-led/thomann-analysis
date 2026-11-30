import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createFileCache } from '../src/cache.js';
import { fetchInvoices, invoiceKey } from '../src/invoices.js';

/** A client that records what it was asked for, answers like the shop, and writes through the cache as the real one does. */
function fakeClient(cache = null) {
  const asked = [];
  return {
    asked,
    async get(key, url) {
      asked.push({ key, url });
      if (url.includes('gone')) throw new Error('404');
      const bytes = Buffer.from('%PDF');
      if (cache) await cache.write(key, bytes);
      return bytes;
    },
  };
}

async function cacheIn(dir) {
  return createFileCache(dir, { encoding: null });
}

test('an invoice already on disk is not fetched again', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-invoices-'));
  const cache = await cacheIn(dir);
  await cache.write(invoiceKey({ invoice: 'mythomann_invoice_1.pdf' }), Buffer.from('%PDF'));

  const client = fakeClient();
  const orders = [
    { id: 'a', number: 'A.1', invoice: 'mythomann_invoice_1.pdf' },
    { id: 'b', number: 'B.1', invoice: 'mythomann_invoice_2.pdf' },
  ];
  const result = await fetchInvoices({ client, cache, orders });

  assert.deepEqual(client.asked.map((one) => one.url), ['/de/mythomann_invoice_2.pdf'], 'only the missing one');
  assert.equal(result.fetched, 1);
  assert.deepEqual(result.missing, []);
});

test('a second run over the same orders asks for nothing', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-invoices-'));
  const cache = await cacheIn(dir);
  const orders = [{ id: 'a', number: 'A.1', invoice: 'mythomann_invoice_1.pdf' }];

  await fetchInvoices({ client: fakeClient(cache), cache, orders });
  const client = fakeClient(cache);
  const again = await fetchInvoices({ client, cache, orders });

  assert.deepEqual(client.asked, [], 'a downloaded invoice is not downloaded twice');
  assert.equal(again.fetched, 0);
});

test('an order without an invoice, or one the shop will not serve, is reported', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'thomann-invoices-'));
  const cache = await cacheIn(dir);
  const result = await fetchInvoices({
    client: fakeClient(),
    cache,
    orders: [{ id: 'a', number: 'A.1', invoice: null }, { id: 'b', number: 'B.1', invoice: 'gone.pdf' }],
  });

  assert.deepEqual(result.missing, ['A.1', 'B.1']);
  assert.equal(result.fetched, 0);
});
