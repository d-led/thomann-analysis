import { money, marks, count, escape, shorten, DOCUMENT_STYLE } from './html.js';

/**
 * One article as a document of our own making: what it is, what it costs today,
 * and every time it was bought — the offline copy of a product page.
 *
 * The shop's page is read, never replayed. Its picture is shown from the local
 * copy the harvest made, so the document reads with the network switched off.
 *
 * The article's own page is not always there: an article known from the orders
 * alone still gets a document — what was bought, when, for how much — saying
 * plainly that the shop's page has not been read yet.
 *
 * @param product the harvested product (title, brand, categories, description,
 *        price, retired), or null when its page has not been read
 * @param purchases every line of this article, newest first
 */
export function articleDocument(product, purchases, { generatedAt = '' } = {}) {
  const known = Boolean(product);
  const slug = (product && product.slug) || purchases[0]?.slug || '';
  const title = (product && product.title) || purchases[0]?.name || slug;
  const kept = purchases.filter((purchase) => purchase.kind !== 'credit');
  const givenBack = purchases.filter((purchase) => purchase.kind === 'credit');
  const pieces = kept.reduce((sum, purchase) => sum + (purchase.qty || 0), 0);
  const paid = kept.reduce((sum, purchase) => sum + (purchase.lineTotal || 0), 0);
  const returned = givenBack.reduce((sum, purchase) => sum + (purchase.lineTotal || 0), 0);
  const dearest = kept.reduce((best, purchase) => Math.max(best, purchase.unitPrice || 0), 0);
  const shopState = !known ? null : (product.retired ? 'no longer sold'
    : 'on sale' + (product.price !== null && product.price !== undefined ? ' at ' + money(product.price) : ''));
  const meta = [
    known ? product.brand : purchases[0]?.brand,
    known ? (product.path || product.categories?.join(' > ')) : purchases[0]?.path,
    shopState,
  ].filter(Boolean).join(' · ');
  const picture = purchases.find((purchase) => purchase.imageLocal)?.imageLocal;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${DOCUMENT_STYLE}</style>
</head>
<body>
<a class="back" href="../index.html">&larr; back to the report</a>
<h1>${escape(title)}</h1>
<p class="meta">${escape(meta)}</p>
${picture ? `<img class="picture" src="../${escape(picture)}" alt="" loading="lazy">` : ''}
${(known && product.description) || purchases[0]?.description
  ? `<p>${escape((known && product.description) || purchases[0].description)}</p>`
  : '<p class="sub">No description was harvested for this article.</p>'}
<table>
  <thead>
    <tr>
      <th>Date</th>
      <th>Order</th>
      <th class="num">Pieces</th>
      <th class="num">Unit</th>
      <th class="num">Paid</th>
    </tr>
  </thead>
  <tbody>
${purchases.map(purchaseRow).join('\n')}
  </tbody>
  <tfoot>
    <tr><td colspan="2">Bought</td><td class="num">${count(pieces)}</td><td class="num"></td><td class="num">${money(paid)}</td></tr>
    ${returned > 0 ? `<tr><td colspan="4">Returned</td><td class="num">${money(returned)}</td></tr>` : ''}
    <tr><td colspan="4">Dearest piece</td><td class="num">${money(dearest)}</td></tr>
  </tfoot>
</table>
<p class="note">
  ${lines(purchases)} in ${orders(purchases)}${generatedAt ? ', harvested on ' + escape(generatedAt.slice(0, 10)) : ''}.
  ${!known ? 'Its own page has not been harvested yet, so what the shop says about it today is unknown.' : ''}
  ${(known && product.retired)
    ? 'The shop no longer sells it, so there is nothing to link to.'
    : (slug ? `The shop's page is <a href="https://www.thomann.de/de/${escape(slug)}">thomann.de/de/${escape(slug)}</a>.` : '')}
  ${known ? `The page as the shop served it stays in <code>output/raw/product/${escape(slug)}.html</code>.` : ''}
</p>
</body>
</html>
`;
}

/** "1 article line" / "3 article lines" — a document is read, so it says it properly. */
function lines(purchases) {
  const total = purchases.length;
  return count(total) + (total === 1 ? ' article line' : ' article lines');
}

function orders(purchases) {
  const total = new Set(purchases.map((purchase) => purchase.orderId)).size;
  return count(total) + (total === 1 ? ' order' : ' orders');
}

function purchaseRow(purchase) {
  const order = `<a href="./order-${escape(purchase.orderId)}.html">${escape(purchase.orderNumber || purchase.orderId)}</a>`;

  return `    <tr>
      <td>${escape(purchase.date || '—')}</td>
      <td>${order}${purchase.kind === 'credit' ? ' <span class="sub">came back</span>' : ''}</td>
      <td class="num">${count(purchase.qty)}</td>
      <td class="num">${money(purchase.unitPrice)}${purchase.originalUnitPrice === undefined ? '' : `<div class="sub">${marks(purchase.originalUnitPrice)}</div>`}</td>
      <td class="num">${money(purchase.lineTotal)}${purchase.originalLineTotal === undefined ? '' : `<div class="sub">${marks(purchase.originalLineTotal)}</div>`}</td>
    </tr>`;
}
