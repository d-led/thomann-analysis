import { parseDocument, text, attr } from './dom.js';
import { breadcrumbStages } from './breadcrumb.js';
import { parseEuro } from './amounts.js';

/**
 * Read a product page's breadcrumb, which is Thomann's own taxonomy:
 *
 *   Alle Kategorien > Gitarren und Bässe > Gitarren Zubehör >
 *   Taschen, Koffer & Cases > Taschen für E-Gitarren > Thomann > E-Guitar Gigbag Eco
 *
 * The last stage is the article itself, the one before it is the manufacturer's
 * category, and everything before that is the category path.
 *
 * A discontinued article answers "no longer in range" and names the category
 * page it used to live on. That page is kept as `categorySlug`, so ingest can
 * read its breadcrumb and give the article a proper place in the taxonomy.
 *
 * @returns {{slug: string, title: string, brand: string|null, categories: string[],
 *            categorySlug: string|null, retired: boolean, live: boolean,
 *            description: string, image: string|null, price: number|null}}
 */
export function parseProduct(html, { slug }) {
  const doc = parseDocument(html);
  const stages = breadcrumbStages(doc);
  const notFound = doc.querySelector('.article-not-found-header');

  if (notFound) {
    const hint = categoryHint(notFound);
    return {
      slug,
      // The headline is the whole sentence "… the product <strong>X</strong> is
      // no longer in range"; the article's name is the strong part.
      title: text(notFound.querySelector('.title__headline strong')) ||
        text(doc.querySelector('title')) ||
        stages[0] || '',
      brand: null,
      categories: hint.name ? [hint.name] : [],
      categorySlug: hint.slug,
      retired: true,
      live: false,
      description: '',
      image: null,
      price: null,
    };
  }

  const article = stages.length ? stages[stages.length - 1] : '';
  const brand = stages.length >= 2 ? stages[stages.length - 2] : null;
  const categories = stages.length >= 2 ? stages.slice(0, -2) : [];

  return {
    slug,
    title: text(doc.querySelector('h1')) || article,
    brand,
    categories,
    categorySlug: null,
    retired: false,
    live: true,
    description: attr(doc.querySelector('meta[name="description"]'), 'content') || '',
    image: attr(doc.querySelector('meta[property="og:image"]'), 'content') || null,
    price: machineNumber(attr(doc.querySelector('meta[itemprop="price"]'), 'content')) ?? priceText(doc),
  };
}

/** Microdata prices are machine numbers ("14.9"); parseEuro is for German text. */
function machineNumber(value) {
  if (!value || !/^-?\d+(\.\d+)?$/.test(value.trim())) return null;
  return Number.parseFloat(value);
}

/** The visible price, when the microdata is missing. */
function priceText(doc) {
  const offers = doc.querySelector('[itemprop="offers"]');
  return parseEuro(text(offers && offers.querySelector('.price')));
}

/** "…die Kategorieseite <a href="sonstige_netzteile.html">Sonstige Netzteile</a> oder…" */
function categoryHint(notFound) {
  const subtext = notFound.querySelector('.title__subtext');
  if (!subtext) return { name: '', slug: null };
  const link = [...subtext.querySelectorAll('a')]
    .find((anchor) => !/topseller/i.test(anchor.getAttribute('href') || ''));
  if (!link) return { name: '', slug: null };
  const href = link.getAttribute('href') || '';
  return { name: text(link), slug: /\.html?$/.test(href) ? href.split('?')[0] : null };
}
