# thomann-analysis

Turns your own Thomann order history into a **fully static report you can ask
questions of**: a search box, category tags, period tags, spend graphs and a
table of every order — with the articles, quantities and prices under each one.

The questions it is built to answer in one click or one word:

- *how many guitars have I bought, and what did they cost together?*
- *what did 2025 cost me, in articles and in total?*
- *where did the money go — which areas, which brands, which articles?*
- *which orders were spent on strings, and what else came in them?*

## Your data stays out of git

Everything personal lives under `output/`, which is **gitignored**:

```
output/raw/        the pages as Thomann served them (the durable source)
output/data/       orders.json, products.json — parsed out of raw/
output/images/     article pictures, cached by article
output/invoices/   the invoice PDFs the order pages name
output/report/     the site you open: index.html + data.js + images/
output/snapshots/  the report as one zip, one per day you package it
```

No name, address, customer number, invoice number or tracking number is ever
parsed: the readers take only the shopping facts (`src/parse/`), and a test
asserts that a page full of personal data leaves none of it in the record.

## How to run

Two routes. Both end with the same files in `output/`.

### A · Harvest from the tab you are already logged into

```bash
npm install          # once
npm run collect      # starts a local inbox on http://127.0.0.1:8787
```

1. Open <http://127.0.0.1:8787> and copy the snippet it shows.
2. Open **Meine Bestellungen** at thomann.de, open the developer console, paste
   the snippet, press return.
3. Leave that tab open. It hands one page at a time to the inbox; the inbox then
   fetches the pictures, parses everything and writes `output/report/`.

Open `output/report/index.html`. Re-running the snippet is cheap: the inbox only
asks for pages it does not already have, so it picks up where it stopped.

### B · Standalone, with a browser window of its own

```bash
npm install --no-save playwright && npx playwright install chromium   # once
npm run harvest                       # opens Chromium, waits for your login
```

The browser window opens on the order list and **waits for you** to log in (2FA
included), then fetches only missing pages, pictures included, and builds the
report. The login is kept in `.chrome-profile/` (gitignored), so later runs go
straight through. Already have a Chromium with a debugging port?

```bash
npm run harvest -- --connect http://127.0.0.1:9222
```

Flags: `--limit 5` (try a few order pages), `--no-pictures`, `--profile <dir>`.

### After either route

```bash
npm run report   # re-parse output/raw/ and rebuild — no network, no browser
npm run package  # the report as one zip in output/snapshots/
npm test
```

The report is a folder of files: `output/report/index.html` is opened by
double-clicking it, from `file://`, with no server and no network. A zip from
`npm run package` works the same way once unzipped. `npm run serve` exists only
as a convenience while editing the page (it adds live reload); nothing in the
report needs it.

## Being a polite client

`src/client.js` is the one thing that talks to the shop, and both routes go
through it:

- **Cached**: a page or picture already in `output/` is answered from disk and
  never fetched twice; the cache *is* the harvest's own store, so a re-run asks
  only for what is missing.
- **Paced**: one request at a time with a gap (900 ms for pages, 250 ms for
  thumbnails), like a person clicking through their orders.
- **Backing off**: `429`/`503`/`5xx` are retried after `Retry-After`, capped at
  a minute, at most four times, then the harvest stops and says which URL.
- **Remembering what is gone**: a discontinued article answers `404`; the page it
  came with is kept, so the next run does not ask again.

Pictures are cached per article (`output/images/image/<slug>.jpg`), so buying the
same article twice costs one download, and the report carries its own copies.

## What the page does

The page is ordered by what you reach for first: the **search box**, then the
**eight numbers** for the current filter (each card saying what it is a part of;
the row only appears once something is filtered), then a **paginated table of
what the filter found**, then the **tags**, then the graphs — and the same eight
numbers again for the whole harvest as the baseline they are measured against.

- **Search** every article by name, brand, category, description and order
  number. Words match by prefix, so `git` finds *Gitarren* and `guit` finds
  *Guitar*; a query that lands nothing is retried with one edit per word, so
  `giutar` still finds the guitars. **all words** asks for every word, **any
  word** for one of them.
- **The results table** has one row per article bought (date, article, category
  path, order, pieces, unit price, paid) and switches to one row per order
  (articles, pieces, paid). It is paged, and the page number is in the URL.
  Clicking a row **opens a document** — our own article page when the harvest has
  one, otherwise the shop's page; clicking an order row opens the order document.
  Filtering by an article is the job of the tags and of the top-articles table,
  so a click never quietly changes the question.
- **Tags** for years, areas (Thomann's own taxonomy, from the product
  breadcrumbs), the areas inside the selected one, brands, status and payment
  method. Every tag shows what it would be worth, and every tag selects what it
  counts — including the articles that have no brand or no category.
- **Graphs** of spend per year and spend per month — real column charts with an
  amount axis, a year axis, and each column split into articles and the postage
  on top. A year with nothing bought is a gap, not a skipped label. Both graphs
  are filters: clicking a column narrows the report to it.
- **Ranked bars and tables** for categories, brands the most expensive articles
  and every period (year, then month). Top articles ranks **by spend** or **by
  piece price** — 1.358 € for two of something is not the same as paying 1.358 €
  for one — and says in which years an article was bought.
- **Our own documents** for every order and every article that was bought
  (`output/report/pages/`): the numbers, the picture we cached, the article's
  current price, the descriptions. Buttons labelled **offline** lead to them, so
  our own files are never confused with a link to the shop.
- **Returns** are credit notes (`Gutschrift`), which the harvest already meets in
  the order list. They are not orders and not spending: the numbers keep *spent*
  as what left the account and show **returned** beside it, and the tables gain a
  *Returned* column only when something came back.
- **The URL is the view**: `#q=git&c=Gitarren+und+B%C3%A4sse&y=2025` is a
  permalink, and the back button walks your questions back.

The report stamps its own scripts with the build time (`app.js?v=20261129213749`),
so a rebuilt report is never served from a browser cache that still holds the old
one.

A discontinued article has no page of its own any more; Thomann's "no longer in
range" page names the category it used to live on, so the harvester keeps that
category page and reads its breadcrumb — the article keeps its place in the
taxonomy.

## Taking a snapshot

```bash
npm run package                          # output/snapshots/thomann-report-2026-11-30.zip
./scripts/package.sh --output ~/report.zip
npm run package -- --dir build/report    # the same contents, unpacked
```

The archive **is the report**, at the root of the zip: unzip it, open
`index.html`, and everything works — the pictures, the order and article
documents and the invoice PDFs travel with it, every link inside is relative, and
nothing needs a server, a network or a build step.

`README.txt` sits on top and says what the archive is: the numbers the report
itself carries, what each folder holds, and the one thing a reader must not do —
publish it, because the invoice PDFs carry a name and an address.

Packaging a report that was never built stops and names the fix (`npm run
report`) instead of writing an empty archive.

### Moving the whole store

```bash
./scripts/package-analysis.sh            # output/snapshots/thomann-analysis-2026-11-30.zip
./scripts/package-analysis.sh ~/thomann-analysis.zip
```

A snapshot is the report a reader opens; this is everything behind it — `raw/`,
`data/`, `images/`, `invoices/` and `report/`, under one `output/` folder — so a
harvest need not be repeated on the next disk. `snapshots/` stays out, and so
does `snapshot-check/`, since both hold these archives and every run would carry
the previous ones inside; that is why the archive is written into `snapshots/`.
It will not overwrite an archive of the same name.

## Files

| file | what it does |
| --- | --- |
| `src/cli.js` | commands: `ingest`, `build`, `report`, `harvest` |
| `src/config.js` | paths, the shop's URLs, the pauses |
| `src/client.js` · `src/cache.js` | the polite caching client and its folder cache |
| `src/request.js` | the two ways in: a plain HTTP fetch, or the logged-in browser |
| `src/harvest.js` | route B: open a browser, wait for login, fetch what is missing |
| `scripts/collector.js` · `scripts/collector.html` | route A: the inbox and its page |
| `scripts/capture-in-tab.js` | the snippet you paste into the Thomann tab |
| `src/plan.js` | what is still missing (order pages, product pages, category pages) |
| `src/raw.js` | the page store: one file per page, never rewritten |
| `src/parse/` | the readers: `order-list`, `order-entry`, `product`, `category`, `breadcrumb`, `amounts` |
| `src/ingest.js` | `output/raw/` → orders and products |
| `src/dataset.js` | orders + products → the flat `purchases` the page works on |
| `src/images.js` | pictures into the cache, one per article |
| `src/build.js` | the dataset as `data.js`, the site, the pictures → `output/report/` |
| `site/engine.js` | what a filter means and what the tables and graphs aggregate — shared by the page and the tests |
| `site/app.js` · `site/index.html` · `site/styles.css` | the page |
| `site/minisearch.js` | MiniSearch 7.2.0, vendored (MIT) so search needs no network |
| `src/package.js` | the report as one zip, with a note on top that says what it is |
| `scripts/package-analysis.sh` | all of `output/` as one archive, the snapshots left out |
| `src/zip.js` | the smallest ZIP writer `unzip` accepts: deflate where it helps |
| `scripts/package.sh` | `npm run package`, extra arguments going through |
| `scripts/serve.js` | optional static server for the report |

## Tests

```bash
npm test
```

| file | what it pins down |
| --- | --- |
| `test/amounts.test.js` | German amounts, dates and quantity prefixes |
| `test/order-list.test.js` · `test/order-entry.test.js` | what an order page yields, and that no personal data survives |
| `test/product.test.js` · `test/category.test.js` | the breadcrumb taxonomy, and a discontinued article's category |
| `test/plan.test.js` | what a resumed harvest still needs |
| `test/client.test.js` | cache hits, pacing, `Retry-After`, `404` remembered, failures not cached |
| `test/images.test.js` | one download per article, a broken picture does not stop the rest |
| `test/ingest.test.js` | list + detail pages merged into orders; personal data stays out |
| `test/dataset.test.js` | the shape of a purchase row, articles without a price |
| `test/engine.test.js` | filter semantics, prefix and typo search, all/any, aggregates |
| `test/build.test.js` | the report is the site plus one dataset file |
| `test/site.test.js` | the page itself, driven in jsdom: type, click a tag, click a bar, open an order |
| `test/collector.test.js` | the inbox end to end: posted pages → `output/raw/` → a built report |
| `test/zip.test.js` | an archive the real `unzip` checks out and reads back byte for byte |
| `test/package.test.js` | the report at the root of the zip, the note on top, an empty folder refused |

## Changing things

- **What is read from a page** — `src/parse/`. Every reader takes the HTML and
  returns a plain record; the fixtures in `test/fixtures/` are trimmed copies of
  the real markup.
- **What the report shows** — `site/engine.js` decides what a filter means and
  what is aggregated; `site/app.js` only draws it.
- **Pauses, retries, paths** — `src/config.js`. `THOMANN_OUTPUT` moves the whole
  `output/` tree elsewhere; `THOMANN_PORT` moves the inbox.
