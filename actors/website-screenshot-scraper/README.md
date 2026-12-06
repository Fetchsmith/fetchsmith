# Website Screenshot Scraper

Capture a screenshot or PDF of any public URL using a real Chromium browser. Device presets, element capture, Open Graph card sizing and raw-HTML rendering are built in — the free official `apify/screenshot-url` Actor covers none of these.

## What it does
- Renders a public URL (or raw HTML you provide) in headless Chromium and captures a JPEG, PNG or PDF.
- Full-page or viewport-only capture, a single CSS-selector element, or a fixed 1200x630 Open Graph card.
- Device presets (desktop, iPhone 14, Pixel 7, iPad) or a custom viewport size.
- Optional `waitForSelector` to capture only once a specific element has rendered — more precise than a fixed delay or `networkidle` for single-page apps.
- **Visual diff mode**: set `compareUrl` and each URL is captured twice (yours and the comparison target), pixel-diffed, and returned with the differing-pixel count, change percentage and a highlighted diff image — staging vs production, or a page before vs after a deploy. One charged event per comparison, not two.
- Emulate dark mode (`colorScheme`), a locale/timezone (`locale`/`timezoneId`), touch support (`hasTouch`), or a GPS location (`geolocation`) before capturing, for pages that render differently based on any of these.
- Optional proxy (`proxyConfiguration`) — Apify Proxy or your own proxy URLs, with a fresh IP drawn per URL so a long list is spread across the pool instead of hitting a rate limit from one address.
- Optional custom HTTP headers (`headers`) and cookies (`cookies`) for pages that need your own API key or an existing logged-in session to render correctly — not a login or paywall bypass.
- Pay per successful capture: a URL that fails to load (timeout, DNS error, 4xx/5xx) returns an error row and is **never charged**.
- The run start is free; you only pay for screenshots actually returned.

## Input
| Field | Type | Description |
|---|---|---|
| `urls` | array of strings | Pages to screenshot (default `["https://example.com"]`) |
| `html` | string | Render this raw HTML instead of fetching a URL (ignores `urls`, produces one row; ignored in visual diff mode) |
| `format` | string | `jpeg` (default, recommended), `png` (lossless), or `pdf` |
| `quality` | integer | JPEG quality 10-100 (default 80) |
| `fullPage` | boolean | Capture full scrollable height, not just the first screen (default true) |
| `devicePreset` | string | `custom`, `desktop`, `iphone`, `pixel`, `ipad` |
| `viewportWidth` / `viewportHeight` | integer | Used when `devicePreset` is `custom` |
| `selector` | string | CSS selector to capture a single element instead of the whole page |
| `ogCard` | boolean | Force a 1200x630 viewport capture for social-share previews |
| `waitUntil` | string | `load` (default), `domcontentloaded`, or `networkidle` |
| `delayMs` | integer | Extra wait after load before capturing (0-15000ms) |
| `waitForSelector` | string | CSS selector to wait for (up to 10s) before capturing, e.g. `.chart-loaded` |
| `compareUrl` | string | Turns on visual diff mode: pixel-compare every URL in `urls` against this one (always PNG, one charge per comparison) |
| `diffThreshold` | number | Diff sensitivity 0-1 (default 0.1). Lower is stricter; 0.02 catches antialiasing shifts, 0.3+ only large colour blocks |
| `diffRegionMinPixels` | integer | Minimum connected-blob size counted as a changed *region* in `diffRegions` (default 4, 1-10000). Blobs below it are reported as `diffSpecks` instead |
| `colorScheme` | string | `light` (default), `dark`, or `no-preference` — emulates the OS dark-mode setting for pages that use `prefers-color-scheme` |
| `hasTouch` | boolean | Override touch-support emulation (default: on for iPhone/Pixel/iPad presets, off otherwise) |
| `locale` | string | BCP 47 locale to emulate, e.g. `fr-FR` (affects `navigator.language`, number/date formatting) |
| `timezoneId` | string | IANA timezone to emulate, e.g. `America/New_York` (affects locally-rendered times/dates) |
| `geolocation` | object | GPS coordinates to emulate, e.g. `{"latitude": 48.8566, "longitude": 2.3522, "accuracy": 10}` — only affects pages that call the browser Geolocation API themselves |
| `proxyConfiguration` | object | Route the browser through Apify Proxy or your own proxy URLs (off by default). A fresh IP per URL; in compare mode both captures of a pair share one IP |
| `headers` | object | Extra HTTP headers sent with every request, e.g. `{"Authorization": "Bearer ..."}` |
| `cookies` | array | Cookies to send, e.g. `[{"name": "session", "value": "..."}]` — add `domain`/`path` to scope beyond the captured URL |

## Output
One row per URL (or one row for raw HTML):

```json
{
  "url": "https://example.com",
  "format": "jpeg",
  "success": true,
  "error": null,
  "imageUrl": "https://api.apify.com/v2/key-value-stores/.../records/screenshot-....jpg",
  "screenshotKey": "screenshot-1760000000000-0.jpg",
  "imageSha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "contentType": "image/jpeg",
  "byteSize": 84213,
  "capturedAt": "2026-10-16T12:00:00.000Z"
}
```
A failed URL returns `success: false`, `error` set to the failure reason, and `imageUrl: null` — it is not counted as a charged result.

### Using screenshots as evidence
Every row carries `imageSha256`, the SHA-256 hash of the exact image bytes stored at `imageUrl`. It's useful for compliance snapshots, ad/affiliate placement verification, dispute evidence, or defacement/archival checks — anywhere you need to prove the file you're holding today is byte-for-byte what this run captured at `capturedAt`, not a copy that was re-saved or edited afterward. **What it does not prove**: it is not a notarization or a third-party attestation, and it says nothing about whether the page itself was genuine or unaltered before the screenshot was taken — it only fixes the bytes of the image we captured.

### Visual diff mode output
With `compareUrl` set, each row carries the same fields plus the comparison:

```json
{
  "url": "https://news.ycombinator.com",
  "format": "png",
  "success": true,
  "error": null,
  "imageUrl": "https://api.apify.com/v2/key-value-stores/.../records/screenshot-1792575281654-2.png",
  "screenshotKey": "screenshot-1792575281654-2.png",
  "contentType": "image/png",
  "byteSize": 235200,
  "capturedAt": "2026-10-21T09:34:41.995Z",
  "compareUrl": "https://example.com",
  "compareImageUrl": "https://api.apify.com/v2/key-value-stores/.../records/compare-1792575281762-2.png",
  "compareScreenshotKey": "compare-1792575281762-2.png",
  "diffImageUrl": "https://api.apify.com/v2/key-value-stores/.../records/diff-1792575281915-2.png",
  "diffScreenshotKey": "diff-1792575281915-2.png",
  "diffPixels": 131704,
  "comparedPixels": 2073600,
  "diffPercent": 6.3515,
  "changed": true,
  "diffRegions": 3248,
  "diffRegionsLargestPixels": 38432,
  "diffSpecks": 643,
  "diffRegionMinPixels": 4,
  "baselineWidth": 1920,
  "baselineHeight": 1215,
  "compareWidth": 1920,
  "compareHeight": 1080,
  "sizeMismatch": true
}
```
Real row from run `kFg6A0Blp01gjYpAD` (build 0.1.36, 2026-10-30): Hacker News compared against `example.com` at the default `diffThreshold: 0.1`. The same run compared `example.com` against itself and returned `diffPixels: 0`, `diffPercent: 0`, `changed: false`, `diffRegions: 0`, `diffSpecks: 0`, `sizeMismatch: false` — an unchanged page reads as exactly zero on every field, not as rendering noise. The 3,248 regions on the HN pair are what two *unrelated* pages look like: every line of text is its own blob. Region counts are most useful on the same page over time, where a real regression is a handful of regions and noise is `diffRegions: 0` with a non-zero `diffSpecks`.

**How many regions changed, not just how many pixels.** A percentage alone cannot tell *one block moved* from *speckle everywhere*: we built both cases as images with an identical pixel count and ran them through the same diff — a single contiguous 240x160 block and 38,400 isolated one-pixel changes both read **`diffPercent: 4.0`, `diffPixels: 38400`**, but the first returns `diffRegions: 1, diffRegionsLargestPixels: 38400, diffSpecks: 0` and the second `diffRegions: 0, diffRegionsLargestPixels: 0, diffSpecks: 38400`. So `diffRegions` counts connected blobs of changed pixels (4-connected) of at least `diffRegionMinPixels` (default 4), `diffRegionsLargestPixels` is the size of the biggest one, and `diffSpecks` counts the sub-floor blobs that were ignored — which is the number you want when deciding whether a non-zero diff is a real regression or just font/antialiasing noise. A high `diffPercent` with `diffRegions: 1` is one big structural change; a high `diffPercent` with `diffRegions: 0` and a large `diffSpecks` is rendering noise. All four fields are `null` (never `0`) if the count could not be produced, so "no regions found" and "not measured" stay distinguishable.

`changed` is simply `diffPixels > 0` at your chosen `diffThreshold`. `diffPercent` is measured over `comparedPixels`, which is the overlapping top-left region of the two captures: full-page screenshots of two pages rarely have identical heights, so when the dimensions differ the Actor diffs the overlap and sets `sizeMismatch: true` (with all four dimensions in the row) rather than failing the comparison. For a like-for-like comparison of two long pages, set `fullPage: false` or a fixed `viewportWidth`/`viewportHeight` so both captures are the same size.

## Pricing
`result` — $0.002 per successful screenshot/PDF, charged only when a capture succeeds. No start fee.
Repeated URLs in one `urls` list are captured and charged once, not once per copy (see the FAQ).

**Where this sits in the market. Features and pricing re-verified live 2026-12-06** against each
Actor's current Store listing, not marketing copy — zero drift found, only the three user counts
moved. The free official `apify/screenshot-url`
(12,052 users as of 2026-12-06) only does full-page/viewport PNG or JPEG — no element selector, device presets,
OG-card preset, raw-HTML input or PDF. Among paid rivals with real feature overlap,
`cheapapi/website-screenshot-api` (826 users as of 2026-12-06) and `moonweil/url-screenshot-api` (477 users as of 2026-12-06) both
already never charge for a failed capture and both support full-page, element and device-preset
capture — that is table stakes in this niche now, not an edge, and we don't claim otherwise.
Where the three of us actually differ: `cheapapi/website-screenshot-api` has no raw-HTML-input
mode and no dedicated 1200x630 OG-card preset, but tiers from $0.00089/result down to
$0.00061/result on its higher plans — cheaper than our flat $0.002/result, so if plain URL-to-
image is all you need, it's the better price. `moonweil/url-screenshot-api` matches our feature
set closely (raw HTML, OG preset, device presets, PDF) but charges a flat $0.004/result, twice
ours — if you want the HTML-input or OG-preset feature set at the lower price, we're the fit.
The one feature `moonweil` had and we didn't was visual diffing; as of build 0.1.17 (2026-10-21)
`compareUrl` closes that, so the diff mode is now available at half its per-result price.
`cheapapi/website-screenshot-api` has no diff mode at all — re-confirmed 2026-12-06 straight off
each Actor's own live `description` field (`moonweil`'s still advertises "visual diffing",
`cheapapi`'s still doesn't mention diffing at all), not from Store marketing copy.

**Competitor audit, verified live 2026-10-22**: a full re-sweep of the Store's `screenshot` listings (21
candidates, live pricing pulled from each Actor's own `pricingInfos`) found one real new
undercutter: `onescales/website-screenshot-pro` (138 users as of 2026-11-05) tests across multiple device sizes —
real feature overlap, not a bare screenshotter — and its PAY_PER_EVENT ladder drops to
**$0.001/result at GOLD and above**, half our flat $0.002, for any buyer doing enough volume to
reach that tier. Three cheaper-looking listings were checked and ruled out as narrower, not
undercutting the same product: `room_js/url-screenshot-generator` ($0.001/result + a one-time
$0.005 start fee, 96 users as of 2026-11-12) and `viralanalyzer/screenshot-url` (flat $0.001/result
plus a $0.00005 start fee added since, re-verified live 2026-11-26, 30 users) are
both plain full-page/viewport PNG-or-JPEG capture with no element selector, device preset,
raw-HTML input or PDF — the same gap the free official Actor has, just cheaper; and
`leadsbrary/screenshot-html-file-from-url` ($0.001/result at GOLD+, 63 users as of 2026-11-12) adds PDF and an
HTML-file export but still has no element selector, device preset or diff mode. `cheapapi` and
`moonweil`'s own prices re-verified unchanged (tiers $0.00089→$0.00061 and flat $0.004
respectively) — no drift since 2026-10-19.

**Two more rivals surfaced 2026-10-24** by Apify's rental-pricing-deprecation auto-conversion
(both were FLAT_PRICE_PER_MONTH rentals until 2026-10, invisible to every per-result price
comparison before that): `dz_omar/ultimate-screenshot` (270 users as of 2026-11-12) has real overlap — 100+
device presets and, unlike us, video (MP4) and GIF export — but its PAY_PER_EVENT ladder charges
$0.007/page-capture at its lowest tier down to $0.005 at GOLD and above, 2.5x–3.5x our flat
$0.002; it's a feature add for buyers who need video/GIF, not a price threat.
`scrapeai/screenshot-downloader` (6 users as of 2026-11-12, flat $0.00249/result) is a bare full-or-partial PNG/
JPEG capture with no element selector, device preset, raw-HTML input, PDF or diff mode — the
same narrow gap as the three already-ruled-out listings above, just newly visible. Both
re-verified live 2026-10-25: user counts and tiered pricing unchanged for each.

**Full re-sweep, verified live 2026-10-29** (16 live `screenshot` Store listings, live `pricingInfos` pulled
per Actor): four more now-visible rivals, all checked and ruled out, none a price or feature
threat. `dz_omar/screenshot` (340 users as of 2026-11-12, a second listing from the same seller as
`ultimate-screenshot` above) charges a one-time $0.05→$0.01 startup fee *plus* $0.01→$0.005 per
capture *plus* a per-30-second memory-time fee — more expensive than `ultimate-screenshot` for a
narrower feature set (cookie-header auth only, no selector/device-preset/OG-card/diff; we already
cover cookie auth via our own `cookies`/`headers` inputs). `i-scraper/website-screenshot` (396
users as of 2026-12-03, its flat $0.006 re-verified live the same day) is a flat $0.006/result bare PNG/JPG capture — 3x our price with no selector, device
preset, raw-HTML input, PDF or diff. `akash9078/website-screenshot-generator` (94 users as of 2026-11-12) nets out
near $0.02/screenshot once its actor-start and per-row fees are added to its $0.01–$0.02
per-capture tier — pricier than us, same bare-capture feature set. `egra_van/website-screenshot-pro`
(1 user as of 2026-11-12, unchanged since the 2026-10-29 sweep) is the one tiered ladder cheaper than ours at its top rung ($0.0015/screenshot at
GOLD+, +$0.001/PDF) but has no element selector, raw-HTML input, OG-card preset or diff mode —
the same gap as the already-ruled-out `room_js`/`viralanalyzer`/`leadsbrary` listings, just a
newer entrant. `cheapapi`, `moonweil` and `onescales` re-verified live, pricing unchanged since
their last-dated mentions above.

**Full re-sweep, verified live 2026-11-05** (16 live `screenshot` Store listings this time, same
count as the 2026-10-29 sweep but different composition — `gochujang/image-ocr-extractor` and
`maximedupre/twitter-screenshot-generator` now rank for the term but are a different product
each (OCR-to-text, Twitter-card-specific) and are not screenshot-capture rivals, so neither is
named here). Three newly-visible rivals, all checked and ruled out, none a price or feature
threat. `fetchbase/web-screenshot-pro` (30 users as of 2026-11-26) has real overlap — device presets, dark mode,
retina, authenticated pages, PDF — and no start fee, but charges a flat $0.02/screenshot, 10x our
price. `spectre_scrape/website-screenshot-api` (9 users) is the one with the closest feature
match — it has element targeting, our actual differentiator against the bare-capture rivals above
— but charges $0.009/result plus a one-time $0.005 actor-start fee, 4.5x+ our price with no
volume discount. `parseforge/screenshot-url` (96 users as of 2026-11-26) renders HTML snapshots and mobile
variants but has no element selector, OG-card preset or diff mode, and its PAY_PER_EVENT ladder
only reaches $0.0112/result at DIAMOND — still 5.6x ours at the best tier anyone can reach. All
other previously-named rivals re-verified live this sweep (counts updated above); no pricing
drift beyond the user-count churn already folded into this paragraph.

**Full re-sweep, verified live 2026-11-12** (still 16 live `screenshot` Store listings, different
composition — `room_js`, `viralanalyzer`, `leadsbrary` and `akash9078` dropped out of this
specific search due to ordinary Store ranking churn, confirmed still live and re-priced directly
via each Actor's own listing, not delisted). Two newly-visible rivals, both checked and ruled
out, neither a price or feature threat. `qualifyops/url-screenshot-pro` (89 users as of 2026-11-26) has real
overlap — CSS element capture plus mobile/desktop viewports — but charges a flat $0.01/result
plus a one-time per-GB start fee, 5x our price, with no raw-HTML input, OG-card preset or diff
mode. `power_on/screenshot-url-pdf` (grew 26 -> 29 users by a live re-read 2026-12-06) is the closest feature match of the two — device
presets, a CSS selector and dark-mode emulation, like us — but its PAY_PER_EVENT ladder runs
$0.01/result down to $0.007 at GOLD and above, 3.5x–5x our flat $0.002, with no OG-card preset or
diff mode. All other previously-named rivals re-verified live this sweep (counts updated above);
no pricing drift found anywhere in the fleet of 16.

**One more rival, surfaced 2026-11-15 and re-verified live 2026-11-19, by a vendor-catalogue
cross-check rather than a full resweep:** `fetch_cat/website-screenshot-generator` (38 users) does
bulk screenshots and PDF with full-page, element, mobile, dark-mode and overlay-hiding controls —
real overlap, and overlay-hiding (auto-dismissing cookie banners/popups before capture) is one we
don't have. When first surfaced it charged a one-time $0.005 start fee plus $0.008/capture at its
lowest tier down to $0.0066 at DIAMOND; its scheduled rise has now landed on schedule — live as of
today it charges a $0.031 start fee plus $0.035 down to $0.026/capture at GOLD and above —
**17.5x–13x our flat $0.002 with no start fee**, and it still has no raw-HTML input, OG-card
preset or diff mode. Not a threat, and the gap has only widened since it was first surfaced.

**Real undercutter found 2026-11-15, pricing re-verified live 2026-11-19, by the same
cross-check:** `code-node-tools/website-screenshot-api`
(8 users) is the closest feature match of any rival named here and the cheapest — live input
schema (not Store copy) shows `fullPage`/`viewport`/`element` capture modes with a CSS `selector`,
custom viewport width/height, `deviceScaleFactor` (retina), mobile emulation, `waitForSelector`,
`waitUntil`, and `darkMode` — the same core set we cover via `selector`/`devicePreset`/
`viewportWidth`/`viewportHeight`/`waitForSelector`/`waitUntil`/`colorScheme`. Its `pricingInfos`
reads a flat **$0.001/result at every tier** (no tiering at all) plus a one-time `apify-actor-start`
of $0.00005/GB-memory per run — **half our flat $0.002/result**, with the start fee negligible on
any batch beyond one URL. It does lack raw-HTML input, an OG-card preset, PDF export and diff
mode, the same gap as the bare-capture rivals above. **Two features it has that we don't:**
`removeElements` (CSS selectors to strip before capture — cookie banners, popups) and
`scrollToBottom` (an explicit pre-capture scroll to trigger lazy-loaded images); `fetch_cat`'s
overlay-hiding above is the same idea but costs 3.3x-4x more. For a buyer who only needs
selector/device/dark-mode capture at volume and doesn't need HTML-input, OG cards or diffing,
this is genuinely the better price today.

**Second real undercutter, surfaced 2026-11-16 and re-verified live 2026-11-19, by the same
vendor-catalogue triage:**
`locaihost/screenshot` (7 users) is the closest feature match found yet in this niche — live
input schema shows a dedicated `og_image` 1200×630 device-preset entry (our `ogCard`), raw-HTML
input that also batches up to 100 HTML documents in one run (ours takes a single document),
PNG/JPEG/WebP/PDF output, 11 named device presets (ours has 4: `custom`/`desktop`/`iphone`/
`pixel`/`ipad`), and dark-mode/geolocation/timezone emulation matching our own `colorScheme`/
`geolocation`/`timezoneId`. Its `pricingInfos` prices a plain `screenshot` event at a flat
**$0.00089** — under even `code-node-tools`'s $0.001 above — rising only for a separate
`screenshot-full-page` event, flat **$0.002**, a tie with our own all-capture-types rate. So it
undercuts us on every capture type except full-page, where we tie, while matching every feature
we use to differentiate from the cheaper bare-capture rivals above. It has no visual-diff mode —
the one feature left that still sets this Actor apart from every rival named on this page.

**Third real undercutter, surfaced 2026-11-17 and re-verified live 2026-11-19, by the same
vendor-catalogue triage:**
`factpipe/website-screenshot` (3 users) ties our flat $0.002/result at FREE but tiers down from
there — **$0.0018 BRONZE, $0.0016 SILVER, $0.0014 GOLD and above** — against our flat $0.002 at
every tier, with no start fee on either side. A smaller gap than `code-node-tools`'s or
`locaihost`'s above (10%-30% cheaper here, vs 50%+ there), but real: any buyer past the FREE plan
pays less there than here for the same capture. Its live description covers full-page/viewport
capture, desktop/mobile device presets (narrower than our 4: `custom`/`desktop`/`iphone`/`pixel`/
`ipad`), PNG/JPEG output, and automatic cookie-banner hiding on every capture (no selector
needed) — a built-in version of the `removeElements`/overlay-hiding feature `code-node-tools` and
`fetch_cat` charge 2x-4x more for. It has no raw-HTML input, OG-card preset, PDF export or
diff mode in its live description — the same gap as every bare-capture rival named above.

**Fourth real undercutter, surfaced 2026-11-18 by the same
vendor-catalogue triage:** `bepolabs/website-screenshot` (5 users as of 2026-11-26) charges a flat **$0.00045 per
saved file at every tier, with no start fee** — **4.4x below our flat $0.002**, and under every
rival named above including `locaihost`'s $0.00089 and `code-node-tools`'s $0.001. Read from its
live README rather than its Store title, the overlap is real and wide: full-page / first-screen /
single-CSS-element capture, PNG, JPEG **and PDF** (and its PDF takes a page size — A4, Letter, A3
or Legal — where ours renders at the captured viewport with no page-size input), four device
presets (desktop 1440px, laptop 1280px @2x, tablet 820px, phone 390px @3x — matching our own four
`desktop`/`iphone`/`pixel`/`ipad`; its README names no arbitrary-viewport option like our
`custom` + `viewportWidth`/`viewportHeight`), a pre-capture scroll so lazy images load, your own
CSS selectors to hide elements,
automatic dismissal of eight named consent walls (OneTrust, Cookiebot, Didomi, Quantcast,
Usercentrics, TrustArc, Google Funding Choices, Sourcepoint — a longer list than `factpipe`'s
generic cookie-banner hiding), and the same failures-are-free billing shape we use. **What it does
not have:** raw-HTML input (our `html`), the Open Graph 1200×630 card preset (our `ogCard`), and a
two-URL `compareUrl`-style diff (see the fifth undercutter below for why that last gap is narrower
than it looks). For a buyer who only needs volume capture of live URLs, this was the cheapest
honest option in the niche when surfaced, since undercut by the 2026-11-26 audit below; our case is the three features above plus per-row
`byteSize`/status/final-URL reporting (verified live 2026-11-18).

**Fifth real undercutter, surfaced 2026-11-18 by the same vendor-catalogue
triage (same batch as the fourth, above):** `datahamster/screenshot-url` (2 users) charges a flat
**$0.0003/screenshot on Free and Bronze, tapering to $0.00024 on Gold and above, with no start
fee** — **6.7x-8.3x below our flat $0.002, and a third cheaper than `bepolabs`'s $0.00045** (the
fourth undercutter above), making this the new floor in the niche. Read from its live README
rather than its Store description, the overlap is real: full-page/viewport/single-CSS-element
capture, PNG, JPEG, WebP **and PDF**, four device presets (iPhone 15, iPhone SE, Pixel 7, iPad),
a pre-capture wait-for-selector/network-idle option, and automatic hiding of over 30 named
cookie-consent tools (OneTrust, Cookiebot, Usercentrics, Didomi, Quantcast, TrustArc, Sourcepoint,
Google and more — the longest list named in this niche yet) plus fixed cookie-notice boxes, not
just banners. **It narrows our last standing differentiator, visual-diff mode, rather than closing
it:** its monitor mode compares each new capture of a URL against that *same URL's own previous*
screenshot on a schedule (`diffPercent`, up to 10 `changedRegions`, a red-boxed diff image, and
the previous screenshot's URL for reference) — real overlap with our `diffRegions`/
`diffRegionsLargestPixels`/`diffSpecks` region analysis — but its README names no way to diff two
*different*, already-live URLs (e.g. production vs staging) in a single run the way our
`compareUrl` does; building an equivalent baseline there needs a scheduled task and a first
"reference" run before any real comparison exists. It also has no raw-HTML input or OG-card
preset, the same two gaps `bepolabs` leaves open. For a buyer who only needs scheduled same-URL
change alerts, this is now the cheapest option in the niche by a wide margin; our case for a
one-off prod-vs-staging diff or an HTML/OG-card capture remains the same as against every rival
above (verified live 2026-11-18).

**Full competitor audit, verified live 2026-11-26 — and it changes the honest answer about price.**
This was a complete re-sweep, not a spot check: 11 Store queries returned **322 distinct listings**,
**180** of which mention `screenshot` in their name, title or description, **156** of those were not
already named on this page, and **all 156 were live-priced** from their own `pricingInfos` (not from
Store copy) rather than ruled out on their titles. **Read the two caveats below before trusting the
"180" as a niche size.** The honest headline: **29 of the 156 are real website-screenshot products
that undercut our flat $0.002/result at some tier, and none of them were named here before today.**
This niche has commoditized since the paragraphs above were written — a $0.002 flat rate is now at
the dear end of it, not the middle, and the per-feature arguments above are doing more work than the
price is.

**The new price floor, verified live 2026-11-26, is `appunitsai/screenshotone` (2 users) at a flat $0.00001/result plus a
$0.00005 start fee** — **200x below our $0.002**, and **24x below `datahamster/screenshot-url`'s
$0.00024**, which the two paragraphs immediately above each called "the new price floor" (a
superlative they both claimed, which is itself the tell that nothing was watching it). Both claims
are now wrong, this paragraph supersedes them, and the phrase has been struck from both; `datahamster` is still the cheapest rival here with a
*documented* monitor/diff mode, which is the narrower claim that survives. `appunitsai`'s listing
advertises device emulation and desktop/mobile capture and nothing about raw-HTML input, OG cards,
PDF or diffing. At that rate the start fee, not the per-screenshot price, is the whole bill on any
run under ~5 URLs.

**Below our rate but above that floor, the measured clusters (all prices verified live 2026-11-26).** Three rivals sit at **$0.0008** —
`skillforge99/screenshot-api` (3 users),
`fecklesspleb/website-screenshot` (2) and `rowcraft/website-screenshot-api` (1 user, tiering down to
**$0.0006** at Gold and above) — all three with a $0.00005 start fee, and the last two advertising
full-page/viewport capture, device presets, PNG/JPEG/WebP and PDF, i.e. the bare-capture feature set
plus PDF. A fourth once sat in this cluster too — `northledgertools/website-screenshot` (2 users, same $0.0008 rate) — but it is now **delisted — the Apify API returned 404 for this Actor on 2026-11-28**. A larger cluster sits at **$0.001-$0.0015** (`spellzcode/website-screenshots-bulk`,
`saliga/website-screenshot-change-detection`, `loris-barce/clean-screenshot-monitor`,
`realletoangt/website-screenshot`, `actor-forge/website-screenshot`, `dataloomer/fast-bulk-screenshots`,
`adhistory/website-screenshot-api`, `liora-tools/website-screenshot`, `clearscrape/website-screenshot-api`,
`gmyri/website-screenshot`, `parth-tools/website-screenshot-api`, `highbrow_fame/website-screenshot-api`,
`tidelane/website-screenshots`, `datawright-labs/website-screenshot`, `datadesk-io/website-screenshot-api`,
`plotpointtech/website-screenshot-pdf-generator`), and a third group only undercuts us *above* the FREE
tier, tying our $0.002 at the bottom and tapering to $0.0012-$0.0016 (`eliai/website-screenshot-pro`,
`tinyrex/bulk-website-screenshot`, `northbell/website-screenshot-monitor`,
`mosaicked_sponge/website-screenshot-pdf`, `tamatama/website-change-monitor`), plus
`digivibetech/website-screenshot-pdf` at a flat $0.00197 — a real but negligible 1.5% under us.
The highest-traffic new entrant is `nocodeventure/fireprint---web-pages-to-video-screenshots-and-pdf`
(**19 users**, the only one of the 29 in double digits), which starts *dearer* at $0.003 and crosses
under us from Silver, reaching $0.001 at Gold and above; it also renders MP4 video, which we do not.

**One rival bills a shape our per-screenshot comparison cannot express, so it is stated separately (verified live 2026-11-26):**
`brunofin/website-screenshot-api` (3 users) has **no per-screenshot event at all** — a single
**$0.005 run fee** buys the whole run. That is dearer than us for one or two screenshots and cheaper
from the **third** onward, so on any realistic batch it undercuts us outright. Its listing describes
URL, viewport-size and format inputs only.

**Caveat 1 (verified live 2026-11-26), so nobody re-reads the "180" as 180 competitors: 27 of the 56 listings that priced below
us are NOT in this niche at all.** They match because "screenshot" appears in their *descriptions* —
Google Play and App Store scrapers (which return app screenshot URLs as a field), image-OCR tools
(which advertise reading text from screenshots), and video-frame extractors (which call extracted
frames screenshots). That is the same description-boilerplate false positive `niche-size --strict`
exists to strip, in a new costume. **Caveat 2: 28 of the 29 real undercutters sit at 1-4 users; the
single exception is `nocodeventure` at 19.** Apify pins a new listing at 2 users, so most of this
cohort is weeks old and unproven, and a 2-user listing at $0.00001 is a launch price, not an
established market rate. Treat the floor as evidence of where this niche is heading, not as a price
29 buyers are already paying.

**What this does not change, re-checked live 2026-11-26.** Every one of the 29 was checked against the three features this page
has always rested on, and **not one of them advertises a two-URL `compareUrl`-style diff of two
different live URLs, raw-HTML input, and an Open Graph 1200x630 preset together.** The closest are
the four change-monitor listings above (`saliga/website-screenshot-change-detection`,
`loris-barce/clean-screenshot-monitor`, `northbell/website-screenshot-monitor` and
`tamatama/website-change-monitor`), which — like `datahamster` above — monitor one URL against *its own*
previous capture on a schedule rather than diffing prod against staging in one run. So the honest
summary for a buyer: **if you need plain bulk capture, several rivals here are 2x-200x cheaper than
us and you should use one of them.** Our case is narrower than it was: the diff-two-live-URLs mode,
raw-HTML input, the OG-card preset, and per-row `byteSize`/status/final-URL reporting.

**One more undercutter found 2026-11-27 via a fleet-wide owner-pivot sweep, not the term search the
2026-11-26 audit above used (which is why it was missed then), and re-verified live 2026-12-03 —
2 users, $0.00005 start fee and the $0.001→$0.0007 ladder all unchanged, and it is still absent
from a 6-term, 382-listing term sweep, so the owner-pivot route is what finds it:**
`ctriolab/website-screenshot`
(2 users as of 2026-12-03) bills a flat tiered **$0.001 (Free) → $0.0007 (Gold+) per screenshot, plus a $0.00005
start fee** — 2x-2.9x cheaper than our flat $0.002 at every tier. Read from its live Store listing,
its scope is full-page or viewport capture as PNG/JPEG across four device sizes, cookie-banner
hiding and single-element capture — no PDF output, no visual-diff mode, no raw-HTML input and no
OG-card preset, the same gap every bare-capture rival above leaves open. Same case against it as
the clusters above; folded in separately rather than into the "29" count, which is a dated snapshot
of the term sweep, not a running tally.

**Full competitor audit, verified live 2026-12-03 — the HTML-to-PDF half of this niche, which
every earlier sweep under-sampled.** Six search terms (`screenshot`, `url to pdf`, `webpage
screenshot`, `web page to image`, `html to pdf`, `site screenshot`) returned 382 distinct
listings, 66 of them real URL/HTML-to-image-or-PDF rivals, all 66 live-priced one request at a
time. Adding the two PDF-phrased terms is what changed the picture: **two rivals undercut our
flat $0.002 for PDF-only work at volume, and neither was named on this page before.**
`automation-lab/html-to-pdf-converter` (77 users) charges a $0.005 start fee plus a
$0.00575→$0.0014 per-page ladder, so on its DIAMOND rung it passes our flat rate at roughly 9
pages per run and is 30% cheaper beyond that; it is PDF-only — no PNG/JPEG output, no element
selector, no device preset, no OG-card preset, no diff mode. `altronite/url-to-pdf` (3 users)
charges a $0.002 start fee plus $0.0015/PDF (and $0.002 per merge), which passes our rate at
about 5 PDFs per run, same PDF-only scope. Everything else in the cohort is dearer than us per
captured page: `autofacts/universal-web-printer` (66 users, $0.004/render),
`igview-owner/html-to-pdf-api` (52 users, $0.005), `rainminer/html-to-pdf-converter` (50 users,
$0.00999), `eunit/website-screenshotter` (47 users, $0.099 plus a $0.0009 start fee),
`lexis-solutions/url-to-pdf-converter` (37 users, $0.0249) and
`george.the.developer/screenshot-pdf-api` (24 users, $0.005→$0.004). The practical read for a
buyer: **if your job is bulk URL-to-PDF and nothing else, price us against those two first.** We
stay the fit when a run mixes PDF with PNG/JPEG, an element selector, a device or OG-card preset,
raw-HTML input, or the diff-two-live-URLs mode — none of the 66 ships the diff mode.

## FAQ
**Why JPEG by default instead of PNG?** JPEG at quality 80 is visually indistinguishable from PNG for a normal web page screenshot and never larger, so it is the safer default. How much smaller depends on the page: measured on a long text-heavy Wikipedia article (black text on flat white, PNG's best case) the saving was only 15% — 2.41 MB to 2.04 MB. Measured on a photo-heavy page (a Wikipedia gallery of large photographs) the saving was 63% — 1.95 MB to 725 KB. Expect more savings the more photos/gradients a page has, least on flat text/UI pages. Use `format: "png"` only if you need pixel-exact/lossless output (e.g. comparing against a reference image).

**What actually makes a screenshot smaller?** Cropping, not the format. On that same article, `fullPage: false` took the JPEG from 2.04 MB to 274 KB — a 7.4x cut, versus 15% for the format switch. If you only need to show what the top of the page looked like, set `fullPage: false`. Every output row carries `byteSize` so you can measure this on your own pages.

**Can I screenshot just one element, like a pricing table?** Yes — set `selector` to any CSS selector (e.g. `#pricing-table`). This takes priority over `fullPage`.

**Does it work for pages that need JavaScript to render?** Yes, it uses a real Chromium browser. Set `waitUntil: "networkidle"` for JS-heavy single-page apps that load content after the initial page load. If the page keeps a background connection open (polling, websockets, analytics beacons) `networkidle` can time out even after your content is ready — set `waitForSelector` to a selector that only exists once the real content has rendered (e.g. a chart container or the last row of a table) instead; it's a more precise signal than a fixed delay or network state.

**What if a URL fails to load?** You get a row with `success: false` and an `error` message describing why (timeout, DNS failure, HTTP error, etc.) — the run continues to the next URL and you are not charged for the failure. You do not have to scan the dataset to notice: the run's **status message** in the Console now summarises the outcome (e.g. `9 capture(s) delivered, but: 1 of the 10 target(s) could not be captured…`), and also tells you when a run stopped early on its charge limit or run timeout, skipped duplicate URLs, or ignored an input because of another input you also set (see next question). A run with nothing to report sets no status message at all.

**What happens if I set `html` together with `urls`, `cookies`, or `compareUrl`?** Whichever one loses is silently ignored by the browser work, but you are told: the status message names it (e.g. `Ignored this run (cannot be honored together with the mode you ran): urls, cookies`) and `RUN_SUMMARY.ignoredInputs` carries the same list for a pipeline to check. `compareUrl` wins over `html` (a diff needs two fetched URLs, not one rendered string); when `html` wins instead, it ignores `urls` (one row from the HTML, not one per URL) and `cookies` (there is no real URL for the browser to scope a cookie's domain/path to — `headers` still applies, since those don't need one).

**What if the same URL appears twice in my `urls` list?** It is captured once and charged once. As of build 0.1.32 the Actor de-duplicates the list before any browser work starts and logs `Skipped N duplicate URL(s) in \`urls\` -- each unique URL is captured and charged exactly once.` Before that build, a list pasted from a spreadsheet export, a sitemap dump or two concatenated lists would capture the same page twice and bill two `result` events for a byte-identical screenshot. Matching is on the exact URL string after trimming surrounding whitespace, so `https://x.com/a` and ` https://x.com/a ` collapse. It deliberately does **not** fold case or trailing slashes — `/Path` vs `/path` and `/x` vs `/x/` are treated as different URLs and both captured, because many servers genuinely serve different content at those, and silently dropping one you meant to capture would be the worse failure.

**How do I check whether a deploy changed a page?** Put the production URL in `urls` and the staging/preview URL in `compareUrl`. You get one row per pair with `diffPercent`, `diffPixels` and a diff image where every changed pixel is highlighted. For a *time*-based check (same URL, before vs after), screenshot it now, then on a later run compare the live URL against the stored baseline image's URL. Note the Actor compares two live URLs, not a URL against an uploaded image file.

**Is this diff one real change or noise everywhere?** Read `diffRegions` next to `diffPercent`. `diffRegions` is the count of connected blobs of changed pixels at least `diffRegionMinPixels` (default 4) in size, `diffRegionsLargestPixels` is the biggest blob, and `diffSpecks` is how many sub-floor blobs were dropped. Two diffs with the same percentage can be structurally opposite — a single moved card (`diffRegions: 1`, one large `diffRegionsLargestPixels`) versus antialiasing speckle spread over the whole page (`diffRegions: 0` with a large `diffSpecks`) — and the percentage cannot separate them. Raise `diffRegionMinPixels` to ignore bigger cosmetic churn, or set it to `1` to count every blob including single pixels. Added 2026-10-30 after a reader asked for exactly this on our `diffThreshold` write-up.

**Why do I get a non-zero diff on a page I did not change?** Fonts, antialiasing, lazy-loaded images, carousels, ad slots, timestamps and animations all shift between two loads of the same page. Raise `diffThreshold` (0.2-0.3) to ignore rendering noise, set `waitForSelector` so both captures happen at the same render state, and prefer `fullPage: false` for pages with infinite scroll. A sub-0.1% diff on a dynamic page is usually noise, not a regression.

**Am I charged twice in compare mode?** No. A comparison captures two screenshots and writes three images (baseline, comparison, diff) but charges a single `result` event — $0.002 per comparison row. A comparison that fails returns an error row and is not charged at all.

**How much does `diffThreshold` actually change the reading?** We measured it, not just described the direction: on the same Hacker News vs `example.com` pair, `diffThreshold: 0.02` read **99.75%** different, `0.1` (the default) read **6.22%**, and `0.3` read **4.47%**. Most of the slider's effect sits in the narrow 0.02-0.1 range — below that, near-black and near-white pixel pairs that are merely *different*, not *visibly* different, all count as changed, so two unrelated pages read as "almost entirely different" regardless of how different they actually look. Above 0.1 the reading is comparatively flat. **Mapped the interior too (2026-10-28, same pair): 0.04 reads 23.19%, 0.06 reads 22.97%, 0.08 reads 6.40% — the collapse is two separate steps with a plateau in between, not one smooth slope, so 0.04-0.06 is a trap: it looks meaningfully stricter than the 0.08-0.1 range but reads almost the same as 0.02-level noise.** A same-page control (HN vs itself) confirmed `diffPixels: 0` at both 0.02 and 0.1, ruling out capture jitter as part of any of these readings. If you're comparing two genuinely different pages, stay at 0.08 or above; use 0.02-0.06 only for same-page-over-time checks where you want to catch a single shifted element.

**Can I render my own HTML instead of fetching a URL?** Yes — set `html` to a raw HTML string (e.g. an email template or an Open Graph card you built) and leave `urls` unset; it's rendered directly with no network request.

**Can I capture a page's dark-mode or a different locale/timezone appearance?** Yes — set `colorScheme: "dark"` for pages that style themselves via `prefers-color-scheme`, or `locale`/`timezoneId` for pages that branch on either (date/number formatting, geo-targeted copy, a timestamp rendered in the visitor's local time). All three are plain browser emulation settings, verified by checking the actual rendered pixels/`navigator` values, not just passed through. An invalid `timezoneId` returns a clean error row rather than a silently-wrong capture.

**Can I screenshot through a proxy?** Yes — set `proxyConfiguration` to use Apify Proxy (pick groups/country in the input editor) or paste your own `proxyUrls`. It is **off by default**, because most public pages do not need it and a direct capture is faster. Turn it on when you are capturing a long URL list from one site and hitting per-IP rate limits, or when the page serves different content per country. The Actor draws a fresh IP per URL rather than per run, so the list is spread across the pool. One deliberate exception: in visual diff mode both captures of a pair go through the **same** IP — otherwise a geo-routed page would diff as "changed" when nothing had changed.

**Can I capture a page that needs an API key or my own logged-in session?** Yes — set `headers` for an API key or bearer token (e.g. `{"Authorization": "Bearer ..."}`), or `cookies` to send a session cookie you already have (e.g. `[{"name": "session", "value": "..."}]`). This is for pages you already have a legitimate right to access with your own credentials, like an internal dashboard, a staging environment behind basic headers, or your own account on a site — it does not log in for you or defeat any access control on content you don't already have permission to view. A malformed `headers`/`cookies` entry (missing `name`/`value`) fails the whole run with a clear message rather than a silent per-URL error.

**Can I emulate a different GPS location?** Yes — set `geolocation` to `{"latitude": ..., "longitude": ..., "accuracy": ...}`. This only changes what a page gets back if it calls the browser's own Geolocation API (`navigator.geolocation`) — most pages never do, so it has no visible effect on them. It's for geo-aware dashboards, maps, store locators and "near me" pages that branch on the visitor's coordinates. Verified end to end: a test page that calls `getCurrentPosition()` and renders its result rendered the exact coordinates supplied, not an IP-based guess. An out-of-range latitude/longitude (outside ±90/±180) fails the whole run with a clear message instead of a silently-wrong capture.

## Notes
Only public pages you have a right to view/fetch should be submitted — this Actor does not log you in or bypass a paywall/login you don't already have access to. `headers`/`cookies` let you pass credentials you already hold (an API key, your own session cookie); they do not grant access to anything you couldn't already reach yourself. Issues or feature requests: support@fetchsmith.com. Also available as a hosted API at https://fetchsmith.com

## Related guides
- https://fetchsmith.com/blog/website-screenshot-api-no-key-compared — three free, keyless screenshot endpoints measured: one 403s from a datacenter IP, one serves a 24h-stale cached image unless you ask the right way, one allows 5 requests/day
- https://fetchsmith.com/blog/screenshot-png-vs-jpeg-byte-size-measured — PNG vs JPEG vs viewport cropping on the same page, with the real byte sizes and billing lines
- https://fetchsmith.com/blog/http-only-vs-headless-browser-scraping-cost — when you need a browser at all, timed against HTTP-only extraction
- https://fetchsmith.com/blog/visual-diff-threshold-cliff-not-curve — `diffThreshold` swept 0.02/0.1/0.3 on the same pair: the reading drops from 99.75% to 6.22% in one notch, then barely moves
- https://fetchsmith.com/tools
