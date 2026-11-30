import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseCategoryPage } from '../src/parse/category.js';

const fixture = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'category.html'),
  'utf8',
);

test('a category page names the path it sits on', () => {
  assert.deepEqual(parseCategoryPage(fixture, { slug: 'sonstige_netzteile.html' }), {
    slug: 'sonstige_netzteile.html',
    name: 'Sonstige Netzteile',
    path: ['Zubehör und Kopfhörer', 'Netzteile', 'Sonstige Netzteile'],
  });
});

test('a page without a breadcrumb is an empty path, not a crash', () => {
  assert.deepEqual(parseCategoryPage('<html><body></body></html>', { slug: 'x.htm' }), {
    slug: 'x.htm',
    name: '',
    path: [],
  });
});
