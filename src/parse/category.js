import { parseDocument } from './dom.js';
import { breadcrumbStages } from './breadcrumb.js';

/**
 * Read a category page's breadcrumb into the path it sits on:
 *
 *   Alle Kategorien > Zubehör und Kopfhörer > Netzteile > Sonstige Netzteile
 *
 * A discontinued article only names the category page it used to live on, so
 * this is how such an article gets a place in the taxonomy.
 *
 * @returns {{slug: string, name: string, path: string[]}}
 */
export function parseCategoryPage(html, { slug }) {
  const stages = breadcrumbStages(parseDocument(html));
  return {
    slug,
    name: stages.length ? stages[stages.length - 1] : '',
    path: stages,
  };
}
