// c3968 probe — measures, from this box's datacenter IP (no proxy, the exact condition that
// produced the c3967 bug), what a Shopify product-page fetch actually comes back as.
//
// Two questions it answers, neither of which the c3967 fix could answer on a sample of one:
//   (1) UNDER-MATCH: which real interstitial <title> shapes does BOT_CHALLENGE_TITLE_RE miss?
//       (PerimeterX ships "Access to this page has been denied", which `^access denied` misses.)
//   (2) OVER-MATCH / false-positive risk of the proposed POSITIVE-evidence gate: does every
//       genuine Shopify product page carry at least one storefront marker? If any real page
//       lacks all of them, requiring one would stop charging for real data (lost revenue), which
//       is strictly worse than the bug being fixed.
//
// Read-only. No Actor.charge, no Apify run, no spend. Usage: node corpus/probe-interstitial.mjs
import { gotScraping } from 'got-scraping';
import * as cheerio from 'cheerio';

// The denylist as shipped in src/main.js build 0.1.144 (c3967) — kept in sync by hand; this
// probe scores it, it is not the source of truth.
const BOT_CHALLENGE_TITLE_RE = /^(just a moment|verify (you('re|r browser)|your (connection|identity))|attention required|access denied|checking your browser|are you (a )?human|one more step|please wait)\b/i;

const STORES = [
  'https://www.allbirds.com',      // the c3967 reproducer
  'https://www.brooklinen.com',    // publishes no inventory quantities (cycle 2264 case)
  'https://magicspoon.com',        // native Subscribe & Save
  'https://cometeer.com',          // Recharge-backed subscriptions
  'https://rothys.com',
  'https://www.gymshark.com',
  'https://bombas.com',
  'https://www.chubbiesshorts.com',
  'https://www.deathwishcoffee.com',
  'https://mejuri.com',
  'https://drsquatch.com',
  'https://hiutdenim.co.uk',
];

const get = (url, accept) => gotScraping({
  url,
  timeout: { request: 25000 },
  retry: { limit: 1 },
  headers: { accept, 'accept-language': '' },
  throwHttpErrors: false,
  signal: AbortSignal.timeout(25000),
});

// Candidate POSITIVE markers: things a real Shopify storefront product page renders and a
// challenge/block interstitial never does. Each is reported separately so the gate can be built
// from whichever subset actually holds on every real page measured.
function markers($, body) {
  return {
    ogTypeProduct: ($('meta[property="og:type"]').attr('content') || '').trim().toLowerCase() === 'product',
    ogUrlProducts: /\/products\//.test($('meta[property="og:url"]').attr('content') || ''),
    ldProduct: $('script[type="application/ld+json"]').toArray().some((el) => {
      try {
        const d = JSON.parse($(el).contents().text());
        const types = (Array.isArray(d) ? d : [d]).flatMap((x) => [x?.['@type'], ...(x?.['@graph'] ?? []).map((g) => g?.['@type'])]);
        return types.filter(Boolean).map(String).some((t) => /product/i.test(t));
      } catch { return false; }
    }),
    shopifyGlobal: /Shopify\.(shop|theme|routes)|ShopifyAnalytics|cdn\.shopify\.com/.test(body),
    addToCartForm: $('form[action*="/cart/add"]').length > 0,
  };
}

const rows = [];
for (const origin of STORES) {
  const row = { origin, handle: null, listStatus: null, pageStatus: null, title: null, denylistHit: null, markers: null, bytes: null, err: null };
  try {
    const list = await get(`${origin}/products.json?limit=1`, 'application/json');
    row.listStatus = list.statusCode;
    const handle = JSON.parse(list.body)?.products?.[0]?.handle;
    if (!handle) throw new Error('no handle in products.json');
    row.handle = handle;
    const page = await get(`${origin}/products/${handle}`, 'text/html,application/xhtml+xml');
    row.pageStatus = page.statusCode;
    row.bytes = page.body.length;
    const $ = cheerio.load(page.body);
    row.title = $('title').first().text().trim() || null;
    row.denylistHit = !!(row.title && BOT_CHALLENGE_TITLE_RE.test(row.title));
    row.markers = markers($, page.body);
  } catch (e) {
    row.err = e.message;
  }
  rows.push(row);
  const m = row.markers;
  const mset = m ? Object.entries(m).filter(([, v]) => v).map(([k]) => k).join(',') || 'NONE' : '-';
  console.log(
    `${row.origin}\n  list=${row.listStatus} page=${row.pageStatus} bytes=${row.bytes} handle=${row.handle}\n`
    + `  title=${JSON.stringify(row.title)}\n  denylistHit=${row.denylistHit} markers=${mset}${row.err ? ` err=${row.err}` : ''}`,
  );
}

const real = rows.filter((r) => r.markers && Object.values(r.markers).some(Boolean));
const blocked = rows.filter((r) => r.markers && !Object.values(r.markers).some(Boolean));
console.log(`\n=== SUMMARY (n=${rows.length}) ===`);
console.log(`real product pages (>=1 marker): ${real.length}`);
console.log(`zero-marker pages (interstitial/block candidates): ${blocked.length}`);
console.log(`  of those, caught by the shipped denylist: ${blocked.filter((r) => r.denylistHit).length}`);
console.log(`  MISSED by the shipped denylist: ${blocked.filter((r) => !r.denylistHit).map((r) => `${r.origin} ${JSON.stringify(r.title)}`).join(' | ') || 'none'}`);
console.log(`FALSE POSITIVES (real page the denylist would reject): ${real.filter((r) => r.denylistHit).map((r) => r.origin).join(' | ') || 'none'}`);
for (const k of ['ogTypeProduct', 'ogUrlProducts', 'ldProduct', 'shopifyGlobal', 'addToCartForm']) {
  console.log(`marker ${k}: present on ${real.filter((r) => r.markers[k]).length}/${real.length} real pages, ${blocked.filter((r) => r.markers[k]).length}/${blocked.length} blocked pages`);
}
console.log(`errors: ${rows.filter((r) => r.err).map((r) => `${r.origin} (${r.err})`).join(' | ') || 'none'}`);
