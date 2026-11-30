import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseOrderList } from '../src/parse/order-list.js';

const fixture = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'order-list.html'),
  'utf8',
);

test('every teaser on the page becomes one order', () => {
  const { orders } = parseOrderList(fixture);
  assert.equal(orders.length, 2);
  assert.deepEqual(
    orders.map((order) => order.id),
    ['90000002', '90000001'],
  );
});

test('a teaser carries the order facts a customer reads off it', () => {
  const [first] = parseOrderList(fixture).orders;
  assert.equal(first.number, '202600.000001');
  assert.equal(first.date, '2026-09-30');
  assert.equal(first.total, 1193.8);
  assert.equal(first.status, 'Abgeschlossen');
  assert.equal(first.statusDetail, 'Auftrag vollständig versendet');
  assert.deepEqual(first.itemNames, ['Example Strings 10-46', 'Example Gigbag']);
});

test('the last page number is read from the pagination links', () => {
  assert.equal(parseOrderList(fixture).maxPage, 17);
});

test('a page without teasers is an empty page, not a crash', () => {
  assert.deepEqual(parseOrderList('<html><body></body></html>'), { orders: [], maxPage: null });
});
