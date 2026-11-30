import { invoicePath } from './config.js';
import { safeKey } from './raw.js';

/** An order's invoice, cached under the file name the order page itself gave. */
export function invoiceKey(order) {
  return order.invoice ? `invoice/${safeKey(order.invoice)}` : null;
}

/**
 * Bring the invoice PDFs into the cache, politely, one at a time.
 *
 * An invoice carries the customer's address, so it is kept under `output/` and
 * copies into the report — a folder that is gitignored with everything else.
 *
 * @returns {Promise<{fetched: number, missing: string[]}>}
 */
export async function fetchInvoices({ client, cache, orders, log = () => {} }) {
  const missing = [];
  let fetched = 0;

  for (const order of orders) {
    const key = invoiceKey(order);
    if (!key) {
      missing.push(order.number || order.id);
      continue;
    }
    if (await cache.has(key)) continue;
    try {
      await client.get(key, invoicePath(order.invoice));
      fetched += 1;
    } catch (error) {
      missing.push(order.number || order.id);
      log(`invoice ${order.invoice} — ${error.message}`);
    }
  }
  return { fetched, missing };
}
