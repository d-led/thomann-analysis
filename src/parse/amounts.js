/**
 * German shop amounts: "193,80 €", "1.234,56 €", "35 €".
 * Returns a number rounded to cents, or null when the text holds no amount.
 */
export function parseEuro(value) {
  if (typeof value === 'number') return roundCents(value);
  if (!value) return null;
  const cleaned = String(value)
    .replace(/\u00a0/g, ' ')
    .replace(/[^\d.,-]/g, '')
    .trim();
  if (!/\d/.test(cleaned)) return null;
  const normalised = cleaned.replace(/\./g, '').replace(',', '.');
  const amount = Number.parseFloat(normalised);
  return Number.isFinite(amount) ? roundCents(amount) : null;
}

export function roundCents(value) {
  return Math.round(value * 100) / 100;
}

/** The Deutsche Mark was fixed at this rate when the euro arrived; it never moved. */
export const DEM_PER_EURO = 1.95583;

/** "679 DEM" -> { value: 679, currency: 'DEM' }; an amount without a currency is euro. */
export function parseMoney(value) {
  const text = String(value == null ? '' : value);
  return {
    value: parseEuro(text),
    currency: /\bDEM\b/i.test(text) ? 'DEM' : 'EUR',
  };
}

/** What a shop amount is worth in euro. */
export function toEuro(value, currency) {
  if (value === null || value === undefined) return null;
  return currency === 'DEM' ? roundCents(value / DEM_PER_EURO) : value;
}

/** "30.09.2026" -> "2026-09-30"; anything else -> null. */
export function parseGermanDate(value) {
  const match = /(\d{2})\.(\d{2})\.(\d{4})/.exec(value || '');
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

/** "4x" -> 4, "1 x" -> 1, empty -> 1. */
export function parseQuantity(value) {
  const match = /(\d+)\s*x/i.exec(value || '');
  return match ? Number.parseInt(match[1], 10) : 1;
}
