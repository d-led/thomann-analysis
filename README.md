# thomann-analysis

Your own Thomann order history as a **static report you can ask questions of**.
Search, tags, spend graphs, every order with its articles, quantities and prices —
`index.html` on disk, no server, no network, no account.

Built to answer in one click or one word: *how many guitars, and what did they
cost?* · *what did a year cost me?* · *where did the money go?* · *which orders
were spent on strings, and what else came in them?*

Same pipeline, page and documents as its sibling `amazon_analysis`, reading a
different shop.

## Get the data

```bash
npm install
npm run collect                 # inbox on http://127.0.0.1:8787
```

Open that address, copy the snippet it shows, paste it into the developer console
of a logged-in thomann.de tab (**Meine Bestellungen**), press return, leave the
tab open. It hands the pages to the inbox one at a time; the inbox fetches the
pictures, parses everything and writes `output/report/`.

An alternative, driven by a browser of its own:

```bash
npm install --no-save playwright && npx playwright install chromium   # once
npm run harvest                        # waits for your login, 2FA included
npm run harvest -- --limit 5 --no-pictures
npm run harvest -- --connect http://127.0.0.1:9222   # reuse a Chromium you have
```

Against a browser you already have open, using the session that is already in it:

```bash
# quit Chrome first, then start it listening
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222
npm run harvest -- --connect http://127.0.0.1:9222
```

It drives that window: navigates to the order list, waits for the login that is
already there, and fetches only what the cache lacks. The flag is only read at a
fresh start — either quit Chrome first, or give the listening instance a profile
of its own with `--user-data-dir="$HOME/.cache/harvest-chrome"` and log in once
in it.

VS Code's browser has no debugging port to dial, and needs none: route A works
there — open the shop in the integrated browser, switch on its **Developer Tools**
from the browser toolbar, and paste the snippet into that console. Same session,
no flags, no second browser.

Re-running either route is cheap: a page already in `output/` is never asked for
twice, and a discontinued article is remembered instead of retried.

## Open it

`output/report/index.html` — double-click. Every link inside is relative, so the
folder reads the same from anywhere, offline. `npm run serve` is only for editing
the page.

In the page: search matches prefixes, forgives one typo, and treats anything in
double quotes as exact (`"bass"`); tags show what they would be worth and select
what they count; clicking a row opens **our own document** for that order or
article; the URL is the view (`#q=…&c=…&y=…`), so back walks your questions back.
Credit notes appear as *returned* beside what was spent, never as spending.

## Keep it, move it

```bash
npm run report                  # re-parse output/raw/ and rebuild, offline
npm run package                 # the report as one zip in output/snapshots/
./scripts/package-analysis.sh   # all of output/, to move the store to another disk
```

A snapshot is the report a reader opens. `package-analysis.sh` is everything
behind it, for a harvest that must not be repeated; it leaves the snapshots out
and will not overwrite an archive.

## Where the data lives

`output/`, gitignored: `raw/` the pages as the shop served them (the only
irreplaceable part), `images/` the picture cache, `invoices/` the invoice PDFs,
`data/` and `report/` derived. `THOMANN_OUTPUT` moves the whole tree;
`THOMANN_PORT` moves the inbox.

Nothing personal is parsed — no name, address, customer, invoice or tracking
number — and the invoices stay under `output/` because they carry the address.

## If the shop says no

A `429`/`503` is retried after the wait the shop asks for, then the harvest stops
and names the URL; nothing is stored for it and the work stays owed, so running
again resumes. A discontinued article answers `404` and its page is kept, so it is
never asked for again.

The pauses, the retries and the caching behind this are in
[`docs/development.md`](docs/development.md#being-a-good-guest) — the short of
it: one request at a time with a gap, nothing fetched twice, and the shop's own
`Retry-After` obeyed.

## More

[`docs/development.md`](docs/development.md) — how it is put together, and where
to change what.

## License

The Unlicense: public domain, no conditions. See [LICENSE](LICENSE).
