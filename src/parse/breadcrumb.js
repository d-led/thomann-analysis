import { text } from './dom.js';

const NOT_A_STAGE = new Set(['', '···', 'Home', 'Alle Kategorien']);

/**
 * The stages of the shop's own breadcrumb, on any page that has one: a product
 * page ends with the article, a category page ends with the category itself.
 *
 *   <nav class="fx-breadcrumb …"><ol class="stages">
 *     <li>home icon</li> ··· <li>Alle Kategorien</li> … <li>last</li>
 */
export function breadcrumbStages(doc) {
  const list = doc.querySelector('nav.fx-breadcrumb ol.stages') ||
    doc.querySelector('.product-breadcrumb ol.stages') ||
    doc.querySelector('ol.stages');
  if (!list) return [];
  return [...list.querySelectorAll('li')]
    .map((stage) => text(stage.querySelector('span[itemprop="name"]') || stage))
    .filter((name) => !NOT_A_STAGE.has(name));
}
