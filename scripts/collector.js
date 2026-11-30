/* A local inbox for a capture taken in a tab you are already logged into.
 *
 *   1. npm run collect          (starts the inbox on 127.0.0.1)
 *   2. open http://127.0.0.1:8787 and copy the snippet
 *   3. paste it into the console of the Thomann orders tab
 *
 * The snippet only hands pages over; parsing, ingesting and building all happen
 * here, so the page holds no logic of ours and nothing leaves the machine.
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { COLLECTOR, DATA_DIR, IMAGES_DIR, INVOICES_DIR, PICTURE_POLITE, RAW_DIR, REPORT_DIR } from '../src/config.js';
import fs from 'node:fs/promises';
import { ensureDir, listFiles, readText, writeJson } from '../src/fsx.js';
import { writeRaw, KINDS, listRaw, safeKey } from '../src/raw.js';
import { neededCategoryPages, neededEntryIds, neededProducts } from '../src/plan.js';
import { ingestRaw } from '../src/ingest.js';
import { build } from '../src/build.js';
import { createClient } from '../src/client.js';
import { createFileCache } from '../src/cache.js';
import { fetchPictures } from '../src/images.js';
import { nodeRequest } from '../src/request.js';
import { log, warn } from '../src/log.js';

const pictureCache = createFileCache(IMAGES_DIR, { encoding: null });
const pictureClient = createClient({
  request: nodeRequest(),
  cache: pictureCache,
  polite: PICTURE_POLITE,
  rememberMissing: false,
});

const here = path.dirname(fileURLToPath(import.meta.url));
const snippetPath = path.join(here, 'capture-in-tab.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function send(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, { ...CORS, 'Content-Type': type, 'Cache-Control': 'no-store' });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function counts() {
  const [list, entry, product, category] = await Promise.all(KINDS.map((kind) => listFiles(path.join(RAW_DIR, kind), '.html')));
  return { list: list.length, entry: entry.length, product: product.length, category: category.length };
}

async function ingestAndBuild() {
  const { orders, products, problems, stats } = await ingestRaw(RAW_DIR);
  await writeJson(path.join(DATA_DIR, 'orders.json'), orders);
  await writeJson(path.join(DATA_DIR, 'products.json'), products);
  for (const problem of problems) warn(`skipped — ${problem}`);

  const pictures = await fetchPictures({
    client: pictureClient,
    cache: pictureCache,
    items: orders.flatMap((order) => order.items || []),
    log: warn,
  });
  if (pictures.fetched) log(`pictures: ${pictures.fetched} fetched`);

  const { meta, pictures: inReport, pages } = await build({
    dataDir: DATA_DIR,
    reportDir: REPORT_DIR,
    imageDir: IMAGES_DIR,
  });
  log(`report rebuilt: ${meta.orders} orders · ${meta.purchases} article lines · ${meta.spend.toFixed(2)} €`);
  log(`pictures in the report: ${inReport.copied}${inReport.missing ? `, ${inReport.missing} not harvested` : ''}`);
  log(`order documents written: ${pages.written}`);
  return { meta, stats, problems, pictures };
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${COLLECTOR.host}:${COLLECTOR.port}`);

  if (request.method === 'OPTIONS') return send(response, 204, '');

  try {
    if (request.method === 'GET' && url.pathname === '/') {
      const page = await readText(path.join(here, 'collector.html'));
      return send(response, 200, page, 'text/html; charset=utf-8');
    }
    if (request.method === 'GET' && url.pathname === '/capture.js') {
      return send(response, 200, await readText(snippetPath), 'text/javascript; charset=utf-8');
    }
    if (request.method === 'GET' && url.pathname === '/status') {
      return send(response, 200, await counts());
    }
    if (request.method === 'GET' && url.pathname === '/needed-entries') {
      return send(response, 200, await neededEntryIds(RAW_DIR));
    }
    if (request.method === 'GET' && url.pathname === '/needed-products') {
      return send(response, 200, await neededProducts(RAW_DIR));
    }
    if (request.method === 'GET' && url.pathname === '/needed-categories') {
      return send(response, 200, await neededCategoryPages(RAW_DIR));
    }
    if (request.method === 'GET' && url.pathname === '/needed-invoices') {
      return send(response, 200, await neededInvoices(RAW_DIR, INVOICES_DIR));
    }
    if (request.method === 'POST' && url.pathname === '/invoice') {
      const payload = JSON.parse(await readBody(request));
      if (!/^[\w.-]+\.pdf$/i.test(payload.invoice || '') || typeof payload.base64 !== 'string') {
        return send(response, 400, { error: 'expected {invoice, base64}' });
      }
      const target = path.join(INVOICES_DIR, 'invoice', safeKey(payload.invoice));
      await ensureDir(path.dirname(target));
      const bytes = Buffer.from(payload.base64, 'base64');
      await fs.writeFile(target, bytes);
      return send(response, 200, { stored: payload.invoice, bytes: bytes.length });
    }
    if (request.method === 'POST' && url.pathname === '/raw') {
      const payload = JSON.parse(await readBody(request));
      if (!KINDS.includes(payload.kind) || !payload.key || typeof payload.html !== 'string') {
        return send(response, 400, { error: 'expected {kind, key, html}' });
      }
      await writeRaw(RAW_DIR, payload.kind, payload.key, payload.html);
      return send(response, 200, { stored: `${payload.kind}/${payload.key}`, bytes: payload.html.length });
    }
    if (request.method === 'POST' && url.pathname === '/done') {
      const result = await ingestAndBuild();
      return send(response, 200, result);
    }
    return send(response, 404, { error: `no route ${request.method} ${url.pathname}` });
  } catch (error) {
    warn(`${request.method} ${url.pathname} — ${error.message}`);
    return send(response, 500, { error: error.message });
  }
});

/**
 * The invoice PDFs of the orders already stored. The order page names its own
 * invoice file, so nothing has to be guessed and nothing is fetched twice.
 */
async function neededInvoices(rawDir, invoiceDir) {
  const cache = createFileCache(invoiceDir, { encoding: null });
  const wanted = [];
  for (const { key, html } of await listRaw(rawDir, 'entry')) {
    const match = /mythomann_invoice_[\w.-]+\.pdf/i.exec(html);
    if (!match) continue;
    const invoice = match[0];
    if (await cache.has(`invoice/${safeKey(invoice)}`)) continue;
    wanted.push({ id: key, invoice });
  }
  return wanted;
}

server.listen(COLLECTOR.port, COLLECTOR.host, () => {
  log(`inbox listening on http://${COLLECTOR.host}:${COLLECTOR.port}`);
  log(`open it for the snippet, then paste the snippet into your Thomann orders tab`);
});
