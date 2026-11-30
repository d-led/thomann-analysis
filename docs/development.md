# Developing thomann-analysis

Contributor notes for this repo. To *run* it, see [../README.md](../README.md).

## What must stay true

- **The report is a file.** It is opened from `file://`: no fetch, no module
  imports, no absolute `http` in the page. Pictures, documents and invoice PDFs
  travel inside the folder. Anything that needs a server belongs in
  `scripts/serve.js`, which nothing depends on.
- **Our documents are ours.** An order page, an invoice or an article page opens
  in place; only the shop's own pages get `target="_blank"`. A reader must never
  confuse our copy with a link off the machine.
- **Only shopping facts are parsed.** `src/parse/` returns plain records and
  drops the customer, the customer number, the invoice number and the tracking
  number; a test per reader asserts it. Invoice PDFs stay under `output/`.
- **The repo is public.** Fixtures and comments carry no real order number,
  invoice number, product title, address or account. Replace, do not redact:
  shaped fakes (`90000002`, `Example Gigbag`), so parsers and sorts behave as
  they did.
- **Credit notes are not spending.** A `Gutschrift` is money that came back: the
  numbers keep *spent* and show *returned* beside it.

## Pipeline

```
tab snippet / playwright ─→ output/raw/<kind>/<key>.html ─→ ingest ─→ output/data/*.json
                                                                  └─→ dataset ─→ build ─→ output/report/
```

`src/raw.js` is write-once: a page is stored exactly as served and never
rewritten, so ingest and build can be re-run against one harvest for ever. That
is why the report can be rebuilt with no network and no browser.

## Where things live

| path | job |
| --- | --- |
| `src/config.js` | paths, the shop's URLs, the pauses — the first place to look |
| `src/cli.js` | `ingest`, `build`, `report`, `harvest`, `package` |
| `src/raw.js` | the page store: one file per page, never rewritten |
| `src/parse/` | one reader per page kind, HTML → plain record, including `breadcrumb.js` for the taxonomy |
| `src/ingest.js` | `raw/` → orders and products |
| `src/dataset.js` | orders + products → the flat `purchases` the page works on |
| `src/client.js` · `cache.js` · `request.js` | the polite caching client and the ways in |
| `src/plan.js` | what is still owed: order pages, product pages, category pages |
| `src/harvest.js` · `scripts/collector.js` · `scripts/capture-in-tab.js` | the two routes |
| `src/invoices.js` | the invoice PDF of each order into the cache |
| `src/build.js` | `data.js`, the site, the pictures, our documents |
| `src/order-page.js` · `article-page.js` · `package.js` · `zip.js` | the documents and the archive |
| `templates/analysis-note.txt` | the note `scripts/package-analysis.sh` writes into `output/`, so it travels inside the archive instead of beside it |
| `site/engine.js` | what a filter means, what the tables and graphs aggregate — **shared by the page and the tests** |
| `site/app.js` · `index.html` · `styles.css` | the page: draws, decides nothing |

## Shop quirks that cost time

- A **discontinued article** has no page of its own; the shop's "no longer in
  range" page names the category it used to live on, so the harvester keeps that
  category page and reads its breadcrumb — the article keeps its place in the
  taxonomy.
- A `404` is remembered (`src/client.js`): a discontinued page is kept and never
  asked for again. Other failures are not cached.
- Pictures are cached per article (`output/images/image/<slug>.jpg`), so buying
  the same article twice costs one download.
- Old orders are in **Deutsche Mark**; amounts, dates and quantity prefixes live
  in `src/parse/amounts.js`, and the money tests are the contract.
- An order page writes a follow-up line with no article name — the reason is the
  name, without the position number in front of it.

## Being a good guest

- **Ask only for what is missing.** `src/raw.js` stores a page once and never
  rewrites it; `src/cache.js` answers any page, picture or invoice already on
  disk from disk. A re-run of a finished harvest fetches nothing.
- **One request at a time, with a gap.** `POLITE` in `src/config.js` is 900 ms
  between pages and 250 ms between thumbnails; these are the requests a person
  clicking through their own orders makes, at a person's pace.
- **Honour the shop's own hint.** A `Retry-After` header — seconds or an HTTP
  date — is waited out exactly, capped at a minute, for at most four attempts;
  then the harvest stops and names the URL.
- **Never remember a refusal as data.** A failure is not an order and not an
  empty year: nothing is stored for it and the work stays owed.
- **Remember what is gone.** A `404` page is kept with its body and never asked
  for again (see the quirks above); a picture `404` is not remembered, because it
  is not a picture.

Static data is treated the same way on the reader's side: search is a vendored
MiniSearch (no CDN), the report makes no request at all once open, and `build.js`
stamps `?v=<build time>` on its scripts and `data.js` so a rebuilt report is
never served from a stale browser cache. `serve.js` adds `Cache-Control:
no-store` for the same reason — it is a preview, not the report.

## Tests and fixtures

```bash
npm test        # node --test test/, no network, no browser
```

Each `test/<module>.test.js` mirrors `src/<module>.js` and pins behaviour, not
implementation: what a page yields, what a filter selects, what the page shows in
jsdom. Site behaviour is tested through `site/engine.js`; `site/app.js` is wired
to it by `test/site.test.js`.

Fixtures are hand-trimmed copies of real markup — there is no trimmer script in
this repo — and then made synthetic (see *What must stay true*). Never paste a
whole harvested page into `test/fixtures/`.

## Recipes

- **The shop changed a page** → fix the reader in `src/parse/`, extend its
  fixture, add the fact it now shows.
- **Ask for another page kind** → `src/config.js` (URL), `src/plan.js` (owed), the
  collector's kinds, a reader in `src/parse/`, and a document in `src/build.js`.
- **The report shows the wrong thing** → `site/engine.js` first; `site/app.js`
  only draws what engine decided.
- **Slow down / speed up** → the pauses in `src/config.js`.
- **A page that slipped through** → the page itself is still in `output/raw/`;
  run the reader against it and fix what it missed.
