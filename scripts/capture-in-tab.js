/* Paste this whole file into the console of a Thomann tab you are logged into
 * (https://www.thomann.de/de/mythomann_orderlist.html), with `npm run collect`
 * running in a terminal. It hands every order page and product page to the local
 * inbox, which then builds output/report/. Re-running it is cheap: the inbox
 * only asks for pages it does not already have.
 *
 * Nothing is scraped from the page's DOM and no click is simulated — the tab's
 * own session fetches the same pages you would open by hand, one at a time.
 */
(async function captureThomannOrders() {
  const INBOX = 'http://127.0.0.1:8787';
  const PAUSE_MS = 900;          // one page at a time, like a person clicking
  const MAX_ATTEMPTS = 4;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  if (!location.hostname.endsWith('thomann.de')) {
    console.warn('Run this in a thomann.de tab.');
    return;
  }

  async function get(path) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const response = await fetch(location.origin + path, { credentials: 'include' });
      if (response.ok) return response.text();
      if (response.status === 429 || response.status === 503) {
        const seconds = Number(response.headers.get('Retry-After') || 30);
        const wait = Math.min(Math.max(seconds, 5) * 1000, 90000);
        console.warn(`${path} answered ${response.status}; waiting ${wait / 1000}s`);
        await sleep(wait);
        continue;
      }
      throw new Error(`${path} answered ${response.status}`);
    }
    throw new Error(`${path} kept failing — stopping`);
  }

  async function hand(kind, key, path) {
    let html = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const response = await fetch(location.origin + path, { credentials: 'include' });
      html = await response.text();
      if (response.ok) break;
      if (response.status === 429 || response.status === 503) {
        const seconds = Number(response.headers.get('Retry-After') || 30);
        await sleep(Math.min(Math.max(seconds, 5) * 1000, 90000));
        continue;
      }
      // A discontinued article answers 404. Keep the page anyway, so the next
      // run does not ask for it again; it simply carries no category.
      console.warn(`${path} answered ${response.status} — remembered as missing`);
      break;
    }
    if (html === null) throw new Error(`${path} kept failing — stopping`);

    const stored = await fetch(`${INBOX}/raw`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ kind, key, html }),
    });
    if (!stored.ok) throw new Error(`inbox refused ${kind}/${key}: ${stored.status}`);
  }

  /** A PDF comes back as bytes; the inbox wants them base64-encoded. */
  async function handInvoice(invoice) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const response = await fetch(location.origin + '/de/' + invoice, { credentials: 'include' });
      if (response.ok) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = '';
        for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
        const stored = await fetch(`${INBOX}/invoice`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ invoice, base64: btoa(binary) }),
        });
        if (!stored.ok) throw new Error(`inbox refused ${invoice}: ${stored.status}`);
        return bytes.length;
      }
      if (response.status === 429 || response.status === 503) {
        const seconds = Number(response.headers.get('Retry-After') || 30);
        await sleep(Math.min(Math.max(seconds, 5) * 1000, 90000));
        continue;
      }
      console.warn(`${invoice} answered ${response.status}`);
      return 0;
    }
    return 0;
  }

  try {
    let page = 1;
    const seen = new Set();
    for (;;) {
      const html = await get(`/de/mythomann_orderlist.html?pg=${page}`);
      const ids = [...new Set([...html.matchAll(/mythomann_orderentry\.html\?id=(\d+)/g)].map((m) => m[1]))];
      const fresh = ids.filter((id) => !seen.has(id));
      console.log(`order list page ${page}: ${ids.length} orders, ${fresh.length} new`);
      if (!ids.length || !fresh.length) break;
      const stored = await fetch(`${INBOX}/raw`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ kind: 'list', key: `pg-${String(page).padStart(4, '0')}`, html }),
      });
      if (!stored.ok) throw new Error(`inbox refused list page ${page}`);
      ids.forEach((id) => seen.add(id));
      page += 1;
      if (page > 500) break;
      await sleep(PAUSE_MS);
    }
    console.log(`${seen.size} orders known`);

    const entries = await (await fetch(`${INBOX}/needed-entries`)).json();
    console.log(`${entries.length} order pages still to fetch`);
    for (let index = 0; index < entries.length; index += 1) {
      await hand('entry', entries[index], `/de/mythomann_orderentry.html?id=${entries[index]}`);
      if (index % 10 === 9) console.log(`${index + 1}/${entries.length} order pages`);
      await sleep(PAUSE_MS);
    }

    const products = await (await fetch(`${INBOX}/needed-products`)).json();
    console.log(`${products.length} product pages still to fetch (categories and brands)`);
    for (let index = 0; index < products.length; index += 1) {
      await hand('product', products[index].slug, `/de/${products[index].slug}`);
      if (index % 20 === 19) console.log(`${index + 1}/${products.length} product pages`);
      await sleep(PAUSE_MS);
    }

    // A discontinued article names the category page it used to live on; that
    // page's breadcrumb is its place in the taxonomy.
    const categories = await (await fetch(`${INBOX}/needed-categories`)).json();
    console.log(`${categories.length} category pages still to fetch`);
    for (let index = 0; index < categories.length; index += 1) {
      await hand('category', categories[index].slug, `/de/${categories[index].slug}`);
      await sleep(PAUSE_MS);
    }

    const invoices = await (await fetch(`${INBOX}/needed-invoices`)).json();
    console.log(`${invoices.length} invoice PDFs still to fetch`);
    for (let index = 0; index < invoices.length; index += 1) {
      await handInvoice(invoices[index].invoice);
      if (index % 10 === 9) console.log(`${index + 1}/${invoices.length} invoices`);
      await sleep(PAUSE_MS);
    }

    const done = await fetch(`${INBOX}/done`, { method: 'POST' });
    const result = await done.json();
    console.log('report ready — open output/report/index.html', result.meta);
    console.log(`order pages: ${result.stats.entries}, product pages: ${result.stats.products}`);
  } catch (error) {
    console.error('capture stopped:', error.message);
    console.error('Nothing is lost: re-paste the snippet to continue where it stopped.');
  }
})();
