import { parseDocument, text, attr } from './dom.js';
import { parseEuro, parseGermanDate, parseMoney, parseQuantity, roundCents } from './amounts.js';

/**
 * Read one "Auftrag ansehen" page into an order with its articles.
 *
 * Only shopping facts are read. The page also shows the customer's name,
 * address, customer number, invoice and tracking numbers; those are deliberately
 * left out of the record (see PERSONAL_MARKERS in test/entry.test.js).
 *
 * @returns {{
 *   id: string, kind: 'order'|'credit', currency: 'EUR'|'DEM', number: string, date: string|null, status: string,
 *   invoice: string|null, statusDetail: string|null, paymentMethod: string|null, total: number|null,
 *   itemsTotal: number|null, shipping: number|null,
 *   items: Array<{
 *     articleNo: string, name: string, qty: number, unitPrice: number|null, free: boolean,
 *     lineTotal: number|null, slug: string|null, image: string|null,
 *     description: string, availability: string
 *   }>
 * }}
 */
export function parseOrderEntry(html, { id }) {
  const doc = parseDocument(html);
  const items = [...doc.querySelectorAll('.mythomann-order-articles .article')].map(parseArticle);
  const payment = parseMoney(cellByHeader(doc, 'Betrag'));
  const total = payment.value;
  const itemsTotal = roundCents(items.reduce((sum, item) => sum + (item.lineTotal || 0), 0));

  return {
    id,
    kind: kindOf(doc),
    // Marks, for the years before the euro; the amounts are as the page wrote them.
    currency: payment.currency,
    number: valueOfLabel(doc, 'Auftrag Nr.'),
    date: parseGermanDate(text(doc.querySelector('h1'))),
    // The invoice PDF the page offers next to "Rechnung herunterladen".
    invoice: invoiceOf(doc),
    status: text(doc.querySelector('.mythomann-order-status__title-h4')),
    statusDetail: text(doc.querySelector('.mythomann-order-status .fx-text--no-margin')) || null,
    paymentMethod: cellByHeader(doc, 'Zahlungsart'),
    total,
    itemsTotal,
    // A page can list lines that were not charged (included in the price, or
    // paid in an earlier order); postage is never negative because of that.
    shipping: total === null ? null : Math.max(0, roundCents(total - itemsTotal)),
    items,
  };
}

/**
 * A credit note is not an order: its page says "Gutschrift" in the headline and
 * in "Auftragsart", and its amounts are money coming back, not money spent.
 */
function kindOf(doc) {
  const headlines = [text(doc.querySelector('h1')), valueOfLabel(doc, 'Auftragsart')];
  return headlines.some((value) => /gutschrift/i.test(value)) ? 'credit' : 'order';
}

function invoiceOf(doc) {
  for (const link of doc.querySelectorAll('a[href]')) {
    const href = attr(link, 'href');
    if (href && /\.pdf$/i.test(href.split('?')[0])) return href.split('?')[0].split('/').pop();
  }
  return null;
}

function parseArticle(article) {
  const details = articleDetails(article);
  const image = article.querySelector('img.article__image');
  const link = article.querySelector('a.article__image-wrapper');
  const qty = parseQuantity(text(article.querySelector('.article__amount-text')));
  const unitPrice = parseEuro(details['Einzelpreis']);
  const described = attr(image, 'title') || attr(image, 'alt') || '';
  const named = text(article.querySelector('.article__name')).trim();
  // A follow-up delivery has no article name; the page writes the reason instead.
  const name = named || noteOf(described);
  // "ist bereits bezahlt und wird kostenlos nachgeliefert" — the money left the
  // account in an earlier order, so this line costs nothing here.
  const free = /bereits bezahlt|kostenlos nachgeliefert/i.test(`${named} ${described}`);

  return {
    articleNo: details['Artikelnr.'] || '',
    name,
    qty,
    unitPrice,
    free,
    lineTotal: free ? 0 : (parseEuro(details['Summe']) ?? (unitPrice === null ? null : roundCents(unitPrice * qty))),
    slug: slugOf(attr(link, 'href')),
    image: attr(image, 'src'),
    description: described,
    availability: text(article.querySelector('.article__status')),
  };
}

/** "002.00 Fostex … ist bereits bezahlt" — the number is a position, not a name. */
function noteOf(described) {
  return String(described).replace(/^\d+[.,]\d+\s*/, '').trim();
}

function articleDetails(article) {
  const details = {};
  for (const detail of article.querySelectorAll('.article__detail')) {
    const title = text(detail.querySelector('.article__title'));
    const value = text(detail.querySelector('.article__value'));
    if (title && value) details[title] = value;
  }
  return details;
}

/** The order header is a grid of label/value column pairs. */
function valueOfLabel(doc, label) {
  const cells = [...doc.querySelectorAll('.mythomann-order-details .fx-grid > div')];
  const index = cells.findIndex((cell) => text(cell) === label);
  return index === -1 ? '' : text(cells[index + 1]);
}

function cellByHeader(doc, header) {
  for (const row of doc.querySelectorAll('.mythomann-order-payment__table-row')) {
    const name = text(row.querySelector('.mythomann-order-payment__table-cell-header'));
    if (name === header) return text(row.querySelector('.mythomann-order-payment__table-cell'));
  }
  return null;
}

/** "thomann_gigbag_egitarre.htm" -> "thomann_gigbag_egitarre.htm" (relative slug). */
function slugOf(href) {
  if (!href || !/\.htm$/.test(href)) return null;
  return href.split('?')[0];
}
