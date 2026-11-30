import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* The inbox, end to end: the pages a pasted snippet posts land in output/raw/,
 * the inbox answers what is still missing, and "done" builds the report. */

const here = path.dirname(fileURLToPath(import.meta.url));
const collectorPath = path.join(here, '..', 'scripts', 'collector.js');
const fixture = (name) => fs.readFileSync(path.join(here, 'fixtures', name), 'utf8');
const PORT = 8899;
const INBOX = `http://127.0.0.1:${PORT}`;

async function startInbox(outputDir) {
  const child = spawn(process.execPath, [collectorPath], {
    env: { ...process.env, THOMANN_OUTPUT: outputDir, THOMANN_PORT: String(PORT) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('inbox never started')), 5000);
    child.stderr.on('data', (chunk) => {
      if (String(chunk).includes('inbox listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on('exit', (code) => reject(new Error(`inbox exited with ${code}`)));
  });

  await ready;
  return child;
}

const post = (pathname, body) => fetch(INBOX + pathname, {
  method: 'POST',
  headers: { 'Content-Type': 'text/plain' },
  body: body === undefined ? '' : JSON.stringify(body),
});

test('a snippet posting its pages ends with a built report', async (t) => {
  const outputDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'thomann-inbox-'));
  const child = await startInbox(outputDir);
  t.after(() => child.kill());

  const listPage = await post('/raw', { kind: 'list', key: 'pg-0001', html: fixture('order-list.html') });
  assert.equal(listPage.status, 200);
  assert.deepEqual(await (await fetch(`${INBOX}/needed-entries`)).json(), ['90000001', '90000002']);

  await post('/raw', { kind: 'entry', key: '90000002', html: fixture('order-entry.html') });
  assert.deepEqual(await (await fetch(`${INBOX}/needed-entries`)).json(), ['90000001']);
  assert.deepEqual(await (await fetch(`${INBOX}/needed-products`)).json(), [
    { slug: 'example_gigbag.htm' },
    { slug: 'example_strings_10_46.htm' },
  ]);

  await post('/raw', { kind: 'product', key: 'example_gigbag.htm', html: fixture('product.html') });
  assert.deepEqual(await (await fetch(`${INBOX}/needed-products`)).json(), [{ slug: 'example_strings_10_46.htm' }]);

  const done = await (await post('/done')).json();
  assert.equal(done.meta.orders, 2);
  assert.equal(done.stats.entries, 1);
  assert.deepEqual(done.stats.withoutEntry, ['90000001']);

  const data = await fsp.readFile(path.join(outputDir, 'data', 'orders.json'), 'utf8');
  assert.ok(data.includes('Example Gigbag'));
  assert.ok(!data.includes('Example Customer'), 'personal data reached the dataset');
  assert.ok(fs.existsSync(path.join(outputDir, 'report', 'index.html')));
});

test('the inbox refuses a page it cannot read', async (t) => {
  const outputDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'thomann-inbox-'));
  const child = await startInbox(outputDir);
  t.after(() => child.kill());

  const response = await post('/raw', { kind: 'nonsense', key: 'x', html: '' });
  assert.equal(response.status, 400);
});
