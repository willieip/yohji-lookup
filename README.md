# Yohji Lookup

Read the model number directly from a Yohji Yamamoto label. The optional garment catalog provides sources and photographs, but it is not required for decoding.

This is an independent reference project. It is not affiliated with Yohji Yamamoto. The original two-column design, large sans-serif headings, gray background, black Lookup button, History, and Reference Chart are retained. The full Reference Chart is visible on page load and can be linked directly with `#reference-chart`. The new garment database opens in the right column.

![Yohji Lookup showing a recorded garment, photograph, full product code, and official source.](docs/preview.png)

## What the lookup does

1. Normalizes the complete label code, including case, common Unicode dashes, compact core codes, and any supplied suffixes.
2. Shows the scoped model number first (`FD-J05-102` → `FD-J05`), followed by the line, garment category, pattern number, fabric code, and season-letter clues. You can also enter the model key alone, with or without its hyphen. No catalog is requested for this step. Open **Check garment sources** to check the complete base product code separately.
3. Shows the garment name, photograph when available, recorded product numbers, original source, and last observation date.
4. Keeps product-code matches, exact recorded suffixes, and unconfirmed variants distinct.
5. Offers exact-code web, image, official-store, retailer, and Japanese resale searches if more research is needed.

Three-letter inputs such as `HCC` show label clues only. The result shows the dated entries for the season letter in the Reference Chart (for example, T lists 2007 S/S, 2000 A/W, and 1994 S/S). These are dating clues, not a season assignment or proof of age; exact sources still take a separate check.

| Input | Behavior |
| --- | --- |
| `HA-P30-900` | Product-code match for the official Y-3 KURO TRACK PANTS record. |
| `HA-P30-900-1-01` | Exact recorded code, if that literal product number is in the source record. |
| `HA-P30-900-99-99` | Related base product, with the requested suffix explicitly unconfirmed. |
| `HCC` | Possible line/category clues; no garment identification. |
| `FD-J05-102`, even without a listing | Jacket, model 05 (`FD-J05`), material code `102`; no exact garment record or verified date. |
| `FD-J05` or `FDJ05` | Same model number, with no material or exact garment inferred. |
| Catalog fails to load | Model decoding still works; the source check shows “Catalog unavailable” with retry. |

Multiple records sharing a code remain visible. Saved lookups store only normalized codes in the current browser; they are decoded again when reopened. The catalog is checked only when you open a source panel. `?code=HA-P30-900` is a shareable lookup URL.

## Compare a care tag

Use **Compare with the care tag** to see which chart candidates are consistent with the printed size format or Japanese care symbols. The [Sui Generis guide](https://suigenerisconsignment.com/pages/decoding-reading-a-yohji-yamamoto-care-fabric-tag) offers approximate sizing clues, and Japan changed its [care-label symbols in December 2016](https://www.caa.go.jp/en/policy/future/project/project_006). Neither proves the release date. Don't derive a garment's size from the three-digit fabric group or variant suffix alone.

## Scan a printed label

Tap **Scan serial** and photograph the full printed code. A single detected code opens its model automatically. If several codes are read, choose one; isolated numbers are not enough to identify a model. OCR runs in the browser and does not upload the photograph. The OCR engine and language data download when first needed.

## The data source

The official international shop publishes a public product feed:

- [Public product feed](https://theshopyohjiyamamoto.com/products.json?limit=250&page=1)
- [Example official garment listing](https://theshopyohjiyamamoto.com/products/ha-p30-900-1)
- [Example public product JSON](https://theshopyohjiyamamoto.com/products/ha-p30-900-1.json)

The snapshot imported on **October 30, 2026** contains **9,095 product/colorway records** across **6,496 distinct base style codes**. The source contains multiple Yohji Yamamoto group brand lines, as recorded by the shop. The initial import traversed 37 feed pages. The count is a snapshot, not a promise of future availability.

**This is not a complete historical archive.** It covers product records observed in the official shop feed. Older collections, deleted listings predating the first import, and garments appearing only at other retailers can be missing. Search-engine visibility does not imply inclusion in this particular catalog. There is no claim that this index authenticates a physical garment.

`coverage.complete` means the importer reached the end of the public feed during that run. It does not mean every Yohji garment ever made is indexed. Because the live feed can change while pages are fetched, its raw row count can differ from the deduplicated product count.

The app fetches its own checked-in JSON snapshot. Browser searches require no API key or cross-site catalog request. Product photographs load from the source's image URLs; the original listing remains the authority for details, stock, and pricing. No prices, stock claims, full descriptions, or inferred seasons are stored.

## Historical records

The separately maintained `js/archive.mjs` indexes exact product numbers from
the official Femme Spring/Summer 2021 runway details and selected vintage
resale listings. Each record links to its source. A resale date is the
seller’s attribution, not a confirmed collection date. These records are not
overwritten by a refresh of the official shop feed.

Vintage means 20 years or older for this lookup. An official collection year
supports an age assessment; a resale year is explicitly attributed to the seller.
A collection exactly 20 calendar years back is marked as being at the cutoff,
since the exact anniversary is unknown. A repeated season letter, a similar code,
or the date an item entered the index cannot establish vintage status.

On a miss, the lookup may show **related archive codes** that share the first
two groups. Different last-three-digit groups are never treated as a match.
For example, `FD-J05-102` is not identified by the archive’s
`FD-J05-200-1` (Femme Spring/Summer 2021, Look 11).

## Runway references

The open Reference Chart includes links to the [official shop lookbooks](https://theshopyohjiyamamoto.jp/shop/pages/look_list.aspx), the [official POUR HOMME collection archive](https://www.yohjiyamamoto.co.jp/en/collection/homme/), and [Vogue Runway](https://www.vogue.com/fashion-shows/designer/yohji-yamamoto).

A documented example connects jacket `HW-J42-832` to [official A/W 2026–27 Look 39](https://theshopyohjiyamamoto.jp/shop/o/oH26AW39/) and [Vogue’s Fall 2026 menswear Look 39](https://www.vogue.com/fashion-shows/fall-2026-menswear/yohji-yamamoto/slideshow/collection#39). The [official garment listing](https://theshopyohjiyamamoto.jp/shop/g/gHW-J42-832-1-02/) explicitly names the collection and look; Vogue supplies the runway gallery. These links were checked on October 30, 2026.

These are research references, not an automatic runway-matching database. Product-code matching is unchanged. No runway year or look number is inferred from a letter, image similarity, or catalog observation date.

## Run locally

The site is plain HTML, CSS, and JavaScript modules. No production dependencies or build step are required. Serve the repository over HTTP so the browser can load modules and the JSON catalog:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765`. The same files work on GitHub Pages, including project subpaths such as `/yohji-lookup/`.

## Refresh the index

Python 3.10+ is sufficient; the importer uses only the standard library:

```bash
python3 scripts/import-catalog.py
```

The importer checks the source's `robots.txt`, requests pages sequentially with delays and timeouts, and validates product numbers from observed variant SKUs. A matching product handle can supply the color-level product code; a handle alone cannot invent a garment identity. Missing photographs remain searchable with a placeholder.

Previously observed records remain in the snapshot if a later feed no longer returns them. Their `lastSeenAt` remains unchanged. `firstSeenAt` and `lastSeenAt` are observation timestamps, not manufacturing dates or collection seasons. A failed or empty import leaves the previous snapshot intact; successful writes use an atomic replacement.

Review and commit the resulting `data/catalog.json` to publish refreshed data. Refreshing is manual; no recurring job is enabled.

For a limited development import, use a separate output file so the main snapshot remains the full source traversal:

```bash
python3 scripts/import-catalog.py --max-pages 1 --output /tmp/yohji-catalog-sample.json
```

Limited imports set `coverage.complete` to `false`.

## Verify

Pure lookup tests require Node.js 20+; importer tests require Python 3.10+:

```bash
node --test tests/lookup.test.mjs
python3 -m unittest discover -s tests -p 'test_import_catalog.py' -v
```

Browser tests check real catalog loading, exact/base/variant/absent queries, input validation, saved history, filters, pagination, mobile overflow, deep links, and failed-load recovery:

```bash
npm ci
npx playwright install chromium
npm run test:browser
```

The browser test starts and stops a local preview server. Set `TEST_BASE_URL` to test an already-running server, or `TEST_BROWSER_PATH` to use an existing Chromium executable. Screenshots are saved in the ignored `test-artifacts/` directory.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css` | Responsive lookup, record gallery, and source explanation. |
| `js/app.mjs` | Accessible rendering, loading/retry, filters, URL state, and history controls. |
| `js/lookup.mjs` | Pure normalization, match boundaries, source-search links, and validated local history. |
| `data/catalog.json` | Attributed product records and source coverage metadata. |
| `scripts/import-catalog.py` | Refreshes the index from the public official feed. |
| `tests/` | Regression coverage for identity matching, importer integrity, and browser behavior. |

Project code uses the existing MIT license. Product names, photographs, and source content retain their respective ownership; the code license does not grant rights to third-party images.
