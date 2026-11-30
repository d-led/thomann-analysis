import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root: everything below is derived from it, never hard-coded. */
export const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/** All personal data lives here. `output/` is gitignored — see .gitignore. */
export const OUTPUT_DIR = process.env.THOMANN_OUTPUT
  ? path.resolve(process.env.THOMANN_OUTPUT)
  : path.join(ROOT, 'output');
/** Pages exactly as Thomann served them; the durable, re-parsable source. */
export const RAW_DIR = path.join(OUTPUT_DIR, 'raw');
/** Datasets parsed out of `raw/`. */
export const DATA_DIR = path.join(OUTPUT_DIR, 'data');
/** Article pictures, cached by article; build copies the used ones into the report. */
export const IMAGES_DIR = path.join(OUTPUT_DIR, 'images');
/** Invoice PDFs. They carry the address, so they never leave output/. */
export const INVOICES_DIR = path.join(OUTPUT_DIR, 'invoices');
/** The static site the user opens. */
export const REPORT_DIR = path.join(OUTPUT_DIR, 'report');
/** Snapshots of the report: one zip a reader can open from disk. */
export const SNAPSHOTS_DIR = path.join(OUTPUT_DIR, 'snapshots');

export const SITE = 'https://www.thomann.de';
export const orderListPath = (page) => `/de/mythomann_orderlist.html?pg=${page}`;
export const orderEntryPath = (id) => `/de/mythomann_orderentry.html?id=${id}`;
export const productPath = (slug) => `/de/${slug}`;
/** The invoice PDF the order page names, e.g. "mythomann_invoice_90000005.pdf". */
export const invoicePath = (file) => `/de/${file}`;

/**
 * Politeness: one request at a time, a gap between them, and a bounded retry on
 * 429/503 that honours Retry-After. Thomann serves ordinary pages to a logged-in
 * browser; this is the same load a person clicking through their orders makes.
 */
export const POLITE = {
  delayMs: 900,
  maxAttempts: 4,
  retryAfterCapMs: 60_000,
};

/** Pictures come from a thumbnail CDN, so the pause can be shorter than a page's. */
export const PICTURE_POLITE = {
  delayMs: 250,
  maxAttempts: 4,
  retryAfterCapMs: 60_000,
};

/** Where a pasted capture snippet posts its pages (see scripts/collector.js). */
export const COLLECTOR = {
  host: process.env.THOMANN_HOST || '127.0.0.1',
  port: Number(process.env.THOMANN_PORT || 8787),
};
