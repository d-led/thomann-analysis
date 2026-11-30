import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseProduct } from '../src/parse/product.js';

const fixture = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'product.html'),
  'utf8',
);
const retired = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'product-retired.html'),
  'utf8',
);

test('the breadcrumb becomes a category path plus the brand', () => {
  assert.deepEqual(parseProduct(fixture, { slug: 'example_gigbag.htm' }), {
    slug: 'example_gigbag.htm',
    title: 'Example Gigbag',
    brand: 'Example',
    categories: [
      'Gitarren und Bässe',
      'Gitarren Zubehör',
      'Taschen, Koffer & Cases',
      'Taschen für E-Gitarren',
    ],
    categorySlug: null,
    retired: false,
    live: true,
    description: 'Example Gigbag, 10 mm padding, water resistant',
    image: 'https://thomann.example/thumb/opengraph/pics/prod/100002.jpg',
    price: 14.9,
  });
});

test('a discontinued article keeps the category page it used to live on', () => {
  assert.deepEqual(parseProduct(retired, { slug: 'thomann_gibson_robot_power_set.htm' }), {
    slug: 'thomann_gibson_robot_power_set.htm',
    title: 'Thomann Example Power Set',
    brand: null,
    categories: ['Sonstige Netzteile'],
    categorySlug: 'sonstige_netzteile.html',
    retired: true,
    live: false,
    description: '',
    image: null,
    price: null,
  });
});

test('a page without a breadcrumb still parses', () => {
  assert.deepEqual(parseProduct('<html><body><h1>Gone</h1></body></html>', { slug: 'gone.htm' }), {
    slug: 'gone.htm',
    title: 'Gone',
    brand: null,
    categories: [],
    categorySlug: null,
    retired: false,
    live: true,
    description: '',
    image: null,
    price: null,
  });
});

test('a live article also gives its description, its picture and what it costs now', () => {
  const product = parseProduct(fixture, { slug: 'example_gigbag.htm' });

  assert.equal(product.description, 'Example Gigbag, 10 mm padding, water resistant');
  assert.equal(product.image, 'https://thomann.example/thumb/opengraph/pics/prod/100002.jpg');
  assert.equal(product.price, 14.9);
  assert.equal(product.live, true);
});

test('a discontinued article has nothing to link to, so it has no price and no picture', () => {
  const product = parseProduct(retired, { slug: 'thomann_gibson_robot_power_set.htm' });

  assert.equal(product.live, false);
  assert.equal(product.price, null);
  assert.equal(product.image, null);
  assert.equal(product.description, '');
});
