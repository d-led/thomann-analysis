import { parseDocument, text, attr } from './dom.js';
import { parseEuro, parseGermanDate } from './amounts.js';

/**
 * Read one page of "Meine Bestellungen".
 *
 * A teaser shows the order's number, date, total, status and the first few
 * article pictures — no per-article prices. Detail pages carry those; this parse
 * exists so a partially harvested order still shows up in the report.
 *
 * @returns {{orders: Array<{
 *   id: string, number: string, date: string|null, total: number|null,
 *   status: string, statusDetail: string|null, itemNames: string[]
 * }>, maxPage: number|null}}
 */
export function parseOrderList(html) {
  const doc = parseDocument(html);
  const orders = [...doc.querySelectorAll('.mythomann-order-teaser')].map(parseTeaser).filter(Boolean);
  return { orders, maxPage: parseMaxPage(doc) };
}

function parseTeaser(teaser) {
  const details = detailPairs(teaser);
  const id = orderId(attr(teaser.querySelector('a.js-order-details-link'), 'href'));
  if (!id) return null;

  const statusNode = teaser.querySelector('.status');
  return {
    id,
    number: details['Auftrag Nr.'] || '',
    date: parseGermanDate(details['Bestellung vom']),
    total: parseEuro(details['Summe']),
    status: statusNode ? text(statusNode) : '',
    statusDetail: attr(statusNode, 'title'),
    itemNames: [...teaser.querySelectorAll('.mythomann-order-teaser__item-image')].map((image) => attr(image, 'alt')).filter(Boolean),
  };
}

function detailPairs(teaser) {
  const pairs = {};
  for (const detail of teaser.querySelectorAll('.mythomann-order-teaser__detail')) {
    const title = text(detail.querySelector('.mythomann-order-teaser__detail-title'));
    const value = text(detail.querySelector('.mythomann-order-teaser__detail-value'));
    if (title) pairs[title] = value;
  }
  return pairs;
}

function orderId(href) {
  const match = /[?&]id=(\d+)/.exec(href || '');
  return match ? match[1] : null;
}

/** The page links carry the last page beside the next few; "…" has no number. */
function parseMaxPage(doc) {
  const pages = [...doc.querySelectorAll('a[href*="orderlist.html?pg="]')]
    .map((link) => /[?&]pg=(\d+)/.exec(attr(link, 'href') || ''))
    .filter(Boolean)
    .map((match) => Number.parseInt(match[1], 10));
  return pages.length ? Math.max(...pages) : null;
}
