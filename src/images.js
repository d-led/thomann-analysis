import { safeKey } from './raw.js';

/**
 * Pictures are cached under one key per article, so buying the same article twice
 * costs one download and the report carries its own copy of the thumbnail.
 */
export function pictureKey(purchase) {
  const name = purchase.slug || purchase.articleNo || purchase.name || 'picture';
  return `image/${safeKey(stripExtension(name))}${extensionOf(purchase.image)}`;
}

function stripExtension(name) {
  return String(name).replace(/\.(htm|html)$/i, '');
}

function extensionOf(url) {
  const match = /\.(jpe?g|png|webp|gif|avif)(?:$|\?)/i.exec(url || '');
  return match ? `.${match[1].toLowerCase().replace('jpeg', 'jpg')}` : '.jpg';
}

/**
 * Bring every picture the dataset points at into the cache, politely.
 *
 * A picture that cannot be fetched is not fatal: the report falls back to the
 * shop's own URL for that article.
 *
 * @returns {Promise<{fetched: number, missing: string[]}>}
 */
export async function fetchPictures({ client, cache, items, log = () => {} }) {
  const wanted = new Map();
  for (const item of items) {
    if (!item.image) continue;
    wanted.set(item.image, pictureKey(item));
  }

  const missing = [];
  let fetched = 0;
  for (const [url, key] of wanted) {
    if (await cache.has(key)) continue;
    try {
      await client.get(key, url);
      fetched += 1;
    } catch (error) {
      missing.push(url);
      log(`picture ${url} — ${error.message}`);
    }
  }
  return { fetched, missing };
}
