import test from 'node:test';
import assert from 'node:assert/strict';

import { parseEuro, parseGermanDate, parseQuantity, parseMoney, toEuro } from '../src/parse/amounts.js';

test('an amount in German notation becomes a number of euros', () => {
  assert.equal(parseEuro('193,80 €'), 193.8);
  assert.equal(parseEuro('1.193,80 €'), 1193.8);
  assert.equal(parseEuro('35 €'), 35);
  assert.equal(parseEuro('9,90\u00a0€'), 9.9);
});

test('text without an amount is no amount', () => {
  assert.equal(parseEuro(''), null);
  assert.equal(parseEuro('kostenlos'), null);
  assert.equal(parseEuro(null), null);
});

test('a German date becomes an ISO date', () => {
  assert.equal(parseGermanDate('30.09.2026'), '2026-09-30');
  assert.equal(parseGermanDate('Bestellung vom 07.10.2025'), '2025-10-07');
  assert.equal(parseGermanDate('kein Datum'), null);
});

test('a quantity prefix means that many pieces, and its absence means one', () => {
  assert.equal(parseQuantity('4x'), 4);
  assert.equal(parseQuantity('12 x'), 12);
  assert.equal(parseQuantity(''), 1);
});

test('a shop amount says which money it is written in', () => {
  assert.deepEqual(parseMoney('689 DEM'), { value: 689, currency: 'DEM' });
  assert.deepEqual(parseMoney('1.234,56 €'), { value: 1234.56, currency: 'EUR' });
  assert.deepEqual(parseMoney('35'), { value: 35, currency: 'EUR' });
});

test('marks become euro at the rate the euro was fixed at', () => {
  assert.equal(toEuro(689, 'DEM'), 352.28);
  assert.equal(toEuro(1.95583, 'DEM'), 1);
  assert.equal(toEuro(12, 'EUR'), 12);
  assert.equal(toEuro(null, 'DEM'), null);
});
