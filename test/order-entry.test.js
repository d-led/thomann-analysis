import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseOrderEntry } from '../src/parse/order-entry.js';

const fixture = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'order-entry.html'),
  'utf8',
);
const order = parseOrderEntry(fixture, { id: '90000002' });

test('the order header reads as one order', () => {
  assert.equal(order.number, '202600.000001');
  assert.equal(order.date, '2026-09-30');
  assert.equal(order.status, 'Abgeschlossen');
  assert.equal(order.statusDetail, 'Auftrag vollständig versendet');
  assert.equal(order.paymentMethod, 'Paypal');
});

test('each article becomes a line with quantity and price', () => {
  assert.deepEqual(order.items, [
    {
      articleNo: '100001',
      name: 'Example Strings 10-46',
      qty: 1,
      unitPrice: 9.9,
      free: false,
      free: false,
      lineTotal: 49.5,
      slug: 'example_strings_10_46.htm',
      image: 'https://thumbs.example.org/thumb/pics/prod/100001.jpg',
      description: 'Example Strings 10-46, Nickel, light gauge',
      availability: 'Sofort lieferbar',
    },
    {
      articleNo: '100002',
      name: 'Example Gigbag',
      qty: 4,
      unitPrice: 14.9,
      free: false,
      lineTotal: 59.6,
      slug: 'example_gigbag.htm',
      image: 'https://thumbs.example.org/thumb/pics/prod/100002.jpg',
      description: 'Example Gigbag, 10 mm padding',
      availability: 'In 1-2 Wochen lieferbar',
    },
  ]);
});

test('what the articles cost and what the order cost are both kept', () => {
  assert.equal(order.itemsTotal, 109.1);
  assert.equal(order.total, 113.1);
  assert.equal(order.shipping, 4);
});

test('name, address, customer and invoice numbers stay out of the record', () => {
  // The invoice PDF is harvested on purpose, so its file name — which carries the
  // invoice number — is the one identifier the record may point at.
  const record = JSON.stringify({ ...order, invoice: undefined });
  for (const personal of [
    'Example Customer',
    'customer@example.org',
    'Example Street',
    '12345',
    '999999', // Kunden-Nr.
    '90000003', // Beleg Nr.
    '140000000001', // Paketnummer
    'Lieferanschrift',
    'Rechnungsadresse',
  ]) {
    assert.ok(!record.includes(personal), `leaked "${personal}"`);
  }
});

test('the order names the invoice PDF the shop offers for it', () => {
  assert.equal(order.invoice, 'mythomann_invoice_90000003.pdf', 'a file name, not a URL and not a number field');
});

test('an order paid in Deutsche Mark says so, and keeps the marks it was written in', () => {
  const dem = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'order-entry-dem.html'),
    'utf8',
  );
  const old = parseOrderEntry(dem, { id: '1900001' });

  assert.equal(old.currency, 'DEM');
  assert.equal(old.total, 689, 'the amount as the page wrote it');
  assert.equal(old.items[0].unitPrice, 679);
});

test('a follow-up line says why it costs nothing here', () => {
  const dem = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'order-entry-dem.html'),
    'utf8',
  );
  const old = parseOrderEntry(dem, { id: '1900002' });
  const followUp = old.items[1];

  assert.equal(followUp.name, 'Example Footswitch EX-1 ist bereits bezahlt und wird kostenlos nachgeliefert!!!',
    'the page reason, without the position number in front of it');
  assert.equal(followUp.free, true);
  assert.equal(followUp.lineTotal, 0, 'it was paid in an earlier order');
  assert.equal(old.shipping, 10, 'postage is what the order charged, not a negative remainder');
});
