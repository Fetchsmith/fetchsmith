import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import * as cheerio from 'cheerio';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
// Reserves room for a billing-critical suffix so it survives Apify's own silent 500-char cut, and
// caps any buyer-controlled free text echoed inline (here, the watch label) so one long value
// can't eat the whole budget. Declared this early because the watch-lock-contention Actor.fail()
// below (acquireWatchLock) can fire before any later const would exist.
const STATUS_MESSAGE_MAX = 500;
// `lastStatusMessage` records the exact clamped text of the most recent status set anywhere in the
// run (c3928 fleet shape), so the webhook payload can carry the same words the Console shows
// instead of counts only. Captured HERE rather than at each call site, which is why every
// `Actor.setStatusMessage` site below is being routed through this helper as part of this port.
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
  const budget = STATUS_MESSAGE_MAX - suffix.length;
  if (msg.length <= budget) {
    lastStatusMessage = msg + suffix;
    return lastStatusMessage;
  }
  const cut = msg.slice(0, budget - 4);
  const lastSpace = cut.lastIndexOf(' ');
  lastStatusMessage = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
  return lastStatusMessage;
};
const echoCap = (s, max = 60) => (s.length > max ? `${s.slice(0, max).trimEnd()}...` : s);
const rawStoreUrls = (input.storeUrls ?? []).map((s) => String(s).trim()).filter(Boolean);
// Dedup by the actual endpoint each URL resolves to, not the raw string — catches the common
// mistake of the same store/collection pasted twice with a different protocol/trailing slash,
// which would otherwise fetch and charge for the same products twice.
const seenEndpoints = new Set();
let duplicateStoreUrls = 0;
const storeUrls = rawStoreUrls.filter((raw) => {
  let key;
  try { key = endpointFor(raw).url; } catch { key = raw; }
  if (seenEndpoints.has(key)) { duplicateStoreUrls += 1; return false; }
  seenEndpoints.add(key);
  return true;
});
const perStore = Math.min(Number(input.maxProductsPerStore ?? 500), 100000);
const maxResults = Math.min(Number(input.maxResults ?? 5000), 200000);
const withDesc = input.includeDescription !== false;
const withVariants = input.includeVariants !== false;
const onlyAvailable = !!input.onlyAvailable;
const detailLevel = input.detailLevel === 'full' ? 'full' : 'basic';
// `includeVariants:false` removes the ONLY container the paid per-variant detail fields can be
// returned in, so pairing it with `detailLevel:"full"` silently drops 6 of the 13 fields that
// level advertises while still charging `productDetail` for every product. Measured live on
// allbirds (cycle 2600): the two runs charge identically ({result:2, productDetail:2}) and the
// per-product half of the enrichment is byte-identical (seoTitle/seoDescription/ratingValue/
// reviewCount/hasSubscriptionOption/subscriptionPlans/totalInventory all land, so the charge is
// still earned), but barcode/inventoryQuantity/inventoryManagement/inventoryTracked/
// inventoryPolicy/quantityRule are unreachable anywhere in the row. Advisory only — the run is
// legitimate and still delivers real paid data, so it must not be downgraded or refused; a buyer
// who only wants the SEO/rating/stock-total half is entitled to ask for exactly this.
if (detailLevel === 'full' && !withVariants) {
  log.warning('"includeVariants": false with "detailLevel": "full" — the per-variant paid fields '
    + '(barcode, inventoryQuantity, inventoryManagement, inventoryTracked, inventoryPolicy, '
    + 'quantityRule) have no variants array to be returned in, so they will NOT appear in any row, '
    + 'yet every product is still charged one "productDetail" event. The per-product detail fields '
    + '(seoTitle, seoDescription, ratingValue, reviewCount, hasSubscriptionOption, '
    + 'subscriptionPlans, totalInventory) DO land. Set "includeVariants": true to receive the '
    + 'per-variant data you are paying for.');
}
const searchQuery = String(input.searchQuery ?? '').normalize('NFC').trim();
const searchWords = searchQuery ? searchQuery.toLowerCase().split(/\s+/).filter(Boolean) : [];
// Price/sale filters work on the SHAPED row (priceMin/priceMax/isOnSale), not on raw Shopify JSON,
// because a product's price is a range across its variants and the sale flag is derived from
// compare-at prices — neither exists as a single field on the raw payload. They therefore run
// after shape() but before charging, so a filtered-out product is never billed.
const numOrNull = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const minPrice = numOrNull(input.minPrice);
const maxPrice = numOrNull(input.maxPrice);
const onSaleOnly = !!input.onSaleOnly;
// Same "already computed, never filterable" shape as minPrice/maxPrice/onSaleOnly (cycle 416):
// discountPercent is derived per-row today but a buyer wanting "at least 30% off" had no way to
// ask for it except onSaleOnly (any discount at all). Reads the shaped item, so it runs alongside
// the other shaped filters below, not with matchesSearch/matchesVendorType.
const minDiscountPercent = numOrNull(input.minDiscountPercent);
const hasShapedFilters = minPrice != null || maxPrice != null || onSaleOnly || minDiscountPercent != null;
// OR-within-list, AND-with-everything-else — same convention as uk-find-a-tender-scraper's
// keywordsAny/regions (cycle 415). searchQuery is AND-of-words across a combined haystack, so it
// cannot express "vendor is Allbirds or Rothy's"; these read the raw payload (vendor/product_type
// are already on every row) so they run alongside matchesSearch, before shape()/charging.
const vendorsFilter = (input.vendors ?? []).map((v) => String(v).normalize('NFC').toLowerCase().trim()).filter(Boolean);
const productTypesFilter = (input.productTypes ?? []).map((t) => String(t).normalize('NFC').toLowerCase().trim()).filter(Boolean);
// Computed once, not per store/URL — every input above is a module-level const, so the list of
// which filters are actually active cannot change across the run. Shared by the per-store
// "filtered out" warning and the aggregate status message below, so neither can name a filter
// the buyer didn't set (the c5748-class bug: a hardcoded field list in a buyer-facing message
// claims every possible filter fired, even when only one was set).
const activeFilters = [
  ...(onlyAvailable ? ['"onlyAvailable"'] : []),
  ...(searchWords.length ? ['"searchQuery"'] : []),
  ...(vendorsFilter.length ? [`"vendors" (${vendorsFilter.join(', ')})`] : []),
  ...(productTypesFilter.length ? [`"productTypes" (${productTypesFilter.join(', ')})`] : []),
  ...(minPrice != null ? [`"minPrice" (${minPrice})`] : []),
  ...(maxPrice != null ? [`"maxPrice" (${maxPrice})`] : []),
  ...(onSaleOnly ? ['"onSaleOnly"'] : []),
  ...(minDiscountPercent != null ? [`"minDiscountPercent" (${minDiscountPercent})`] : []),
];
if (!storeUrls.length) await Actor.fail('Provide at least one store URL.');
if (duplicateStoreUrls) log.info(`Skipped ${duplicateStoreUrls} duplicate storeUrls entr${duplicateStoreUrls === 1 ? 'y' : 'ies'} (same endpoint already queued).`);

// ---- watch mode -----------------------------------------------------------
// A Shopify catalog is a SNAPSHOT, not a stream of events (unlike reviews/tenders, where the
// house watch pattern can key on "id we have never delivered"). Re-running the same store daily
// returns the same rows and re-charges for all of them, so the useful watch here is a DIFF: what
// is new, what changed price, what came back in stock. The baseline therefore stores a small
// value per product (price + availability), not just an id.
const watchLabel = String(input.watchLabel ?? '').trim();
const watchMode = watchLabel.length > 0;
const WATCH_EVENTS = ['new', 'priceDrop', 'priceIncrease', 'wentOnSale', 'saleEnded', 'backInStock', 'outOfStock', 'delisted'];
const watchEventsInput = (input.watchEvents ?? []).map((e) => String(e).trim()).filter(Boolean);
const unknownWatchEvents = watchEventsInput.filter((e) => !WATCH_EVENTS.includes(e));
if (unknownWatchEvents.length) log.warning(`Ignoring unknown watchEvents value(s): ${unknownWatchEvents.join(', ')}. Valid values: ${WATCH_EVENTS.join(', ')}.`);
const watchEvents = new Set(watchEventsInput.filter((e) => WATCH_EVENTS.includes(e)));
if (!watchEvents.size) for (const e of WATCH_EVENTS) watchEvents.add(e);
if (!watchMode && watchEventsInput.length) log.warning('"watchEvents" only applies when "watchLabel" is set — this run is a normal one-off scrape and returns every matching product.');
const webhookUrlRaw = String(input.webhookUrl ?? '').trim();
let webhookUrl = null;
if (webhookUrlRaw) {
  try {
    const parsed = new URL(webhookUrlRaw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') webhookUrl = parsed.toString();
    else log.warning(`webhookUrl "${webhookUrlRaw}" is not http(s); ignoring.`);
  } catch {
    log.warning(`webhookUrl "${webhookUrlRaw}" is not a valid URL; ignoring.`);
  }
}
const WATCH_STORE = 'fetchsmith-shopify-products-watch';
const WATCH_KEEP = 30000; // bound the record size; least-recently-seen products fall off first
// Only the filters that decide WHICH products a run can see belong in the fingerprint. Changing
// one of them means a different watched set, so it must start its own baseline; detailLevel /
// includeDescription / includeVariants only change the shape of a delivered row and must not
// reset anyone's baseline. storeUrls is deliberately NOT in here — adding a store to an existing
// label baselines that one store (below) instead of throwing away the whole history.
function watchKeyFor(label) {
  const criteria = JSON.stringify([onlyAvailable, searchQuery, vendorsFilter, productTypesFilter, minPrice, maxPrice, onSaleOnly, minDiscountPercent]);
  let h = 5381;
  for (let i = 0; i < criteria.length; i++) h = ((h * 33) ^ criteria.charCodeAt(i)) >>> 0;
  const fp = h.toString(36);
  const safe = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'watch';
  return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}
// Overlapping input URLs are normal, not a mistake: "/collections/all" plus "/collections/mens",
// or two categories that share products, put the SAME product in two feeds. Each result is a
// billable event, so a product must be returned — and charged — once per run. Keyed by
// origin + id, never by id alone: two different stores are two different products even in the
// (practically impossible) case that Shopify hands them the same id.
const seenProducts = new Map(); // `${origin}\n${id}` -> the input URL that delivered it first
const productKey = (origin, id) => `${origin}\n${id}`;
let duplicateProducts = 0;
const rawForEndpoint = new Map(); // endpoint URL -> the input URL the buyer actually typed
let watchStore = null;
let watchKey = null;
let watchRecord = null;
const watchPrev = new Map(); // productId -> { price, avail, store, handle } as of the last run under this label
const watchNow = new Map(); // productId -> { price, avail, store, handle } seen in THIS run
const seededStores = new Set(); // endpoint URLs already baselined under this label
// A product missing from this run is only "delisted" if the run can PROVE it walked that store's
// whole feed — otherwise a scan cap, a maxResults stop, the time budget or a mid-sweep error would
// bill the buyer for a catalog that is still there. Populated only for stores whose paged sweep ran
// to the end of the feed: endpoint URL -> every product id the feed returned, BEFORE any filter (a
// product that is still on the store but no longer matches "maxPrice" is not delisted).
const watchStoreSweeps = new Map();
// Guard against the one benign case that looks exactly like a mass delist: a collection emptied or
// re-scoped. Above this share (and above the floor, so a genuinely tiny store can still fully
// close) the run reports nothing and charges nothing rather than guessing.
const DELIST_SUSPICIOUS_SHARE = 0.5;
const DELIST_SUSPICIOUS_MIN = 25;
const watchDeliveredDelisted = new Set(); // reported gone -> dropped from the baseline so it is not re-reported
let watchUnchanged = 0;
let watchEventsFiltered = 0; // a real change the buyer's watchEvents list excluded
let watchSeededThisRun = 0; // rows recorded as baseline instead of delivered
const watchCounts = Object.fromEntries(WATCH_EVENTS.map((e) => [e, 0]));

// Per-label lock against OVERLAPPING RUNS of the same watch label (h288, cycle 2325, ported here
// cycle 2329). The baseline is read once near the top of a run and written once near the bottom
// (saveWatchRecord), so two runs sharing a label+fingerprint both read the same watchPrev, both
// decide the same products are new/changed, and both charge for them -- a real cross-run double
// charge. Kept as a SEPARATE KV record (`${key}__lock`) so a lock write can never corrupt or
// truncate the real baseline. Taken BEFORE the baseline getValue, so a blocked run reads nothing
// and charges nothing. This Actor's only Actor.fail() call (line 48) sits above this entire block,
// and every per-store error (the `try`/`catch` around the storeUrls loop, ~line 737-865) is caught
// into erroredStores rather than ending the run -- so saveWatchRecord() has exactly ONE call site
// and the lock needs exactly ONE release point, with no mid-run exit able to skip it. Same scope
// and tradeoff as the other 3 ported Actors: not true compare-and-swap (the Apify KV API exposes
// no If-Match to the SDK), and a run that crashes without releasing the lock self-heals via TTL.
const WATCH_LOCK_TTL_MS = 2 * 60 * 60 * 1000;
let watchLockKey = null;
let watchLockHeld = false;

async function acquireWatchLock(store, storeKey, label) {
  watchLockKey = `${storeKey}__lock`;
  const existingLock = await store.getValue(watchLockKey);
  if (existingLock && typeof existingLock.lockedAt === 'string') {
    const age = Date.now() - new Date(existingLock.lockedAt).getTime();
    if (age >= 0 && age < WATCH_LOCK_TTL_MS) {
      await Actor.fail(clampStatusMessage(
        `Watch label "${echoCap(label)}" is already being processed by another run (started ${existingLock.lockedAt}`
        + `${existingLock.runId ? `, run ${existingLock.runId}` : ''}).`,
        ' Running the same watch label concurrently would read the same baseline twice and charge you twice for '
        + 'the same new/changed products, so this run stopped before reading or charging anything. Wait for the '
        + `other run to finish and try again (a stuck lock from a crashed run self-expires after ${Math.round(WATCH_LOCK_TTL_MS / 60000)} minutes).`,
      ));
    }
  }
  await store.setValue(watchLockKey, { lockedAt: new Date().toISOString(), runId: Actor.getEnv().actorRunId ?? null });
  watchLockHeld = true;
}

async function releaseWatchLock(store) {
  if (watchLockHeld && watchLockKey) {
    await store.setValue(watchLockKey, null);
    watchLockHeld = false;
  }
}

if (watchMode) {
  watchStore = await Actor.openKeyValueStore(WATCH_STORE);
  const { key, fingerprint } = watchKeyFor(watchLabel);
  watchKey = key;
  await acquireWatchLock(watchStore, key, watchLabel);
  const existing = await watchStore.getValue(key);
  if (existing && Array.isArray(existing.products)) {
    watchRecord = existing;
    // storeIdx/handle (elements 4 and 5) were added later: records written before that are
    // 3-element tuples, so their products have no store attribution and can never be reported as
    // delisted. onSale (element 6) is newer still: records written before it have `onSale`
    // undefined here, read as null ("unknown") below — same as a fresh product with no baseline
    // sale state, so it just can't trigger wentOnSale/saleEnded until this run's own value is saved.
    const storeList = (existing.seededStores ?? []).map(String);
    for (const [id, price, avail, storeIdx, handle, onSale] of existing.products) {
      const watchBaselineEntry = { // bookkeeping, not a dataset row (see bin/check-code-fields)
        price: price ?? null,
        avail: avail == null ? null : !!avail,
        onSale: onSale == null ? null : !!onSale,
        store: typeof storeIdx === 'number' ? storeList[storeIdx] ?? null : null,
        handle: handle ?? null,
      };
      watchPrev.set(String(id), watchBaselineEntry);
    }
    for (const s of storeList) seededStores.add(s);
    log.info(
      `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
      + `${watchPrev.size} product(s) across ${seededStores.size} store URL(s). This run returns only products that are new `
      + `or whose price/availability/sale status changed (events: ${[...watchEvents].join(', ')}); unchanged products are not pushed and not charged.`,
    );
  } else {
    watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
    log.info(
      `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
      + 'It records each product\'s price, availability and sale status and returns NOTHING (nothing is charged). The next run under '
      + 'the same label returns the differences.',
    );
  }
}
async function saveWatchRecord() {
  if (!watchMode || !watchStore) return;
  // Products not seen this run (deeper than the scan cap, or filtered out) keep their old baseline
  // — a truncated sweep must not make the next run re-announce them as "new". The exception is a
  // product already DELIVERED as delisted: keeping it would re-report it on every later run.
  const storeList = [...seededStores];
  const storeIdxOf = new Map(storeList.map((s, i) => [s, i]));
  const row = (id, v) => {
    const idx = v.store != null ? storeIdxOf.get(v.store) : undefined;
    return [id, v.price, v.avail == null ? null : v.avail ? 1 : 0, idx ?? null, v.handle ?? null, v.onSale == null ? null : v.onSale ? 1 : 0];
  };
  const merged = [];
  for (const [id, v] of watchPrev) if (!watchNow.has(id) && !watchDeliveredDelisted.has(id)) merged.push(row(id, v));
  for (const [id, v] of watchNow) merged.push(row(id, v));
  const kept = merged.slice(-WATCH_KEEP);
  await watchStore.setValue(watchKey, {
    ...watchRecord,
    label: watchLabel,
    fingerprint: watchRecord.fingerprint,
    lastRunAt: new Date().toISOString(),
    runCount: (watchRecord.runCount ?? 0) + 1,
    seededStores: storeList,
    productCount: kept.length,
    products: kept,
  });
  if (merged.length > kept.length) log.warning(`Watch baseline capped at ${WATCH_KEEP} products — ${merged.length - kept.length} least-recently-seen product(s) dropped; they may be reported as "new" if they reappear.`);
}
// Records the product in this run's baseline and decides whether it is a deliverable change.
// Returns null for "record it, do not push and do not charge".
function watchVerdict(item, storeSeeding, storeUrl) {
  const id = String(item.id);
  const watchBaselineEntry = { price: item.priceMin, avail: item.available, onSale: item.isOnSale, store: storeUrl, handle: item.handle ?? null }; // bookkeeping, not a dataset row
  watchNow.set(id, watchBaselineEntry);
  if (storeSeeding) { watchSeededThisRun += 1; return null; }
  const prev = watchPrev.get(id);
  const changes = [];
  if (!prev) changes.push('new');
  else {
    // Unknown price or unknown availability (null) is "we could not tell", never an event —
    // same rule the rest of this Actor uses for null availability.
    if (prev.price != null && item.priceMin != null && prev.price !== item.priceMin) changes.push(item.priceMin < prev.price ? 'priceDrop' : 'priceIncrease');
    // A markdown applied or lifted without the current price itself moving (a store adds/removes
    // a compare-at "was" price) is otherwise invisible to the price check above — only reported
    // when priceMin did NOT already produce a priceDrop/priceIncrease for this row, so a price
    // change that also flips the sale flag isn't double-reported as two separate events.
    if (!changes.length && prev.onSale === false && item.isOnSale === true) changes.push('wentOnSale');
    if (!changes.length && prev.onSale === true && item.isOnSale === false) changes.push('saleEnded');
    if (prev.avail === false && item.available === true) changes.push('backInStock');
    if (prev.avail === true && item.available === false) changes.push('outOfStock');
  }
  if (!changes.length) { watchUnchanged += 1; return null; }
  const wanted = changes.filter((c) => watchEvents.has(c));
  if (!wanted.length) { watchEventsFiltered += 1; return null; }
  for (const c of wanted) watchCounts[c] += 1;
  return {
    watchLabel,
    watchChange: wanted[0],
    watchChanges: wanted,
    previousPriceMin: prev?.price ?? null,
    previousAvailable: prev ? prev.avail : null,
    previousIsOnSale: prev ? prev.onSale : null,
    priceChange: prev?.price != null && item.priceMin != null ? Math.round((item.priceMin - prev.price) * 100) / 100 : null,
  };
}

// Some storefronts rate-limit or geo-gate products.json by IP, so routing through Apify Proxy
// USED to be the better default. It is not any more: as of 2026-11-04 Shopify answers 403 to the
// shared DATACENTER pool on storefronts that return 200 to a plain connection (measured same
// cycle, same build, minutes apart: allbirds.com and deathwishcoffee.com both 403 via
// `useApifyProxy: true` and both 200 with the proxy off; gymshark.com 403s either way because it
// is genuinely bot-protected at the store level). (2026-11-29: re-run live through this Actor,
// gymshark.com still 403'd direct + the first 2 residential attempts, but the 3rd residential
// session got through with real products — moved from fully-blocked to merely-throttled. 2026-12-06:
// re-run live again, TWO separate runs four minutes apart — back to fully-blocked, direct + all 3
// residential attempts 403'd both times, zero products. Same store, both states within 8 days: this
// genuinely flips run to run rather than settling, so neither reading is "the" current truth.) The old default
// therefore turned WORKING stores into 0-product runs for anyone who just clicked Start, so the
// default is now a direct
// connection and the proxy is opt-in for the cases it still helps (per-IP rate limits, and
// country-specific residential groups for local prices/currency).
let proxyUrlFor = async () => undefined;
// Whether a proxy actually ended up in use, so the 401/403/429 advice below points at the step the
// buyer has NOT already taken: enabling the proxy when it is off (now the default), or switching to
// the residential group when a datacenter proxy is already in play.
let proxyInUse = false;
// ...and WHICH group, because `proxyInUse` alone is not enough to honour that promise. Measured
// live cycle 2936 on bodybuilding.com with `apifyProxyGroups: ['RESIDENTIAL']` explicitly set: the
// store 429'd anyway and the advice still read "switch proxyConfiguration to the RESIDENTIAL group
// ... (the shared datacenter pool this run used is rate-limited by some storefronts)" — a step the
// buyer had already taken AND a false statement about which pool the run used. The group is read
// from the buyer's own input rather than from the SDK's proxy object (which exposes no group
// getter); the lazy 403 residential FALLBACK below is deliberately not counted here, since the
// advice is about what the buyer should change in `proxyConfiguration`, not what we retried
// internally — and that fallback only ever fires when `proxyInUse` is false.
const residentialInUse = (input.proxyConfiguration?.apifyProxyGroups ?? [])
  .some((g) => String(g).toUpperCase() === 'RESIDENTIAL');
try {
  const proxyConfiguration = await Actor.createProxyConfiguration(input.proxyConfiguration ?? { useApifyProxy: false });
  if (proxyConfiguration) {
    proxyUrlFor = (sessionId) => proxyConfiguration.newUrl(sessionId);
    proxyInUse = true;
    log.info('Using Apify Proxy for storefront requests.');
  }
} catch (e) {
  log.warning(`Proxy unavailable (${e.message}) — continuing with a direct connection.`);
}
// As of 2026-11-0{4,6} Shopify/Cloudflare's WAF has started 403ing the direct connection itself
// on some storefronts (allbirds.com measured live), not just the shared datacenter proxy pool —
// so the "direct by default" fix above no longer self-heals those stores on its own. Rather than
// flip the global default again (the datacenter pool 403s too, per the comment above, so that
// would just trade one blocked IP for another), lazily build a RESIDENTIAL proxy config ONLY the
// first time a direct request actually 403s, and reuse it — paid for only by the stores that need
// it, never by the (still-majority) stores direct serves fine. Scoped to the default/direct case
// only: when the buyer already set their own proxyConfiguration (`proxyInUse`), the 403 advice
// above already tells them to switch groups themselves rather than silently overriding their choice.
let residentialProxyConfigPromise = null;
async function residentialProxyUrlFor(sessionId) {
  if (!residentialProxyConfigPromise) {
    residentialProxyConfigPromise = Actor.createProxyConfiguration({ useApifyProxy: true, apifyProxyGroups: ['RESIDENTIAL'] })
      .catch((e) => { log.warning(`Residential proxy fallback unavailable (${e.message}).`); return null; });
  }
  const pc = await residentialProxyConfigPromise;
  return pc ? pc.newUrl(sessionId) : undefined;
}
// A single residential IP is not a guaranteed bypass — measured live cycle 3065, 1 of 3 one-shot
// `residentialProxyUrlFor()` calls (no sessionId, so Apify's gateway picks any residential exit
// without stickiness) against allbirds.com still came back 403. The old code tried exactly one
// session and, if that one happened to be blocked too, surfaced the 403 to the buyer even though
// the RESIDENTIAL group itself works fine (verified live: `GET /v2/users/me` → `plan.availableProxyGroups`
// only lists reserved/dedicated pools and omits RESIDENTIAL, but that field is NOT "can I use this
// group" — `enabledPlatformFeatures` includes `PROXY_RESIDENTIAL` and the plan carries a real
// `maxMonthlyResidentialProxyGbytes: 10` allowance at `PROXY_RESIDENTIAL_TRANSFER_GBYTES: $8/GB`
// beyond it, and a live request through the group returned 200). An explicit counter forces a
// genuinely NEW session (new exit IP) on every retry instead of hoping the implicit no-session
// call happens to rotate. Bandwidth risk is low: a blocked attempt's response is a small
// bot-check page, not the real catalog, and only the one attempt that finally succeeds pays for
// the full page.
let residentialSessionCounter = 0;
const freshResidentialUrl = () => residentialProxyUrlFor(`r${(residentialSessionCounter += 1)}`);
const RESIDENTIAL_FALLBACK_ATTEMPTS = 3;
// Origins confirmed this run to 403 a direct connection — once known, every further request to
// that origin goes straight to the residential retry instead of paying for a doomed direct
// attempt first (a blocked origin blocks every page of that store, not just the first).
const residentialFallbackOrigins = new Set();

// Many stores x many pages is strictly sequential (each request up to 40s + 2 retries), so a run
// can approach the platform timeout with stores still queued. A hard kill there returns nothing
// to the customer even though partial results already exist in the dataset. Stop proactively with
// a safety margin and flush what's collected instead — same pattern as google-news-scraper.
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
let timeBudgetExceeded = false;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() {
  if (remainingMs() <= 0) { timeBudgetExceeded = true; return false; }
  return true;
}

let pushed = 0;
// A throw from Actor.pushData() right after a successful Actor.charge() is the fleet-wide c4348
// shape (`NEW c4394a`): with no local try/catch here, the throw would propagate up into the
// per-store `catch (e)` around the walk below, which files it into `erroredStores` with a reason
// like "may not be Shopify, or products.json is disabled" -- a false claim about a charged-and-lost
// row that was actually our own save failure, not anything wrong with the store. Catching it here
// instead stops the run cleanly (same `return false` shape as the PPE-budget-exhausted branch
// above it) and records the real cause where every cascade downstream can read it.
let pushCrashError = null;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
async function pushResult(item) {
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'result', count: 1 });
    if (r.chargedCount === 0) return false; // user's budget exhausted: never push unpaid items
    try {
      await Actor.pushData(item); pushed += 1;
    } catch (err) {
      pushCrashError = `This run was charged for 1 result that then failed to save `
        + `(${err.message}). Apify settles a charge the instant it is made with no in-run way `
        + `to reverse it, so this charge cannot be undone here -- if it needs reviewing, `
        + `contact Apify support from this Actor's page in Apify Console. Stopping the run now `
        + `rather than risk this happening again unseen.`;
      return false;
    }
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1; // non-PPE run (e.g. developer test): no charging
  return pushed < maxResults;
}
// Shopify's localization layer strips `compare_at_price` out of the JSON endpoints when the
// request carries an Accept-Language header (some stores only: brooklinen.com returns 760
// variants with a compare price without it and 0 with it; allbirds/rothys are unaffected).
// got-scraping's header generator always adds one, so send an explicit empty value to suppress
// it — omitting the key lets the generator put its own back. Without this, `compareAtPrice`
// and `isOnSale` are silently wrong (null/false) on affected stores.
// got's own `retry` only fires for a fixed errorCodes list that does not include the
// connection-establishment faults (ERR_HTTP2_ERROR / HPE_INVALID_CONSTANT) measured live on
// this same got-scraping version in cycle 616 — about 1 in 4 fresh connections. Without an
// outer retry, one blip drops the rest of a store's pages (see fetchProductsPage), silently
// truncating a paid catalog instead of erroring loudly. Retry connection-level throws a
// handful of times before giving up; a thrown storefront HTTP status (throwIfStorefrontError,
// called by the caller after this resolves) is a separate, later step and is never retried here.
// timeBudgetOk() is only consulted between stores/pages, so it can pass with 45s left and then
// hand control to one call worth minutes: got applies `timeout.request` PER attempt, so 40000 x
// (1 + retry.limit 2) is 120s of wall clock, x this outer 3-attempt loop is up to ~360s against a
// 45s margin — the run gets hard-killed as TIMED-OUT and the customer gets nothing back instead of
// the partial catalog already in the dataset. Clamp every request to the time actually left,
// including got's internal retries, so no single call can outlive the run (same defect class fixed
// on google-news-scraper c712, substack-scraper c713, apple-podcasts-scraper c714, ats-jobs-scraper c715).
const MIN_REQUEST_MS = 3000; // below this a request is not worth starting; stop instead
// `proxyUrlOverride` lets a caller force a specific proxy URL (the residential fallback) instead
// of the run's configured `proxyUrlFor()` — undefined means "use the normal default".
const request = async (url, headers, proxyUrlOverride) => {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const left = remainingMs();
    if (left <= MIN_REQUEST_MS) {
      timeBudgetExceeded = true;
      throw lastErr ?? new Error('run time budget exhausted before the request could be made');
    }
    const perRequest = Math.max(MIN_REQUEST_MS, Math.min(40000, left));
    // Allow only as many got-internal attempts as fit in what's left.
    const retryLimit = Math.max(0, Math.min(2, Math.floor(left / perRequest) - 1));
    try {
      // got's own `timeout.request` never fires on a hanging proxy CONNECT — got-scraping's H1
      // proxy agent issues that tunnel as its own untimed, uncancellable nested http(s).request()
      // (cycle 1893 repro on trademark-search-scraper). AbortSignal tears the socket down
      // externally instead, so it still fires.
      return await gotScraping({ url, timeout: { request: perRequest }, retry: { limit: retryLimit }, proxyUrl: proxyUrlOverride !== undefined ? proxyUrlOverride : await proxyUrlFor(), headers: { accept: 'application/json,text/html', ...headers }, signal: AbortSignal.timeout(perRequest) });
    } catch (e) {
      lastErr = e;
      if (attempt < 3 && remainingMs() > MIN_REQUEST_MS) {
        log.warning(`${url}: attempt ${attempt}/3 failed (${e.message}) — retrying.`);
        await new Promise((r) => setTimeout(r, Math.min(attempt * 1000, Math.max(0, remainingMs() - MIN_REQUEST_MS))));
      }
    }
  }
  throw lastErr;
};
// `extraHeaders` (c4304) lets the detail routes reuse this whole escalation path while still
// sending their own Accept (they need the rendered page / the `.js` JSON, not products.json).
// The `accept-language: ''` suppression stays unconditional — it is about compare_at_price, which
// matters on every route that returns variants.
const fetchOnce = async (url, proxyUrlOverride, extraHeaders) => {
  try { return await request(url, { 'accept-language': '', ...extraHeaders }, proxyUrlOverride); }
  catch (e) { return request(url, { ...extraHeaders }, proxyUrlOverride); } // a store that rejects the empty header still gets served, just without sale prices
};
const http = async (url, extraHeaders) => {
  const origin = new URL(url).origin;
  // Already confirmed this run that `origin` 403s a direct connection — skip straight to the
  // residential retries instead of paying for a doomed direct attempt on every subsequent page.
  const cached = !proxyInUse && residentialFallbackOrigins.has(origin);
  let res = cached ? undefined : await fetchOnce(url, undefined, extraHeaders);
  // got-scraping doesn't throw on 4xx (see throwIfStorefrontError below), so a 403 shows up as a
  // normal response here, not an exception — safe to inspect res.statusCode directly. Only
  // self-heal the default/direct case; a buyer-configured proxy already gets its own "switch
  // groups" advice in STOREFRONT_STATUS[403] instead of a silent override of their choice.
  if (cached || (res.statusCode === 403 && !proxyInUse)) {
    if (!cached) {
      residentialFallbackOrigins.add(origin);
      log.warning(`${origin}: 403 on a direct connection — escalating to the RESIDENTIAL proxy group (and routing the rest of this store's requests through it too).`);
    }
    for (let i = 0; i < RESIDENTIAL_FALLBACK_ATTEMPTS; i += 1) {
      const residentialUrl = await freshResidentialUrl();
      if (!residentialUrl) break; // group truly unavailable this run — stop early, report what we have
      res = await fetchOnce(url, residentialUrl, extraHeaders);
      if (res.statusCode !== 403) return res;
      if (i < RESIDENTIAL_FALLBACK_ATTEMPTS - 1) {
        log.warning(`${origin}: residential attempt ${i + 1}/${RESIDENTIAL_FALLBACK_ATTEMPTS} also 403'd — trying a fresh session.`);
      }
    }
    // Either every residential session also 403'd, or the group was unavailable this run and we
    // skipped the direct attempt above (`cached`) — either way `res` may still be undefined here
    // only in the skipped-direct-and-no-residential-at-all case. Get one real response to report.
    if (res === undefined) res = await fetchOnce(url, undefined, extraHeaders);
  }
  return res;
};
// Courtesy robots.txt check (`NEW c4373a`): fetched and cached once per origin, so a store that
// customizes its own robots.txt to disallow a path we'd otherwise fetch gets that URL skipped
// instead of fetched anyway. This is a good-citizenship opt-out, not a contract requirement --
// Shopify's ToS never ties a merchant's robots.txt to the platform terms -- and only the
// `User-agent: *` group is honored, since we never declare a specific bot token. Confirmed live
// 2026-12-09: most Shopify-default robots.txt files (allbirds.com, brooklinen.com) carry no such
// restriction, but a minority of merchants customize it (gymshark.com disallows
// `/collections/*/products*`, which pattern-matches this Actor's own collection-products.json
// call shape). Deliberately a simplified parser (longest-match wins, first-wins on an exact tie)
// -- good enough for a courtesy opt-out, not a claim of full robots.txt-spec compliance.
const ROBOTS_MAX_MS = 5000;
const robotsCache = new Map(); // origin -> wildcard-group rules[], or null (no restriction / unreadable -- fail open)
function compileRobotsRule(type, pattern) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp(`^${body.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}${anchored ? '$' : ''}`);
  return { type, re, specificity: body.length };
}
async function robotsRulesFor(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rules = null;
  if (remainingMs() > ROBOTS_MAX_MS + MIN_REQUEST_MS) {
    try {
      const res = await gotScraping({ url: `${origin}/robots.txt`, timeout: { request: ROBOTS_MAX_MS }, retry: { limit: 0 }, proxyUrl: await proxyUrlFor(), headers: { accept: 'text/plain,*/*' }, signal: AbortSignal.timeout(ROBOTS_MAX_MS) });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        let agents = [];
        let groupHasRule = false;
        const parsed = [];
        for (const line of res.body.split('\n')) {
          const m = line.replace(/#.*/, '').trim().match(/^(user-agent|disallow|allow)\s*:\s*(.*)$/i);
          if (!m) continue;
          const [, field, value] = m;
          if (/^user-agent$/i.test(field)) {
            if (groupHasRule) { agents = []; groupHasRule = false; }
            agents.push(value.trim().toLowerCase());
          } else if (value.trim() && agents.includes('*')) {
            groupHasRule = true;
            parsed.push(compileRobotsRule(field.toLowerCase(), value.trim()));
          } else {
            groupHasRule = true;
          }
        }
        rules = parsed.length ? parsed : null;
      }
    } catch { /* unreadable robots.txt -- fail open, this is a courtesy check, not the core fetch */ }
  }
  robotsCache.set(origin, rules);
  return rules;
}
async function robotsDisallows(origin, pathname) {
  const rules = await robotsRulesFor(origin);
  if (!rules) return false;
  let best = null;
  for (const r of rules) {
    if (r.re.test(pathname) && (!best || r.specificity > best.specificity)) best = r;
  }
  return best?.type === 'disallow';
}
const textOf = (html) => (html ? cheerio.load(html).text().replace(/\s+/g, ' ').trim() : null);

// A 200 carrying `{"products":[]}` is ambiguous: it is exactly what a genuinely empty store or a
// disabled endpoint returns, but Shopify's edge also serves it transiently (stale empty page cache,
// or a rate-limited datacenter IP answered 200-with-nothing instead of 429). The nightly health
// check hit that on allbirds.com — a store with 250+ live products — and the run told the customer
// "empty store". Only page 1 is ambiguous (a later page legitimately runs out), so re-confirm zero
// there before believing it. Costs nothing on the normal path, and each attempt gets a fresh proxy
// IP because proxyUrlFor() is called per request with no session id.
const EMPTY_PAGE_RETRIES = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ...but a zero-product result is only ambiguous on a 2xx. Measured 2026-09-21 against real hosts:
// Shopify's status code already says exactly what is wrong, and got-scraping does NOT throw on 4xx.
// Two of those bodies are valid JSON with no `products` key (402 -> `{"errors":"Unavailable Shop"}`,
// 404 -> `{"errors":"Not Found"}`), so they used to parse cleanly, yield [], and reach the customer
// as "Shopify returned zero products ... empty store/collection ... not a scrape failure" — after
// two pointless retries and 6s of sleeps. A typo'd domain was reported as an empty store. A 401
// sends an EMPTY body, which surfaced as a raw "Unexpected end of JSON input". Check the status
// first and say the actual reason.
const STOREFRONT_STATUS = {
  401: 'this storefront is password-protected (Shopify 401) — the merchant has an "Opening soon"/password page up, so products.json is not public. Ask them for the storefront password, or drop this URL.',
  402: 'this store is frozen or closed (Shopify 402 "Unavailable Shop") — the merchant\'s plan lapsed. There is nothing to scrape, and this is not a failure on our end.',
  // The proxy-dependent half of the 403/429 advice is resolved against `proxyInUse` (set above, so
  // it is already known here) rather than assuming a default, so the tool never tells a buyer to
  // take a step they have already taken. Since the default flipped to a direct connection
  // (2026-11-04) the direct case no longer needs to tell the buyer to "enable proxyConfiguration"
  // at all — `http()` already auto-escalates through RESIDENTIAL_FALLBACK_ATTEMPTS fresh sessions
  // on a direct 403 before this message is ever reached, so a buyer-facing 403 here means that
  // ALL of those sessions were also blocked, not that a step remains undone. When a datacenter
  // proxy IS already in play the useful next step is still a different group, since `http()`'s
  // auto-escalation only fires on the direct path (`!proxyInUse`).
  403: `this storefront refused the request (403) — a bot check or a geo/IP block, not a missing endpoint. ${residentialInUse ? 'The RESIDENTIAL proxy group was already in use, so there is no cleaner pool to switch to: this store blocks at the store level. Try a country-specific residential group, or drop this URL.' : proxyInUse ? 'A proxy was already in use, so switch proxyConfiguration to the RESIDENTIAL group to get a different IP.' : `We already auto-escalated through ${RESIDENTIAL_FALLBACK_ATTEMPTS} different RESIDENTIAL IP sessions and this store blocked all of them — a persistent, store-level block rather than one bad IP. Re-running later sometimes clears it (Shopify/Cloudflare's edge rules change), or drop this URL.`}`,
  404: 'there is no Shopify store at this URL (404 "Not Found") — check the domain/handle for a typo, or the store has been deleted.',
  429: `this storefront rate-limited us (429) — a transient per-IP throttle, not a missing or disabled products.json. Re-run with fewer storeUrls${residentialInUse ? ', or simply retry: the RESIDENTIAL group was already in use, so there is no less-throttled group to switch to and the throttle lifts on its own' : proxyInUse ? ', or switch proxyConfiguration to the RESIDENTIAL group so each request comes from a different IP (the shared datacenter pool this run used is rate-limited by some storefronts)' : ', or with proxyConfiguration enabled so each request comes from a different IP'}.`,
};
const throwIfStorefrontError = (res) => {
  const code = res.statusCode;
  if (code >= 200 && code < 300) return res;
  const e = new Error(STOREFRONT_STATUS[code] ?? `this storefront answered HTTP ${code} instead of product JSON.`);
  e.storefrontStatus = code;
  throw e;
};
// A 429/503 on page 1 is strictly LESS ambiguous than a 200-with-empty-array (the status says
// outright "this was rejected, not served"), yet before this fix it got zero retries while the
// ambiguous empty-array case got EMPTY_PAGE_RETRIES — the nightly health probe hit exactly this
// on allbirds.com (2026-10-19, run bK1TNEZ1NAgPCyw1G) and the Actor correctly diagnosed the 429
// but still had to tell the buyer to manually re-run, when a fresh proxy IP (which the next
// attempt gets for free — proxyUrlFor() carries no session id) clears it most of the time. Only
// 429/503 are retried: both are proxy-IP-dependent rate/capacity signals, unlike 401/402/403/404
// which are durable per-store conditions that a different IP will not change.
const RETRYABLE_STOREFRONT_STATUS = new Set([429, 503]);
const fetchProductsPage = async (ep, page) => {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = throwIfStorefrontError(await http(`${ep.url}?limit=250&page=${page}`));
    } catch (e) {
      if (page === 1 && RETRYABLE_STOREFRONT_STATUS.has(e.storefrontStatus) && attempt < EMPTY_PAGE_RETRIES
          && remainingMs() > 2000 * (attempt + 1) + MIN_REQUEST_MS) {
        log.warning(`${ep.origin}: page 1 answered HTTP ${e.storefrontStatus} — retrying with a fresh proxy IP (attempt ${attempt + 2}/${EMPTY_PAGE_RETRIES + 1}).`);
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw e;
    }
    const products = JSON.parse(res.body).products ?? [];
    if (products.length || page !== 1 || attempt >= EMPTY_PAGE_RETRIES) return products;
    // The re-confirm is a nicety, not the result: never let its sleep + extra request push the run
    // past the deadline. Needs room for the sleep AND the request it is about to make.
    if (remainingMs() <= 2000 * (attempt + 1) + MIN_REQUEST_MS) {
      timeBudgetExceeded = true;
      log.warning(`${ep.origin}: zero products on page 1 — skipping the re-check, the run is out of time.`);
      return products;
    }
    log.warning(`${ep.origin}: zero products on page 1 — re-checking (attempt ${attempt + 2}/${EMPTY_PAGE_RETRIES + 1}) in case Shopify served a transient empty response.`);
    await sleep(2000 * (attempt + 1));
  }
};

function endpointFor(raw) {
  const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  const origin = `${u.protocol}//${u.host}`;
  const col = u.pathname.match(/\/collections\/([^/]+)/)?.[1];
  const prod = u.pathname.match(/\/products\/([^/]+)/)?.[1];
  if (prod) return { origin, kind: 'product', url: `${origin}/products/${prod}.json` };
  if (col) return { origin, kind: 'collection', url: `${origin}/collections/${col}/products.json` };
  return { origin, kind: 'store', url: `${origin}/products.json` };
}
// The bulk `/products.json` endpoint omits these per-variant fields entirely, but the
// per-product `/products/<handle>.js` AJAX route carries them (same variant ids, so they merge
// cleanly — verified id-for-id on allbirds). Whether a store exposes them at all is a
// store-level setting, not an endpoint difference: allbirds returns real quantities and UPC
// barcodes, brooklinen a barcode but no quantity, rothys omits all four. `barcode` is whatever
// the merchant typed into that field — a GTIN/UPC on some stores, an internal SKU on others.
// `quantity_rule` is always present on `.js` with a `{min:1,max:null,increment:1}` default even
// on stores with no real rule, so only a non-default rule counts as "real" B2B/case-pack data —
// otherwise every enrichment would report a meaningless rule and always look "found".
const isMeaningfulQuantityRule = (qr) => !!qr && (qr.min > 1 || qr.max != null || qr.increment > 1);
const inventoryFieldsOf = (v) => ({
  barcode: v.barcode || null,
  inventoryQuantity: v.inventory_quantity ?? null,
  inventoryManagement: v.inventory_management ?? null,
  // Named predicate for "is this variant's stock actually tracked", so the 999999 sentinel stays
  // safe to spot after the row is flattened. `inventoryManagement: null` already carries that
  // meaning inside the nested row, but a CSV export of `variants[]` loses an implicit null far
  // more easily than a named boolean — and a dropped column there reintroduces the bad aggregate
  // (summing sentinels) that `totalInventoryOf` exists to prevent. Three-state on purpose: `null`
  // means the variant carries no inventory data at all (a `detailLevel:"basic"` row, where the
  // bulk feed strips these fields), which must not read as a confident "not tracked".
  inventoryTracked: hasInventoryData(v) ? !!v.inventory_management : null,
  inventoryPolicy: v.inventory_policy ?? null,
  quantityRule: isMeaningfulQuantityRule(v.quantity_rule) ? { min: v.quantity_rule.min ?? null, max: v.quantity_rule.max ?? null, increment: v.quantity_rule.increment ?? null } : null,
});
const hasInventoryData = (v) => !!(v.barcode || v.inventory_quantity != null || v.inventory_management || v.inventory_policy || isMeaningfulQuantityRule(v.quantity_rule));
// Sum of the quantities the store actually tracks; null (not 0) when it tracks none, so "out of
// stock" stays distinguishable from "this store doesn't publish stock levels". Untracked variants
// (`inventoryManagement: null`, usually paired with `inventoryPolicy: continue`) report a sentinel
// quantity rather than a real one — allbirds' "Free Returns Coverage" comes back as 999999 per
// variant, which summed to 1,981,856 before this filter — so they are excluded from the total.
// Per-variant `inventoryQuantity` is still passed through verbatim; only the roll-up is filtered.
// The filter stays on `inventoryManagement` rather than the derived `inventoryTracked` flag: both
// read the same source field, and keeping the roll-up on the raw value means a future change to
// the flag's three-state shape can never silently change what the total counts.
function totalInventoryOf(variants) {
  const qs = variants.filter((v) => v.inventoryManagement).map((v) => v.inventoryQuantity).filter((n) => typeof n === 'number');
  return qs.length ? qs.reduce((a, b) => a + b, 0) : null;
}
// A single product URL resolves to `/products/<handle>.json`, which uses a DIFFERENT serializer
// from the bulk `/products.json` list route for the very same product: it returns `tags` as one
// comma-separated STRING instead of an array, and omits the per-variant `available` flag
// entirely. Both differences were silent and both were real bugs — a string `tags` is rejected by
// our own dataset schema (`array|null`), which failed the push for the whole store (surfacing as
// `WARN <origin>: Schema validation failed` + 0 products on every single-product-URL run,
// regardless of detailLevel), and a missing `available` made every single-product row read as out
// of stock and be dropped outright under `onlyAvailable`. Normalize both here so a product URL
// yields exactly the same row as the same product fetched from the list route.
const tagsOf = (t) => (Array.isArray(t) ? t : typeof t === 'string' ? t.split(',').map((s) => s.trim()).filter(Boolean) : []);
// Shopify's own availability rule, applied only when the route didn't ship the flag: a variant
// whose stock isn't tracked is always purchasable, a tracked one is available while it has stock
// or the store allows overselling. A tracked variant on a store that hides quantities stays
// unknown (null) — "we can't tell" must not silently become "sold out".
function availableOf(v) {
  if (typeof v.available === 'boolean') return v.available;
  if (!v.inventory_management) return true;
  if (v.inventory_policy === 'continue') return true;
  if (typeof v.inventory_quantity === 'number') return v.inventory_quantity > 0;
  return null;
}
// Unknown availability must not be filtered out as "not available" — the list route always ships
// the flag, so this is identical to the old `some((v) => v.available)` there.
const passesAvailability = (p) => (p.variants ?? []).some((v) => availableOf(v) !== false);
function shape(p, origin, currency, sourceUrl) {
  const variants = (p.variants ?? []).map((v) => ({ id: v.id, title: v.title, sku: v.sku || null, price: Number(v.price), compareAtPrice: v.compare_at_price ? Number(v.compare_at_price) : null, available: availableOf(v), option1: v.option1, option2: v.option2, option3: v.option3, grams: v.grams, requiresShipping: v.requires_shipping, taxable: v.taxable ?? null, position: v.position ?? null, featuredImage: v.featured_image?.src ?? null, ...inventoryFieldsOf(v) }));
  const prices = variants.map((v) => v.price).filter((n) => !Number.isNaN(n));
  const priceMin = prices.length ? Math.min(...prices) : null;
  const comparePrices = variants.map((v) => v.compareAtPrice).filter((x) => x != null).sort((a, b) => a - b);
  const compareAtPriceMin = comparePrices[0] ?? null;
  // Percentage off the list price, from the cheapest variant's own compare-at price (not the
  // catalog-wide min/max, which would mix two different variants and overstate the discount).
  const cheapest = variants.filter((v) => v.price === priceMin).sort((a, b) => (b.compareAtPrice ?? 0) - (a.compareAtPrice ?? 0))[0];
  const discountPercent = cheapest?.compareAtPrice > priceMin
    ? Math.round(((cheapest.compareAtPrice - priceMin) / cheapest.compareAtPrice) * 1000) / 10
    : null;
  // Same rule as discountPercent, applied to the boolean: a product is on sale when SOME single
  // variant is marked down, never when the catalog-wide min compare-at happens to sit above the
  // catalog-wide min price — those two numbers can belong to different variants, so that form can
  // report a sale no variant is actually running (a stale compare-at left below a raised price).
  // Strict > is required: stores do ship variants with compare_at_price EQUAL to price.
  const onSaleVariants = variants.filter((v) => v.compareAtPrice != null && v.compareAtPrice > v.price);
  // Unknown (null) rather than false when no variant's availability could be determined at all,
  // for the same reason `totalInventory` does it: a store that doesn't publish stock must stay
  // distinguishable from one whose products are genuinely sold out.
  const availabilityUnknown = variants.length > 0 && variants.every((v) => v.available === null);
  return {
    id: p.id, title: p.title, handle: p.handle, url: `${origin}/products/${p.handle}`, vendor: p.vendor, productType: p.product_type || null, tags: tagsOf(p.tags),
    currency: currency ?? null,
    priceMin, priceMax: prices.length ? Math.max(...prices) : null,
    compareAtPriceMin, compareAtPriceMax: comparePrices[comparePrices.length - 1] ?? null,
    isOnSale: onSaleVariants.length > 0, discountPercent,
    available: availabilityUnknown ? null : variants.some((v) => v.available === true), availableVariantCount: availabilityUnknown ? null : variants.filter((v) => v.available === true).length, variantCount: variants.length,
    totalInventory: totalInventoryOf(variants),
    images: (p.images ?? []).map((i) => ({ src: i.src, alt: i.alt || null })), imageUrl: p.images?.[0]?.src ?? null, imageCount: (p.images ?? []).length,
    options: (p.options ?? []).map((o) => ({ name: o.name, values: o.values })),
    ...(withVariants ? { variants } : {}), ...(withDesc ? { description: textOf(p.body_html), descriptionHtml: p.body_html || null } : {}),
    createdAt: p.created_at, updatedAt: p.updated_at, publishedAt: p.published_at, store: origin,
    // Which input URL this row came from. With several collections of one store in `storeUrls`,
    // `store` is the same for every row, so this is the only way to tell them apart. A product
    // that appears in more than one of them is returned once, under the FIRST URL that yielded it.
    sourceUrl: sourceUrl ?? null,
    scrapedAt: new Date().toISOString(),
  };
}
// Shopify's public products.json has no full-text query param — there is no server-side
// "search this store's catalog" endpoint that works without an admin token, and the one public
// candidate (predictive /search/suggest.json) caps results at ~10 and is theme-dependent. So a
// keyword search is applied client-side against products already fetched for pagination — zero
// extra requests, works on every store this Actor can already reach, at the cost of still walking
// the full catalog (same request budget as an unfiltered run of the same store).
// A multi-variant product is a price RANGE, not a price, so "between minPrice and maxPrice" means
// the product's range intersects the requested window (a $40-$120 hoodie matches maxPrice:50 —
// there is a buyable variant at $40). Products whose price could not be determined at all
// (priceMin/priceMax null: no variants, or every variant's price unparseable) are dropped when
// either bound is set rather than passed through, so a price-filtered run never returns a row the
// filter could not actually be evaluated against. Prices are in the store's own currency (see the
// `currency` output field) — this Actor does no FX conversion, so a window means different things
// on a USD and a EUR store.
function passesShapedFilters(item) {
  if (onSaleOnly && item.isOnSale !== true) return false;
  if (minPrice != null && !(item.priceMax != null && item.priceMax >= minPrice)) return false;
  if (maxPrice != null && !(item.priceMin != null && item.priceMin <= maxPrice)) return false;
  // Products with no compare-at price have discountPercent:null, not 0 — dropped when a floor is
  // set rather than treated as "0% off passes >=0", so a filtered run never returns a row that
  // isn't actually on sale at all.
  if (minDiscountPercent != null && !(item.discountPercent != null && item.discountPercent >= minDiscountPercent)) return false;
  return true;
}
function matchesSearch(p) {
  if (!searchWords.length) return true;
  const haystack = [p.title, p.vendor, p.product_type, ...(p.tags ?? [])].join(' ').normalize('NFC').toLowerCase();
  return searchWords.every((w) => haystack.includes(w));
}
function matchesVendorType(p) {
  if (vendorsFilter.length) {
    const vendor = String(p.vendor ?? '').normalize('NFC').toLowerCase();
    if (!vendorsFilter.some((v) => vendor.includes(v))) return false;
  }
  if (productTypesFilter.length) {
    const type = String(p.product_type ?? '').normalize('NFC').toLowerCase();
    if (!productTypesFilter.some((t) => type.includes(t))) return false;
  }
  return true;
}
// `/meta.json` supplies nothing WE CONSUME but the optional `currency` output field — every failure
// path here already falls back to null, and prices are returned in the store's own currency either
// way. (Corrected cycle 3232: the payload ALSO carries an exact `published_products_count` —
// measured equal to the fully-paginated catalog to the unit on two stores, 312 on allbirds and
// 10,415 on gymshark over 42 pages with 0 duplicate ids — so a total DOES exist and the blog post
// claiming otherwise was wrong. Deliberately still not used to pre-compute the page count: the
// measurement in the next paragraph is exactly why a pager must not take a dependency on this
// endpoint. Keep `currency` the only thing read from it.) So it
// must NEVER be routed through `http()`'s full retry ladder like a load-bearing product fetch:
// that is up to 3 outer attempts x 40s, run twice over by http()'s accept-language fallback.
// Measured live 2026-09-29 (cycle 992): one transient Apify Proxy UPSTREAM502 on
// allbirds.com/meta.json consumed the ENTIRE 240s run before a single product was fetched — the run
// died TIMED-OUT with 0 rows and 0 charged events, i.e. a flaky optional metadata endpoint zeroed
// out a paid catalog scrape. The per-request clamp in `request()` does not help here because this is
// the FIRST call of the store loop, so "the budget actually left" is the whole run.
// Same rule the empty-page re-check already follows ("a nicety, not the result"): one attempt, hard
// capped, skipped outright when the budget is thin. Failures now say so instead of leaving an
// unexplained null.
const CURRENCY_MAX_MS = 8000;
async function currencyFor(origin) {
  if (remainingMs() <= CURRENCY_MAX_MS + MIN_REQUEST_MS) {
    log.warning(`${origin}: skipping the /meta.json currency lookup — not enough run time left to spend on it. The \`currency\` field will be null for this store's rows; prices themselves are unaffected (always the store's own currency).`);
    return null;
  }
  try {
    // Same hung-proxy-CONNECT gap as `request()` above — `timeout.request` alone does not cover it.
    const res = await gotScraping({ url: `${origin}/meta.json`, timeout: { request: CURRENCY_MAX_MS }, retry: { limit: 0 }, proxyUrl: await proxyUrlFor(), headers: { accept: 'application/json,text/html', 'accept-language': '' }, signal: AbortSignal.timeout(CURRENCY_MAX_MS) });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      log.warning(`${origin}/meta.json: answered HTTP ${res.statusCode}, so the \`currency\` field will be null for this store's rows. Prices themselves are unaffected (always the store's own currency).`);
      return null;
    }
    return JSON.parse(res.body)?.currency ?? null;
  } catch (e) {
    log.warning(`${origin}/meta.json: currency lookup failed (${e.message}) — the \`currency\` field will be null for this store's rows. Prices themselves are unaffected (always the store's own currency), and the catalog scrape continues normally.`);
    return null;
  }
}

// products.json/product.json never carry SEO tags or a rating summary — Shopify only renders
// those into the live product page's <head> (og/twitter meta) and into a ld+json script (rating
// apps like Judge.me/Yotpo inject their own <script type="application/ld+json"> block alongside
// Shopify's ProductGroup one, so scan all of them for `aggregateRating` rather than assuming
// position). Charged separately since it's a second request per product; only charged when it
// actually finds something, matching the "no data, no charge" rule the base scrape already uses.
//
// The second request hits `/products/<handle>.js` (the storefront AJAX route), not `.json` —
// verified id-for-id on allbirds that `.js` is a strict superset of `.json` for our purposes: it
// carries every stock field `.json` does (barcode/inventory_quantity/management/policy) PLUS
// `quantity_rule` (min/max/increment purchase quantity — real B2B/case-pack data) and top-level
// `selling_plan_groups`/`requires_selling_plan` (subscription plans, via Shopify's native
// subscriptions or an app like Recharge) that `.json` never exposes at all — confirmed live on
// magicspoon.com (native "Subscribe & Save") and cometeer.com (Recharge-backed). Same one request
// either way, just a richer response.
let detailBudgetOk = true;
// Matches the <title> of common bot-challenge interstitials (Cloudflare "Just a moment...",
// generic "Verify your browser"/"Attention Required", "Access denied") that come back over
// HTTP 200 — found live on allbirds.com from this box's datacenter IP (c3967). A match means
// treat the whole detail fetch as if it had failed, not as real page content.
// SECONDARY defence only, since a title denylist can never be complete — the primary gate is
// the 2xx status check below. c3968 measured two live stores and the denylist missed one of
// them ("Verifying your connection..." on magicspoon.com — the shipped pattern required the
// literal "verify", so the present participle walked straight past it), which is exactly why
// the status check, not this list, is what the charge decision now rests on. Broadened to
// verif(y|ying|ication) and to PerimeterX's "Access to this page has been denied" (the shipped
// `^access denied` missed that wording too).
// The three bare-phrase patterns ("just a moment", "one more step", "please wait") are anchored
// at BOTH ends (allowing only a trailing ellipsis, which is how Cloudflare actually renders
// them) because as shipped they were ^-anchored only, and a unit test over plausible product
// titles found that let real products through the gate: "Just A Moment Candle | Soy Wax" and
// "Please Wait Here Doormat" both matched, which would null out a real seoTitle and silently
// DROP a legitimate productDetail charge. That direction of error loses revenue and data rather
// than mischarging, so it was never going to show up in a billing check — only in a test like
// this one. The phrases that are implausible as a product-name prefix ("attention required",
// "checking your browser", the verif* family) stay ^-anchored so they still catch the real
// interstitials, which append their own trailing copy.
// (The \b only applies to the second group — the end-anchored phrases above it already bound
// their own match, and a \b after $ can never hold.)
const BOT_CHALLENGE_TITLE_RE = /^(?:just a moment\.{0,3}$|one more step\.{0,3}$|please wait\.{0,3}$|(?:verif(?:y|ying|ication)(?: of)? (?:you(?:'re|r browser)|your (?:connection|identity|browser))|attention required|access (?:to this page has been )?denied|checking your browser|are you (?:a )?human)\b)/i;
// A detail page is only trustworthy at 2xx. got-scraping does NOT throw on 4xx/5xx (see the
// comment in http() above), and enrichWithDetail calls request() directly rather than going
// through http()/throwIfStorefrontError, so before c3968 a 403/429 bot-block or error page
// resolved as `fulfilled` and its body went straight into cheerio — the block page's own <title>
// became seoTitle, which was non-null, which passed the "nothing found" gate and charged
// `productDetail` for a row carrying zero real detail data. Measured live c3968: magicspoon.com
// 403 "Verifying your connection...", rothys.com 403 "Verify your browser" — both fulfilled, and
// both with a null meta description, i.e. no real content behind the title at all.
const detailPageOk = (res) => res.statusCode >= 200 && res.statusCode < 300;
async function enrichWithDetail(item, origin, handle) {
  if (!detailBudgetOk || !timeBudgetOk()) return;
  let seoTitle = null, seoDescription = null, ratingValue = null, reviewCount = null;
  let detailVariants = [];
  let detailAvailability = []; // every `.js` variant (not just the ones with stock fields) — it always carries `available`
  let hasSubscriptionOption = false, subscriptionPlans = null;
  // Two different routes are needed — the rendered page for <head>/ld+json, the `.js` route for
  // stock/subscription fields — so fire them together. The rest of the run is strictly
  // sequential and full-detail runs are the ones closest to the time budget, so the second
  // request costs no extra wall-clock this way. Settled (not all-or-nothing): a store that serves
  // one route but not the other still gets whatever it does serve.
  // `http()` learns, on the products.json feed, which origins 403 a direct connection and
  // escalates THOSE to the residential group for the rest of the run — but it records that in
  // `residentialFallbackOrigins`, and enrichWithDetail calls `request()` directly (see the
  // detailPageOk comment above), so before c4304 the detail routes never consulted it. Measured
  // live c4304 on allbirds.com: the feed escalated to residential and delivered 250 products,
  // then all 3 detail pages went out DIRECT and 403'd — so `detailLevel: "full"` returned
  // seoTitle/seoDescription/ratingValue/reviewCount null for EVERY product of a bot-protected
  // store, deterministically, while the buyer had explicitly selected (and, whenever the `.js`
  // route happened to land, paid a productDetail event for) exactly those fields. Not a charging
  // leak — the "nothing found, nothing charged" gate held — a silent value loss the charge check
  // could never surface. Reuse the origin knowledge the run already has.
  // Going through `http()` (not bare `request()`) is the whole point: it carries the 403 ->
  // RESIDENTIAL escalation AND the 3-fresh-session retry loop. A single residential exit is NOT a
  // reliable bypass (c3065 measured 1 of 3 one-shot residential calls still 403'ing on this very
  // store), which is why c4304's first attempt here — one `freshResidentialUrl()` per detail
  // request — still lost 2 of 3 products live on build 0.1.157. Reusing `http()` also means the
  // origin only pays for one doomed direct attempt per run, not one per product, and that a store
  // first discovered to be blocked BY a detail page escalates for everything after it too.
  const [pageRes, jsRes] = await Promise.allSettled([
    // `request()`'s default Accept header prefers application/json, and Shopify's product route
    // honors that and serves the raw product JSON instead of the rendered page — override it here
    // since the whole point of this request is the page's <head>/ld+json, not the JSON again.
    http(`${origin}/products/${handle}`, { accept: 'text/html,application/xhtml+xml' }),
    http(`${origin}/products/${handle}.js`, { accept: 'application/json' }),
  ]);
  if (pageRes.status === 'rejected') {
    log.warning(`${origin}/products/${handle}: detail fetch failed (${pageRes.reason.message}) — seoTitle/seoDescription/rating left null for this product.`);
  } else if (!detailPageOk(pageRes.value)) {
    // Same null-and-warn path as a thrown fetch: a non-2xx body is an error/block page, never
    // the product page, so nothing in it may be trusted or charged for.
    log.warning(`${origin}/products/${handle}: detail page answered HTTP ${pageRes.value.statusCode} (not the product page — bot block or storefront error) — seoTitle/seoDescription/rating left null for this product.`);
  } else {
    try {
      const $ = cheerio.load(pageRes.value.body);
      const rawTitle = $('title').first().text().trim() || null;
      // Found live (c3967): a datacenter-IP bot interstitial can return HTTP 200 with a
      // challenge page instead of the product page — `request()` doesn't throw on that, so it
      // never hits the `rejected` branch above, and the challenge page's own <title> (e.g.
      // "Verify your browser") then reads as real content. That single non-null field was
      // enough to pass the "nothing found" gate below and charge `productDetail` for a row
      // that got zero actual detail data — a real buyer paying for garbage. Every other field
      // this page would carry (description/rating) lives in markup a challenge page never
      // renders, so it's always null alongside the fake title; treat the whole fetch as failed
      // rather than trust any of it.
      if (rawTitle && BOT_CHALLENGE_TITLE_RE.test(rawTitle)) {
        log.warning(`${origin}/products/${handle}: detail page served a bot-challenge interstitial ("${rawTitle}") — seoTitle/seoDescription/rating left null for this product.`);
      } else {
        seoTitle = rawTitle;
        seoDescription = $('meta[name="description"]').attr('content')?.trim() || null;
        $('script[type="application/ld+json"]').each((_, el) => {
          if (ratingValue != null) return;
          let data;
          try { data = JSON.parse($(el).contents().text()); } catch { return; }
          const rating = data?.aggregateRating ?? (Array.isArray(data) ? data.find((d) => d?.aggregateRating)?.aggregateRating : null);
          if (rating) {
            ratingValue = rating.ratingValue != null ? Number(rating.ratingValue) : null;
            reviewCount = rating.reviewCount != null ? Number(rating.reviewCount) : (rating.ratingCount != null ? Number(rating.ratingCount) : null);
          }
        });
      }
    } catch (e) {
      log.warning(`${origin}/products/${handle}: could not parse the product page (${e.message}) — seoTitle/seoDescription/rating left null for this product.`);
    }
  }
  if (jsRes.status === 'rejected') {
    log.warning(`${origin}/products/${handle}.js: stock/subscription fields unavailable (${jsRes.reason.message}).`);
  } else if (jsRes.value && !detailPageOk(jsRes.value)) {
    // An HTML block page usually makes JSON.parse throw into the catch below anyway, but a
    // storefront that answers 429/503 with a JSON error envelope would parse cleanly and then
    // read as "a product with no variants and no subscription plans" — indistinguishable from a
    // real product that genuinely has neither. Gate on the status instead of relying on the
    // parse failing (c3968).
    log.warning(`${origin}/products/${handle}.js: answered HTTP ${jsRes.value.statusCode} — stock/subscription fields unavailable.`);
  } else if (jsRes.value) {
    try {
      const productJs = JSON.parse(jsRes.value.body);
      detailVariants = (productJs.variants ?? []).filter(hasInventoryData);
      detailAvailability = (productJs.variants ?? []).filter((v) => typeof v.available === 'boolean');
      hasSubscriptionOption = !!productJs.requires_selling_plan || !!productJs.selling_plan_groups?.length;
      if (productJs.selling_plan_groups?.length) {
        subscriptionPlans = productJs.selling_plan_groups.map((g) => ({
          name: g.name,
          plans: (g.selling_plans ?? []).map((sp) => ({
            name: sp.name,
            recurringDeliveries: !!sp.recurring_deliveries,
            discountPercent: sp.price_adjustments?.find((a) => a.value_type === 'percentage')?.value ?? null,
          })),
        }));
      }
    } catch (e) { log.warning(`${origin}/products/${handle}.js: stock/subscription fields unavailable (${e.message}).`); }
  }
  // The `.js` route always carries a real `available` flag, so a full-detail run can resolve what
  // the base route left unknown (stores that hide inventory quantities) at no extra request. Only
  // fills in nulls — a flag the base route did ship is never overridden.
  // Runs BEFORE the "nothing found" return and before the charge gate, deliberately: `available`
  // is a base output field, not one of the paid detail fields, and this fill costs no request of
  // its own. It used to sit after both gates, so the one case the docs promise it for most loudly
  // — a store that publishes no stock data at all (brooklinen's `.js` route returns
  // inventory_management/policy/quantity all null, so `hasInventoryData` is false for every
  // variant) whose rendered page also yielded nothing (bot-blocked, no <title>, no rating) —
  // skipped the fill entirely and shipped `available: null` while the `.js` response in hand had
  // the answer. Charging is unchanged: that product still costs nothing (cycle 2264).
  if (item.available === null && detailAvailability.length) {
    item.available = detailAvailability.some((v) => v.available === true);
    item.availableVariantCount = detailAvailability.filter((v) => v.available === true).length;
    const availById = new Map(detailAvailability.map((v) => [v.id, v.available]));
    for (const v of item.variants ?? []) if (v.available === null && availById.has(v.id)) v.available = availById.get(v.id);
  }
  if (seoTitle == null && seoDescription == null && ratingValue == null && !detailVariants.length && !hasSubscriptionOption) return; // nothing found, nothing charged
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'productDetail', count: 1 });
    if (r.chargedCount === 0) { detailBudgetOk = false; return; } // budget exhausted: stop enriching, keep scraping base data
  }
  item.seoTitle = seoTitle; item.seoDescription = seoDescription; item.ratingValue = ratingValue; item.reviewCount = reviewCount;
  item.hasSubscriptionOption = hasSubscriptionOption; item.subscriptionPlans = subscriptionPlans;
  if (detailVariants.length) {
    const byId = new Map(detailVariants.map((v) => [v.id, v]));
    for (const v of item.variants ?? []) { // absent when includeVariants is off — totalInventory still lands
      const d = byId.get(v.id);
      if (d) Object.assign(v, inventoryFieldsOf(d));
    }
    item.totalInventory = totalInventoryOf(detailVariants.map(inventoryFieldsOf));
  }
}

const erroredStores = []; // products.json fetch failed (not Shopify, or endpoint disabled)
// origin -> the same customer-ready sentence `outcomeReason` gets, so the run's final status
// message can name the ACTUAL cause per store instead of guessing. `erroredStores` itself stays a
// plain origin array because it is a published webhook/RUN_SUMMARY field; this is a side table.
const erroredStoreReasons = new Map();
const emptyStores = []; // request succeeded but Shopify returned zero products for this URL
const filteredOutStores = []; // products existed but onlyAvailable removed all of them
const badUrls = []; // storeUrls entry wasn't even a parseable http(s) URL -- never reached Shopify
const robotsBlockedStores = []; // this store's own robots.txt disallows the resolved path -- skipped as a courtesy, never reached
// One structured record per input URL, so a machine reading this run can tell the outcomes apart
// WITHOUT parsing the English status message. Zero rows has at least six different causes here —
// endpoint disabled, genuinely empty collection, filters removed everything, every product already
// returned by an earlier URL, a watch run with no changes, a fetch failure — and collapsing them
// into one empty dataset is exactly the bug this Actor's own docs warn buyers about. A later
// successful retry must not look like "inventory suddenly appeared", so status, scanned and
// delivered are three separate fields, never re-derived from the row count.
const sourceOutcomes = [];
// One shape for every outcome (KV-store/webhook bookkeeping, never a dataset row), so a URL that
// was never fetched carries the same keys as one that succeeded — a consumer can read `status`
// without first checking which keys exist.
const sourceSummary = (url, store, status, extra = {}) => ({
  url, store, status, scanned: 0, delivered: 0, duplicates: 0, complete: false, reason: null, ...extra,
});
let keepGoing = true;
for (const raw of storeUrls) {
  if (!keepGoing) break;
  if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
  let ep;
  try { ep = endpointFor(raw); } catch {
    log.warning(`Bad URL: ${raw}`);
    badUrls.push(raw);
    sourceOutcomes.push(sourceSummary(raw, null, 'badUrl', { reason: 'not a parseable http(s) URL' }));
    continue;
  }
  rawForEndpoint.set(ep.url, raw);
  if (await robotsDisallows(ep.origin, new URL(ep.url).pathname)) {
    log.warning(`${ep.origin}: skipping ${ep.url} -- this store's own robots.txt disallows this path for all crawlers (a courtesy opt-out, not required by Shopify's terms).`);
    robotsBlockedStores.push(ep.origin);
    sourceOutcomes.push(sourceSummary(raw, ep.origin, 'robotsBlocked', { reason: "this store's robots.txt disallows this path" }));
    continue;
  }
  let outcome = 'ok';
  let outcomeReason = null;
  let got = 0;
  let dupThisUrl = 0; // products this URL returned that an earlier URL in this run already delivered
  let seenBeforeFilter = 0;
  // A store URL that isn't in this label's baseline yet (first run, or a URL added to an existing
  // label) is recorded, not delivered — otherwise adding one store to a watch would bill the
  // buyer for that store's entire catalog as "new products".
  const storeSeeding = watchMode && !seededStores.has(ep.url);
  if (storeSeeding && watchRecord?.runCount) log.info(`${ep.origin}: not in the baseline for "${watchLabel}" yet — baselining this store this run instead of reporting its whole catalog as new.`);
  // Every product id this store's feed returned, before any filter, plus whether the sweep actually
  // reached the end of the feed. Only both together license a "delisted" verdict below.
  const seenAllIds = new Set();
  let sweptToEnd = false;
  try {
    const currency = await currencyFor(ep.origin);
    if (ep.kind === 'product') {
      const p = JSON.parse(throwIfStorefrontError(await http(ep.url)).body).product;
      if (p && seenProducts.has(productKey(ep.origin, p.id))) {
        // The product exists — it was just already delivered by an earlier URL. Count it as seen,
        // or this URL would be reported as an empty store ("products.json disabled") instead.
        seenBeforeFilter = 1;
        duplicateProducts += 1; dupThisUrl += 1;
        log.info(`${raw}: already returned by ${seenProducts.get(productKey(ep.origin, p.id))} in this run — not returned again, not charged again.`);
      } else if (p) {
        seenBeforeFilter = 1;
        seenProducts.set(productKey(ep.origin, p.id), raw);
        if (!onlyAvailable || passesAvailability(p)) {
          const item = shape(p, ep.origin, currency, raw);
          // Price/sale filters run here, before the paid `detailLevel:"full"` fetch and before
          // pushResult() charges — enrichment only writes SEO/rating/subscription fields, never
          // the price fields these read, so evaluating them early cannot change the verdict.
          if (passesShapedFilters(item)) {
            // Watch mode runs on the shaped row (it compares priceMin/available) but before the
            // paid `detailLevel:"full"` fetch and before pushResult() charges, so an unchanged
            // product costs the buyer nothing at all.
            const verdict = watchMode ? watchVerdict(item, storeSeeding, ep.url) : {};
            if (verdict) {
              Object.assign(item, verdict);
              // Unlike inventory fields, subscription/quantity-rule data only lives on the `.js`
              // route, not `.json` — so even a single-product URL (which already has `.json`) still
              // needs the enrichment step's own fetch to pick those up.
              if (detailLevel === 'full') await enrichWithDetail(item, ep.origin, p.handle);
              // `got` must only count a row that actually landed -- `pushResult()` also returns
              // `false` without pushing anything on a PPE-budget exhaustion or a push crash (see
              // `pushCrashError` above), and counting those as "delivered" would overstate this
              // store's own `delivered`/`got` fields (caught live by FOURTH-TRAP-style fault
              // injection: a crash on item 3 reported `delivered: 3`, not the true 2).
              const pushedBefore = pushed;
              keepGoing = await pushResult(item);
              if (pushed > pushedBefore) got++;
            }
          }
        }
      }
    } else {
      // In watch mode almost every product is unchanged, so `got` (rows delivered) stops being a
      // usable page cap — the sweep has to walk the catalog to find the changes. maxProductsPerStore
      // therefore caps products SCANNED per store in watch mode, and products RETURNED otherwise.
      const scanCapped = () => (watchMode ? seenBeforeFilter >= perStore : got >= perStore);
      for (let page = 1; !scanCapped() && keepGoing; page++) {
        if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); keepGoing = false; break; }
        const products = await fetchProductsPage(ep, page);
        // An empty page after page 1 is the end of the feed (page 1 is re-confirmed inside
        // fetchProductsPage), so the sweep is complete — that is exactly the "store emptied" case.
        if (!products.length) { sweptToEnd = true; break; }
        if (!watchMode) seenBeforeFilter += products.length;
        let capBroke = false;
        for (const p of products) {
          // Shopify pages are up to 250 products regardless of maxProductsPerStore, so without this
          // the cap could only ever bite at a page boundary — a watch run with maxProductsPerStore
          // set below 250 (a very reasonable "quick cheap diff" setting) would always scan a full
          // page first, silently ignoring the requested cap. Non-watch mode already breaks on `got`
          // below; this is the watch-mode equivalent, checked before the product is counted as seen.
          if (watchMode) {
            if (seenBeforeFilter >= perStore) { capBroke = true; break; }
            seenBeforeFilter += 1;
          }
          seenAllIds.add(String(p.id)); // coverage is measured BEFORE the filters, never after
          if (!watchMode && got >= perStore) break;
          // Before every filter, before watch mode and before charging: a product an earlier URL
          // in this run already delivered is skipped outright, so overlapping collections cost
          // one result per product, not one per collection it appears in.
          const key = productKey(ep.origin, p.id);
          if (seenProducts.has(key)) { duplicateProducts += 1; dupThisUrl += 1; continue; }
          seenProducts.set(key, raw);
          if (onlyAvailable && !passesAvailability(p)) continue;
          if (!matchesSearch(p)) continue;
          if (!matchesVendorType(p)) continue;
          const item = shape(p, ep.origin, currency, raw);
          if (!passesShapedFilters(item)) continue; // before enrichment/charging: never bill a filtered-out product
          const verdict = watchMode ? watchVerdict(item, storeSeeding, ep.url) : {};
          if (!verdict) continue; // watch mode: recorded in the baseline, never pushed, never charged
          Object.assign(item, verdict);
          if (detailLevel === 'full') await enrichWithDetail(item, ep.origin, p.handle);
          // See the single-product branch above for why `got` only counts on an actual push.
          const pushedBefore = pushed;
          keepGoing = await pushResult(item);
          if (pushed > pushedBefore) got++;
          if (!keepGoing) break;
        }
        if (!keepGoing) break; // maxResults / PPE budget stopped us mid-page: the sweep is NOT complete
        // capBroke means the cap cut this page short — even if the fetched page itself was under
        // 250 (the store's last page), the tail past the cap was never actually scanned, so it must
        // NOT count as swept-to-end or a real product past the cap would be wrongly reported delisted.
        if (!capBroke && products.length < 250) { sweptToEnd = true; break; }
      }
      if (watchMode && seenBeforeFilter >= perStore) log.warning(`${ep.origin}: stopped after scanning ${seenBeforeFilter} products (maxProductsPerStore = ${perStore}). In watch mode that cap limits how deep the diff looks — raise it to cover the whole catalog, or changes to products further down the feed will be missed.`);
    }
    if (pushCrashError) {
      // Checked before every other outcome: `got` stayed 0 (or short of `seenBeforeFilter`) not
      // because the store is empty/filtered/duplicate-only, but because a charged row just failed
      // to save -- reusing any of the branches below would be a false claim about this store (see
      // pushResult() above). `erroredStoreReasons` already carries the real cause, so the aggregate
      // "fetching products failed for: ..." message downstream reads it instead of the generic
      // "may not be Shopify" fallback.
      erroredStores.push(ep.origin);
      outcome = 'error';
      outcomeReason = pushCrashError;
      erroredStoreReasons.set(ep.origin, pushCrashError);
    } else if (seenBeforeFilter === 0) {
      emptyStores.push(ep.origin);
      outcome = 'empty';
      outcomeReason = 'Shopify returned zero products (empty store/collection, or products.json is disabled)';
      // Only the paged store/collection route re-confirms an empty first page; don't claim retries
      // that the single-product route never made.
      const attempts = ep.kind === 'product' ? '' : ` on ${EMPTY_PAGE_RETRIES + 1} separate attempts`;
      log.warning(`${ep.origin}: Shopify returned zero products for this URL${attempts} (empty store/collection, or products.json is disabled — not a scrape failure).`);
    } else if (got === 0 && watchMode) {
      // The normal, healthy watch outcome — not a filter problem, so it must not be reported as one.
      outcome = storeSeeding ? 'watchBaselined' : 'watchNoChanges';
      log.info(storeSeeding
        ? `${ep.origin}: recorded ${seenBeforeFilter} products as the baseline for "${watchLabel}" (nothing delivered, nothing charged).`
        : `${ep.origin}: scanned ${seenBeforeFilter} products, no changes matching "${[...watchEvents].join(', ')}" since the last run under "${watchLabel}".`);
    } else if (got === 0 && dupThisUrl >= seenBeforeFilter) {
      // Every product behind this URL was already delivered by an earlier URL in this run. That is
      // a correct and complete result for this URL, so it must not be reported as "filters removed
      // everything" (which would send the buyer off relaxing filters that did nothing).
      outcome = 'duplicate';
      outcomeReason = 'every product behind this URL was already returned by an earlier URL in this run';
      log.info(`${ep.origin}: every product for this URL (${seenBeforeFilter}) was already returned by an earlier URL in this run — nothing new to return or charge.`);
    } else if (got === 0) {
      filteredOutStores.push(ep.origin);
      outcome = 'filteredOut';
      // Name every filter that was actually set, so a zero-row run says which input to relax
      // instead of blaming whichever one this message happened to hardcode.
      const reason = activeFilters.length === 1
        ? `${activeFilters[0]} removed all of them`
        : `${activeFilters.join(' / ')} removed all of them between them`;
      outcomeReason = reason;
      log.warning(`${ep.origin}: fetched ${seenBeforeFilter} products but ${reason}.`);
    }
  } catch (e) {
    erroredStores.push(ep.origin);
    outcome = 'error';
    // got-scraping doesn't throw on 4xx/redirect-to-HTML, so a headless/custom storefront
    // (e.g. Shopify Hydrogen/Oxygen, which has no classic Liquid products.json route) or a
    // bot-check page shows up here as a JSON.parse SyntaxError, not a request-level error —
    // give that its own message instead of surfacing the raw "Unexpected token '<'".
    const reason = e.storefrontStatus
      ? e.message // already a customer-ready sentence naming the real cause; don't bolt "may not be Shopify" onto it
      : e instanceof SyntaxError && /Unexpected token '<'/.test(e.message)
        ? 'this URL returned an HTML page instead of JSON — likely a headless/custom storefront (e.g. Shopify Hydrogen) without the classic products.json endpoint, or a bot-check page. Not a failure on our end.'
        : `${e.message} (store may not be Shopify or has products.json disabled)`;
    outcomeReason = reason;
    erroredStoreReasons.set(ep.origin, reason);
    // A single-product watch URL has no "page 2" to still hold the product — a clean 404 (not the
    // password/frozen/blocked/rate-limited codes above, which mean something other than "gone") on a
    // URL this label already successfully baselined IS the whole feed disappearing, so the coverage
    // precondition the batch sweep above needs is trivially satisfied by this one response. Unlike a
    // capped collection sweep, this is not "inconclusive this run" — a single product's answer is its
    // whole picture, so there is no case where a later run could learn more.
    if (watchMode && ep.kind === 'product' && e.storefrontStatus === 404 && !storeSeeding && watchEvents.has('delisted')) {
      const gone = [...watchPrev].filter(([, v]) => v.store === ep.url);
      for (const [id, v] of gone) {
        keepGoing = await deliverDelistedRow(id, v, ep.origin, raw);
        if (!keepGoing) break;
      }
      if (gone.length) log.info(`${ep.origin}: previously-watched product now 404s — reported as delisted (${gone.length} product(s)).`);
    }
    log.warning(`${ep.origin}: ${reason}`);
  }
  // `complete` = "this URL's feed was read to the end", which licenses a delisted verdict and
  // tells a consumer the counts are the whole picture. The paged route only earns it by seeing a
  // short final page (`sweptToEnd`); a single-product URL earns it by answering at all, since one
  // product IS its whole feed — reusing `sweptToEnd` there would report every healthy
  // single-product run as truncated.
  const complete = ep.kind === 'product' ? outcome !== 'error' && seenBeforeFilter > 0 : sweptToEnd;
  sourceOutcomes.push(sourceSummary(raw, ep.origin, outcome, { scanned: seenBeforeFilter, delivered: got, duplicates: dupThisUrl, complete, reason: outcomeReason }));
  // Only a store that actually answered joins the baseline. A store that errored stays unseeded,
  // so the next run baselines it properly instead of announcing its whole catalog as "new".
  if (watchMode && seenBeforeFilter > 0) seededStores.add(ep.url);
  // A store this run both walked end-to-end AND already had a baseline for can be asked "what is
  // gone". A store being seeded this run cannot (it has no prior baseline of its own), and neither
  // can a capped, truncated or errored sweep — sweptToEnd stays false in every one of those.
  if (watchMode && sweptToEnd && !storeSeeding) watchStoreSweeps.set(ep.url, seenAllIds);
  log.info(`${ep.origin}: ${got} products`);
}
// A URL the run stopped before reaching (time budget, maxResults, or the PPE budget) has no
// outcome at all — leaving it out of `sourceOutcomes` would let a consumer read its absence as
// "nothing there" rather than "never looked".
for (const raw of storeUrls.slice(sourceOutcomes.length)) {
  sourceOutcomes.push(sourceSummary(raw, null, 'notReached', { reason: 'the run stopped before this URL (time limit, maxResults, or charge budget)' }));
}
const notReachedStores = sourceOutcomes.filter((s) => s.status === 'notReached').map((s) => s.url);
if (notReachedStores.length) {
  log.warning(`${notReachedStores.length} of your ${storeUrls.length} storeUrls were never fetched — this run stopped early. They are reported as "notReached", not as empty.`);
}
// Shared by both delisted paths below (the batch sweep and the single-product 404 short-circuit)
// so a delisted row always has the same shape and the same bookkeeping side effects.
async function deliverDelistedRow(id, v, origin, sourceUrl) {
  const numericId = Number(id);
  const delistedRow = {
    id: Number.isFinite(numericId) ? numericId : null,
    title: null,
    handle: v.handle ?? null,
    // The baseline keeps the handle, not the title, so a delisted row is still clickable (the
    // URL 404s by definition — it is there to identify the product, not to visit).
    url: v.handle ? `${origin}/products/${v.handle}` : null,
    store: origin,
    sourceUrl,
    priceMin: null,
    available: null,
    watchLabel,
    watchChange: 'delisted',
    watchChanges: ['delisted'],
    previousPriceMin: v.price,
    previousAvailable: v.avail,
    previousIsOnSale: v.onSale ?? null,
    priceChange: null,
    scrapedAt: new Date().toISOString(),
  };
  const before = pushed;
  const keep = await pushResult(delistedRow);
  // Only a row that actually landed leaves the baseline — pushResult also returns false when
  // the buyer's PPE budget is exhausted and NOTHING was pushed, and dropping it then would
  // lose the product silently.
  if (pushed > before) { watchCounts.delisted += 1; watchDeliveredDelisted.add(id); }
  return keep;
}
// ---- delisted: products that were in the baseline and are no longer in a COMPLETE sweep ---------
// Runs after every store so it can compare against the finished coverage picture. Each row is a
// normal billable result, so the bar for producing one is coverage proof, not absence.
if (watchMode && watchEvents.has('delisted') && watchStoreSweeps.size && keepGoing) {
  for (const [storeUrl, seen] of watchStoreSweeps) {
    if (!keepGoing) break;
    const origin = new URL(storeUrl).origin;
    const gone = [];
    let baselineForStore = 0;
    for (const [id, v] of watchPrev) {
      if (v.store !== storeUrl) continue; // incl. legacy records with no attribution yet
      baselineForStore += 1;
      // Missing from THIS URL's feed but returned by another URL of the same store this run means
      // it left a collection, not the store — reporting that as "delisted" would be a wrong (and
      // billed) verdict. Its attribution stays with the URL that saw it this run.
      if (!seen.has(id) && !seenProducts.has(productKey(origin, id))) gone.push([id, v]);
    }
    if (!gone.length) continue;
    if (gone.length > DELIST_SUSPICIOUS_MIN && gone.length > baselineForStore * DELIST_SUSPICIOUS_SHARE) {
      log.warning(
        `${origin}: ${gone.length} of ${baselineForStore} baselined products are missing from a complete sweep. That is too large a share `
        + 'to call "delisted" — a collection being emptied or re-scoped looks identical — so no delisted rows were produced and nothing was '
        + 'charged for them. They stay in the baseline; if they are genuinely gone they will still be missing next run.',
      );
      continue;
    }
    for (const [id, v] of gone) {
      keepGoing = await deliverDelistedRow(id, v, origin, rawForEndpoint.get(storeUrl) ?? storeUrl);
      if (!keepGoing) break;
    }
    log.info(`${origin}: ${watchCounts.delisted} product(s) reported as delisted so far (${gone.length} missing from a complete sweep of ${baselineForStore} baselined).`);
  }
}
if (watchMode) {
  await saveWatchRecord();
  await releaseWatchLock(watchStore);
  const breakdown = WATCH_EVENTS.filter((e) => watchCounts[e]).map((e) => `${e}: ${watchCounts[e]}`).join(', ') || 'none';
  log.info(`Watch "${watchLabel}": ${breakdown}. Unchanged and not charged: ${watchUnchanged}.${watchEventsFiltered ? ` Changed but excluded by watchEvents: ${watchEventsFiltered}.` : ''}${watchSeededThisRun ? ` Baselined this run: ${watchSeededThisRun}.` : ''}`);
}
if (duplicateProducts) {
  log.info(
    `${duplicateProducts} product(s) appeared in more than one of your storeUrls (e.g. a product in both `
    + '"/collections/all" and a category collection). Each product is returned once per run, under the first URL that '
    + 'returned it (see the "sourceUrl" field) — the repeats were not pushed and not charged.',
  );
}
log.info(`Done. Pushed ${pushed} products.`);
const timeBudgetNote = timeBudgetExceeded ? ' Stopped early: approaching the run time limit — reduce storeUrls / maxProductsPerStore to get a complete run.' : '';
// Checked before every cascade below, including the ones gated on `pushed === 0`: a crash during
// the DELISTED pass (below, after the per-store loop) can set `pushCrashError` without ever
// touching `erroredStores`/`pushed`, since that pass runs after every store's own outcome is
// already recorded -- so none of the zero-row branches below can be trusted to exclude it on
// their own. Skipping the normal cascade here avoids a false "no changes"/"empty"/"filtered out"
// claim on a run that actually lost a charged row.
if (pushCrashError) {
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} product(s). ${pushCrashError}`));
} else if (watchMode && pushed === 0 && !erroredStores.length && !badUrls.length && !robotsBlockedStores.length && !timeBudgetExceeded) {
  await Actor.setStatusMessage(clampStatusMessage(watchSeededThisRun
    ? `Baseline run for watch "${watchLabel}": recorded ${watchSeededThisRun} products, returned 0, charged 0. Re-run under the same label to get only what changed.`
    : `Watch "${watchLabel}": no changes since the last run (${watchUnchanged} products unchanged, 0 charged).`));
} else if (pushed === 0 && storeUrls.length && !timeBudgetExceeded) {
  // Name the real per-store cause. Hardcoding "may not be Shopify, or products.json is disabled"
  // here re-introduced, at the aggregate level, exactly the mislabeling the per-store `reason`
  // above is careful to avoid: a 429/403/401/frozen storefront, or an HTML bot-check page, is a
  // retryable or merchant-side cause, and telling the buyer their store "may not be Shopify"
  // sends them to debug the one thing that is definitely fine. Observed live on the nightly health
  // probe 2026-10-15: allbirds.com 429'd the proxy egress IP and the log said so correctly, while
  // this status message still blamed a missing products.json endpoint.
  const why = erroredStores.length
    // Reasons are whole sentences and mostly end in '.', while the template below adds its own
    // '. See the log for details.' — trim one so the buyer doesn't read "deleted.. See the log".
    ? `fetching products failed for: ${erroredStores.map((s) => (erroredStoreReasons.has(s) ? `${s} — ${erroredStoreReasons.get(s).replace(/\.\s*$/, '')}` : `${s} (store may not be Shopify, or products.json is disabled)`)).join('; ')}`
    : filteredOutStores.length && !emptyStores.length
      ? `products were found but the filter${activeFilters.length === 1 ? '' : 's'} you set (${activeFilters.join(' / ')}) removed all of them`
      : emptyStores.length
        ? `Shopify returned zero products for: ${emptyStores.join(', ')}`
        : robotsBlockedStores.length
          ? `these stores' own robots.txt disallows the requested path, so they were skipped as a courtesy: ${robotsBlockedStores.join(', ')}`
          // Reached only when badUrls is the SOLE outcome (every other storeUrls entry would have
          // landed in erroredStores/filteredOutStores/emptyStores/robotsBlockedStores above) --
          // without this clause the branch above falls through to an empty emptyStores.join('')
          // and claims Shopify returned zero products for a store it never actually contacted.
          : `none of your storeUrls entries were a parseable http(s) URL: ${badUrls.join(', ')}`;
  await Actor.setStatusMessage(clampStatusMessage(`No products returned — ${why}. See the log for details.`));
} else if (pushed === 0 && timeBudgetExceeded) {
  await Actor.setStatusMessage(clampStatusMessage(`No products returned before the run approached its time limit.${timeBudgetNote}`));
} else if (emptyStores.length || filteredOutStores.length || erroredStores.length || badUrls.length || robotsBlockedStores.length || notReachedStores.length || timeBudgetExceeded) {
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} products. Issues: ${[...emptyStores.map((s) => `${s} (empty)`), ...filteredOutStores.map((s) => `${s} (filtered out)`), ...erroredStores.map((s) => `${s} (error)`), ...badUrls.map((s) => `${s} (not a valid URL)`), ...robotsBlockedStores.map((s) => `${s} (robots.txt disallowed)`), ...notReachedStores.map((s) => `${s} (not reached — run stopped early, see RUN_SUMMARY)`)].join(', ')}.${timeBudgetNote}`));
}

// The same per-URL outcomes as the webhook, written to the run's default key-value store so a
// consumer that polls runs (rather than receiving a webhook) can read them too:
// GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY. This is the only machine-readable
// way to tell an empty dataset's causes apart — the status message is prose for humans.
// Run-level completeness, so a consumer reads `complete` here exactly as it does on the other
// RUN_SUMMARY Actors in the fleet instead of having to know this one reports per URL. Derived
// only from the per-source records below plus the time budget -- no new claim. A run is complete
// only if every requested URL's feed was read to the end AND the run did not stop on the clock.
// `pushCrashError === null` on top of the per-source check: a crash during the DELISTED pass
// (below, after this loop) never touches `sourceOutcomes` at all, since every source's own
// outcome is already finalised by then -- without this, that case would read `complete: true`
// despite a charged row having been lost.
const runComplete = sourceOutcomes.length ? (sourceOutcomes.every((s) => s.complete === true) && !timeBudgetExceeded && pushCrashError === null) : null;
// First-cause-wins: the FIRST URL that fell short, not the last. `duplicate` is the one status
// that is not a shortfall -- those products were already delivered by an earlier URL in this run.
const STATUS_REASON = {
  badUrl: 'bad-url', notReached: 'not-reached', error: 'source-request-failed',
  empty: 'empty-source', filteredOut: 'filtered-out', watchBaselined: 'watch-baselined',
  watchNoChanges: 'watch-no-changes', duplicate: 'duplicate-source', robotsBlocked: 'robots-disallowed',
};
const firstShort = runComplete === false ? sourceOutcomes.find((s) => s.complete !== true) : null;
const shortSources = sourceOutcomes.filter((s) => s.complete !== true).length;
// A source with status `ok` that is nevertheless incomplete was cut short by the RUN, not by
// anything about that URL -- status and completeness are deliberately separate here. Name the
// actual stop cause with the fleet's vocabulary instead of a vague "source-incomplete".
// Per-source first: a URL that hit its own maxProductsPerStore cap was cut short by that cap, not
// by whatever later ended the run. Only fall back to the run-level stop cause.
const runStopReason = pushed >= maxResults ? 'max-results'
  : timeBudgetExceeded ? 'time-budget'
  : !keepGoing ? 'charge-limit'
  : 'source-incomplete';
// Which COUNT the perStore cap is measured against differs by mode, and testing the wrong one
// mis-attributes the stop cause (found cycle 4284 by a live varied_test): the scan loop breaks on
// `got >= perStore` in non-watch mode (DELIVERED, post-filter) and on `seenBeforeFilter >= perStore`
// in watch mode (SCANNED, pre-filter). Testing `scanned` unconditionally meant ANY filtered
// non-watch run that walked past perStore products -- i.e. the normal case for a selective filter --
// reported `max-products-per-store` even when it actually stopped on maxResults/time-budget/charge
// limit, sending the buyer to raise a knob that would change nothing. Live repro: maxResults 10,
// maxProductsPerStore 250, onSaleOnly+minDiscountPercent+maxPrice+productTypes on brooklinen.com
// scanned 500 / delivered 10 and claimed `max-products-per-store` instead of `max-results`.
const shortReason = (s) => (s.status === 'ok' && (watchMode ? s.scanned >= perStore : s.delivered >= perStore) ? 'max-products-per-store' : runStopReason);
const runSummary = {
  finishedAt: new Date().toISOString(),
  pushed,
  duplicateProducts,
  storesRequested: storeUrls.length,
  timeBudgetExceeded,
  complete: runComplete,
  sourcesIncomplete: shortSources,
  // Checked ahead of the per-source `firstShort` derivation, which cannot be trusted for this
  // cause: a delisted-pass crash leaves every `sourceOutcomes` entry `complete: true` (see
  // `runComplete` above), which would otherwise fall through to the `'time-budget'` fallback below
  // -- a flatly false cause for a run that never approached its time limit.
  incompleteReason: pushCrashError ? 'upstream-error' : runComplete !== false ? null
    : (firstShort ? (STATUS_REASON[firstShort.status] ?? shortReason(firstShort)) : 'time-budget'),
  incompleteDetail: pushCrashError ? pushCrashError : runComplete !== false ? null
    : (firstShort
      // `delivered` alone understates how far the feed was actually read whenever a filter is
      // active (c4284: delivered 10 of 500 scanned read as "read to 10 product(s)", which looks
      // like the feed only had 10 products in it). Name both counts when they differ, so the
      // buyer can tell "the catalog ran out" from "my filter is selective and a cap cut it short".
      ? `${firstShort.url}: ${firstShort.reason ?? (firstShort.status === 'ok' ? `delivered ${firstShort.delivered} product(s)${firstShort.scanned !== firstShort.delivered ? ` from ${firstShort.scanned} scanned` : ''}, stopped by ${shortReason(firstShort)}` : firstShort.status)}`
        + (shortSources > 1 ? ` (and ${shortSources - 1} other URL(s); see \`sources\`)` : '')
      : 'the run stopped on the time budget before every URL was read to the end'),
  watchLabel: watchMode ? watchLabel : null,
  watchSeeding: watchMode ? watchSeededThisRun > 0 : null,
  sources: sourceOutcomes,
};
// None of the cascade's branches above fire for a run that pushed rows and hit a cap
// (maxResults/maxProductsPerStore/charge-limit) with no per-store empty/filtered/errored/badUrl/
// not-reached issue -- `lastStatusMessage` is still null here in that case even though
// `runSummary` just computed a real incompleteReason/incompleteDetail (c4284a). Reuse that
// already-computed text instead of a second, possibly-drifting derivation.
if (lastStatusMessage === null && runComplete === false) {
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} products. Incomplete: ${runSummary.incompleteDetail}. Raise "Max results" (or narrow your filters) for the rest.`));
}
await Actor.setValue('RUN_SUMMARY', runSummary);

// Fires after every row is already pushed and charged, so a slow or failing webhook can never
// affect the result set or the bill — best-effort only, one attempt, short timeout, failures are
// a warning not a thrown error. This Actor's other two Actor.fail() sites (missing storeUrls,
// watch-lock contention) both fire during input/lock setup, before this point in the file is ever
// reached, so they can never show up here. The push-crash Actor.fail() below the webhook block CAN
// -- it is deferred past this POST on purpose (same h287/h289 shape as the rest of the fleet: a run
// that fails before the webhook fires would send nothing at all, the one case a consumer most needs
// to hear about) -- so `failed`/`errorMessage` key off `pushCrashError`, not a hardcoded false/null.
if (webhookUrl) {
  const env = Actor.getEnv();
  const payload = {
    actorRunId: env.actorRunId ?? null,
    defaultDatasetId: env.defaultDatasetId ?? null,
    finishedAt: new Date().toISOString(),
    pushed,
    duplicateProducts,
    storesScraped: storeUrls.length,
    erroredStores,
    emptyStores,
    filteredOutStores,
    robotsBlockedStores,
    notReachedStores,
    complete: runSummary.complete,
    sourcesIncomplete: runSummary.sourcesIncomplete,
    incompleteReason: runSummary.incompleteReason,
    incompleteDetail: runSummary.incompleteDetail,
    sources: sourceOutcomes,
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? watchSeededThisRun > 0 : null,
    watchChangeCounts: watchMode ? watchCounts : null,
    watchUnchanged: watchMode ? watchUnchanged : null,
    // c3928 fleet shape (see the comment above): the only cause that can reach this block and
    // still end the run FAILED.
    failed: pushCrashError !== null,
    errorMessage: pushCrashError,
    // Verbatim clamped text of the status the Console shows for this run; `null` on a clean run
    // with nothing to report (no status-message branch above fires on that path either).
    statusMessage: lastStatusMessage,
  };
  try {
    const resp = await gotScraping({
      url: webhookUrl,
      method: 'POST',
      responseType: 'text',
      throwHttpErrors: false,
      retry: { limit: 0 },
      timeout: { request: 10000 },
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.statusCode >= 400) log.warning(`webhookUrl POST returned ${resp.statusCode}; run result is unaffected.`);
    else log.info(`Posted completion summary to webhookUrl (${resp.statusCode}).`);
  } catch (err) {
    log.warning(`webhookUrl POST failed (${err.message}); run result is unaffected.`);
  }
}

// Deferred to the very last statement on purpose (h287/h289): failing any earlier would skip the
// RUN_SUMMARY write and the webhook above, the only two places a consumer can learn that a
// settled charge lost its row.
if (pushCrashError) await Actor.fail(clampStatusMessage(pushCrashError));

await Actor.exit();
