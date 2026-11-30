import path from 'node:path';

import { IMAGES_DIR, POLITE, PICTURE_POLITE, RAW_DIR, SITE, orderEntryPath, orderListPath, productPath } from './config.js';
import { createFileCache } from './cache.js';
import { createClient } from './client.js';
import { fetchPictures } from './images.js';
import { log, warn } from './log.js';
import { neededCategoryPages, neededEntryIds, neededProducts } from './plan.js';
import { playwrightRequest } from './request.js';
import { listRaw } from './raw.js';
import { parseOrderEntry } from './parse/order-entry.js';

const LOGIN_TIMEOUT_MS = 10 * 60_000;
const MAX_PAGES = 500;

/**
 * The standalone route: open a browser, wait for the user to log in, then fetch
 * only the pages the cache does not have.
 *
 * @param argv flags after the command: --connect <cdp-url>, --limit <n>,
 *        --no-pictures, --profile <dir>
 */
export async function harvest(argv = []) {
  const flags = parseFlags(argv);
  const { chromium } = await loadPlaywright();

  const session = flags.connect
    ? await attach(chromium, flags.connect)
    : await launch(chromium, flags.profile);

  try {
    await waitForOrders(session.page);
    const pages = createClient({ request: playwrightRequest(session.context), cache: createFileCache(RAW_DIR), polite: POLITE });
    const pictures = createClient({
      request: playwrightRequest(session.context),
      cache: createFileCache(IMAGES_DIR, { encoding: null }),
      polite: PICTURE_POLITE,
      rememberMissing: false,
    });

    const ids = await harvestLists(pages);
    log(`${ids.size} orders known`);

    const entries = (await neededEntryIds(RAW_DIR)).slice(0, flags.limit || undefined);
    log(`${entries.length} order pages to fetch`);
    for (const [index, id] of entries.entries()) {
      await pages.get(`entry/${id}.html`, SITE + orderEntryPath(id));
      if ((index + 1) % 10 === 0 || index === entries.length - 1) log(`${index + 1}/${entries.length} order pages`);
    }

    const products = await neededProducts(RAW_DIR);
    log(`${products.length} product pages to fetch (categories and brands)`);
    for (const [index, product] of products.entries()) {
      await pages.get(`product/${product.slug}.html`, SITE + productPath(product.slug));
      if ((index + 1) % 20 === 0 || index === products.length - 1) log(`${index + 1}/${products.length} product pages`);
    }

    const categories = await neededCategoryPages(RAW_DIR);
    log(`${categories.length} category pages to fetch (where discontinued articles used to live)`);
    for (const category of categories) {
      await pages.get(`category/${category.slug}.html`, SITE + productPath(category.slug));
    }

    if (!flags.noPictures) {
      const items = [];
      for (const stored of await listRaw(RAW_DIR, 'entry')) {
        items.push(...parseOrderEntry(stored.html, { id: stored.key }).items);
      }
      const fetched = await fetchPictures({ client: pictures, cache: createFileCache(IMAGES_DIR, { encoding: null }), items, log: warn });
      log(`pictures: ${fetched.fetched} fetched${fetched.missing.length ? `, ${fetched.missing.length} not available` : ''}`);
    }

    log(`requests made: ${pages.stats().requests} pages, ${pages.stats().hits} answered from the cache`);
  } finally {
    if (!flags.connect) await session.context.close();
  }
}

async function harvestLists(pages) {
  const seen = new Set();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const html = await pages.get(`list/pg-${String(page).padStart(4, '0')}.html`, SITE + orderListPath(page));
    const ids = [...new Set([...html.matchAll(/mythomann_orderentry\.html\?id=(\d+)/g)].map((match) => match[1]))];
    const fresh = ids.filter((id) => !seen.has(id));
    if (!ids.length || !fresh.length) return seen;
    ids.forEach((id) => seen.add(id));
  }
  throw new Error(`stopped after ${MAX_PAGES} order list pages`);
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    throw new Error(
      'harvest needs Playwright: `npm install --no-save playwright && npx playwright install chromium`\n' +
        'or use the tab you already have open: `npm run collect`, then paste the snippet (see README).',
    );
  }
}

async function launch(chromium, profile) {
  const context = await chromium.launchPersistentContext(profile || path.join(process.cwd(), '.chrome-profile'), {
    headless: false,
    viewport: { width: 1280, height: 900 },
  });
  const page = context.pages()[0] || (await context.newPage());
  return { context, page };
}

async function attach(chromium, url) {
  const browser = await chromium.connectOverCDP(url);
  const context = browser.contexts()[0] || (await browser.newContext());
  const page = context.pages()[0] || (await context.newPage());
  return { context, page };
}

async function waitForOrders(page) {
  await page.goto(SITE + '/de/mythomann_orderlist.html', { waitUntil: 'domcontentloaded' });
  log('waiting for the order list — log in (and finish 2FA) in the browser window');
  const deadline = Date.now() + LOGIN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await page.locator('.mythomann-order-teaser').count()) return;
    await page.waitForTimeout(2000);
  }
  throw new Error('no orders appeared; is the account logged in?');
}

function parseFlags(argv) {
  const flags = { connect: null, limit: 0, noPictures: false, profile: null };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--connect') flags.connect = argv[++index];
    else if (flag === '--limit') flags.limit = Number(argv[++index]);
    else if (flag === '--profile') flags.profile = argv[++index];
    else if (flag === '--no-pictures') flags.noPictures = true;
    else throw new Error(`unknown option ${flag}`);
  }
  return flags;
}
