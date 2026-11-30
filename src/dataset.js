import { roundCents, toEuro } from './parse/amounts.js';
import { brandFromTitle } from './brands.js';

/**
 * The one dataset the report reads: orders with their articles, and the same
 * articles again as flat purchase rows the search and the aggregates work on.
 *
 * A product page supplies the category path and the brand, so an article whose
 * page was never fetched simply has no categories — it still counts.
 */
export function buildDataset({ orders, products, generatedAt }) {
  const bySlug = new Map((products || []).map((product) => [product.slug, product]));
  const knownBrands = [...new Set((products || []).map((product) => product.brand).filter(Boolean))];
  const purchases = [];

  const reportOrders = orders.map((order) => {
    // Everything is kept in euro so the sums add up across the years; an order
    // written in marks also keeps what the page said.
    const currency = order.currency === 'DEM' ? 'DEM' : 'EUR';
    const inEuro = (value) => toEuro(value ?? null, currency);
    return {
      id: order.id,
      kind: order.kind === 'credit' ? 'credit' : 'order',
      currency,
      number: order.number || '',
      date: order.date || null,
      status: order.status || '',
      statusDetail: order.statusDetail || null,
      invoice: order.invoice || null,
      paymentMethod: order.paymentMethod || null,
      total: inEuro(order.total),
      itemsTotal: inEuro(order.itemsTotal),
      // Lines the order charged nothing for, though the page still prices them.
      included: order.total !== null && order.itemsTotal !== null && order.itemsTotal > order.total
        ? inEuro(roundCents(order.itemsTotal - order.total))
        : 0,
      shipping: inEuro(order.shipping),
      ...(currency === 'DEM'
        ? { originalTotal: order.total ?? null, originalItemsTotal: order.itemsTotal ?? null, originalShipping: order.shipping ?? null }
        : {}),
      complete: Boolean(order.complete),
      items: itemsOf(order).map((item) => toReportItem(item, bySlug, order, purchases, knownBrands)),
    };
  });

  return {
    meta: describe(reportOrders, purchases, generatedAt),
    orders: reportOrders,
    purchases,
  };
}

function toReportItem(item, bySlug, order, purchases, knownBrands = []) {
  const product = item.slug ? bySlug.get(item.slug) : null;
  const categories = product ? product.categories : [];
  // A retired article's page carries no brand; its title still does.
  const brand = (product && product.brand) || (product ? brandFromTitle(product.title || item.name, knownBrands) : null);
  const currency = order.currency === 'DEM' ? 'DEM' : 'EUR';
  const purchase = {
    orderId: order.id,
    orderNumber: order.number || '',
    // 'credit' lines are money coming back, not money spent.
    kind: order.kind === 'credit' ? 'credit' : 'order',
    currency,
    date: order.date || null,
    articleNo: item.articleNo || '',
    name: item.name || '',
    qty: item.qty ?? 1,
    unitPrice: toEuro(item.unitPrice ?? null, currency),
    free: Boolean(item.free),
    lineTotal: toEuro(item.lineTotal ?? null, currency),
    ...(currency === 'DEM'
      ? { originalUnitPrice: item.unitPrice ?? null, originalLineTotal: item.lineTotal ?? null }
      : {}),
    // Money given back for this line, once the harvest has a credit note to match it to.
    returned: item.returned ?? null,
    slug: item.slug || null,
    image: item.image || (product && product.image) || null,
    imageLocal: null,
    brand,
    categories,
    path: categories.join(' > '),
    description: (product && product.description) || item.description || '',
    priceNow: product ? product.price ?? null : null,
    // Three states: null means the article's page was never read, which is not
    // the same as the shop having taken it down.
    live: product ? !product.retired : null,
    retired: Boolean(product && product.retired),
    priced: item.lineTotal !== null && item.lineTotal !== undefined,
  };
  purchases.push(purchase);
  return purchase;
}

/**
 * An order read only from the list page shows article names but no prices; it
 * still becomes purchase rows, so it is searchable and countable, and says of
 * itself that its amounts are unknown.
 */
function itemsOf(order) {
  const items = order.items && order.items.length
    ? order.items
    : (order.itemNames || []).map((name) => ({ name, qty: 1, unitPrice: null, lineTotal: null }));
  // A credit note without article lines still moved money; one row keeps the sum honest.
  if (!items.length && order.kind === 'credit' && order.total !== null && order.total !== undefined) {
    return [{ name: 'credit note', qty: 1, unitPrice: order.total, lineTotal: order.total }];
  }
  return items;
}

function describe(orders, purchases, generatedAt) {
  const dates = orders.map((order) => order.date).filter(Boolean).sort();
  const isReturn = (purchase) => purchase.kind === 'credit';
  const bought = purchases.filter((purchase) => !isReturn(purchase));
  const sum = (rows) => rows.reduce((total, row) => total + (row.lineTotal || 0), 0);
  const counted = orders.filter((order) => order.kind !== 'credit');

  return {
    generatedAt,
    orders: counted.length,
    creditNotes: orders.length - counted.length,
    completeOrders: orders.filter((order) => order.complete).length,
    purchases: bought.length,
    items: bought.reduce((total, purchase) => total + purchase.qty, 0),
    spend: roundCents(sum(bought)),
    returned: roundCents(sum(purchases.filter(isReturn))),
    products: new Set(bought.map((purchase) => purchase.slug || purchase.name)).size,
    unpriced: bought.filter((purchase) => !purchase.priced).length,
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
  };
}
