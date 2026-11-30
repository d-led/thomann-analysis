import path from 'node:path';

import { DATA_DIR, IMAGES_DIR, INVOICES_DIR, RAW_DIR, REPORT_DIR } from './config.js';
import { log } from './log.js';
import { writeJson } from './fsx.js';
import { ingestRaw } from './ingest.js';
import { build } from './build.js';

const HELP = `thomann-analysis

  npm run ingest     read output/raw/ into output/data/
  npm run build      write the static report to output/report/
  npm run report     ingest, then build
  npm run harvest    fetch missing pages with Playwright (needs a browser login)
  npm run collect    serve a local inbox for scripts/capture-in-tab.js
  npm run package    zip output/report/ into output/snapshots/, README.txt on top
`;

async function ingestPages() {
  const { orders, products, problems, stats } = await ingestRaw(RAW_DIR);
  await writeJson(path.join(DATA_DIR, 'orders.json'), orders);
  await writeJson(path.join(DATA_DIR, 'products.json'), products);

  log(`read ${stats.listPages} list pages, ${stats.entries} order pages, ${stats.products} product pages`);
  if (stats.withoutEntry.length) {
    log(`${stats.withoutEntry.length} orders have no detail page yet: ${stats.withoutEntry.slice(0, 8).join(', ')}${stats.withoutEntry.length > 8 ? ' …' : ''}`);
  }
  for (const problem of problems) log(`skipped — ${problem}`);
  log(`wrote ${orders.length} orders and ${products.length} products to ${path.relative(process.cwd(), DATA_DIR)}/`);
  return { orders, products };
}

async function writeReport() {
  const { meta, pictures, invoices, pages } = await build({
    dataDir: DATA_DIR,
    reportDir: REPORT_DIR,
    imageDir: IMAGES_DIR,
    invoiceDir: INVOICES_DIR,
  });
  log(`report: ${meta.orders} orders · ${meta.purchases} article lines · ${meta.spend.toFixed(2)} € on articles`);
  log(`pictures: ${pictures.copied} in the report${pictures.missing ? `, ${pictures.missing} not harvested` : ''}`);
  log(`documents: ${pages.written} orders, ${pages.articles} articles`
    + (pages.unread ? ` (${pages.unread} of them without a page of the shop's, yet)` : ''));
  log(`invoices: ${invoices.copied} PDFs in the report${invoices.missing ? `, ${invoices.missing} not harvested` : ''}`);
  log(`ready: open ${path.relative(process.cwd(), path.join(REPORT_DIR, 'index.html'))} — a file you double-click, no server and no network`);
}

/** `--output PATH` names the zip; `--dir PATH` writes the same contents unpacked. */
async function writeSnapshot(argv) {
  const { snapshot, unpack, humanSize } = await import('./package.js');
  const folder = flag(argv, '--dir');
  const bundle = folder
    ? await unpack({ reportDir: REPORT_DIR, destination: folder })
    : await snapshot({ reportDir: REPORT_DIR, destination: flag(argv, '--output') });
  const shown = path.relative(process.cwd(), bundle.destination);
  log(`${shown} — ${bundle.files} files, ${humanSize(bundle.bytes)}`);
  if (!folder) log('unzip it anywhere and open index.html: no server, no network');
}

function flag(argv, name) {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

async function main() {
  const [command] = process.argv.slice(2);
  switch (command) {
    case 'ingest':
      await ingestPages();
      return;
    case 'build':
      await writeReport();
      return;
    case 'report':
      await ingestPages();
      await writeReport();
      return;
    case 'package':
      await writeSnapshot(process.argv.slice(3));
      return;
    case 'harvest': {
      const { harvest } = await import('./harvest.js');
      await harvest(process.argv.slice(3));
      await ingestPages();
      await writeReport();
      return;
    }
    default:
      process.stdout.write(HELP);
  }
}

main().catch((error) => {
  process.stderr.write(`\n${error.message}\n`);
  process.exitCode = 1;
});
