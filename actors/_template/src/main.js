// TEMPLATE: HTTP-only Apify Actor with pay-per-event charging.
// Rules: no headless browser; charge 'result' only for items actually pushed; stop when the user's budget is hit.
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import * as cheerio from 'cheerio';

await Actor.init();
// Soft-deadline guard: a hard platform kill mid-run loses whatever RUN_SUMMARY/watch-baseline
// bookkeeping a source-specific Actor does at the end, and can look like a source failure to the
// buyer. Stop proactively with a safety margin instead. Wire timeBudgetOk() into any retry sleep
// and any per-page/per-item loop (see google-news-scraper or court-records-scraper for the fuller
// pattern, including a distinct `incompleteReason: 'time-budget'` in the run summary).
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }

const input = (await Actor.getInput()) ?? {};
const maxResults = Math.min(Number(input.maxResults ?? 50), 5000);

const cm = Actor.getChargingManager();
let pushed = 0;

const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// Apify settles a charge the instant Actor.charge() returns, with no in-run way to reverse it
// (confirmed against the platform docs, c4390) -- so a throw from Actor.pushData() AFTER a
// successful charge (e.g. a dataset-API timeout; the real repro was google-news-scraper run
// i6HJAXUL7rean4tNM, charged 3/pushed 2, c4348) must never be left to propagate uncaught: that
// would crash the process before any RUN_SUMMARY/status-message code below gets to run, hiding
// the charged-but-undelivered row even from the Actor's own records. Catch it here, name it
// plainly, and stop -- do not try to retry or recover the push (a stale/invalid buffer is the
// more likely cause than a transient one). c4394 fleet survey found this exact gap, unguarded,
// on the majority of this fleet's pushResult()-shaped Actors; see `NEW c4394a` in tasks/queue.md
// before copying this file without this try/catch.
let pushCrashError = null;
async function pushResult(item) {
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'result', count: 1 });
    if (r.chargedCount === 0) return false; // user's budget exhausted: never push unpaid items
    try {
      await Actor.pushData(item); pushed += 1;
    } catch (err) {
      pushCrashError = `This run was charged for 1 result that then failed to save to the dataset `
        + `(${err.message}). Apify settles a charge the instant it is made with no in-run way to `
        + `reverse it, so this charge cannot be undone here -- if it needs reviewing, contact Apify `
        + `support from this Actor's page in Apify Console. Stopping the run now rather than risk `
        + `this happening again unseen.`;
      return false;
    }
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1; // non-PPE run (e.g. developer test): no charging
  return pushed < maxResults;
}

// `timeout: { request: ms }` bounds ONE HTTP attempt, not one fetchHtml call: got retries
// internally (`retry: { limit: 2 }`), so a host that accepts the connection and then answers
// nothing costs ~4x the number below -- measured 12.2s for a 3000ms setting against a socket
// that accepts and never replies (cycle 2646). That is how `remote-jobs-scraper` lost a whole
// 180s run to one blackholing board while 111 already-collected rows went unpushed. An
// AbortSignal bounds the WHOLE call including got's own retries (same test: exactly 3.0s), so
// clamp it to the remaining time budget and a dead upstream can never eat the run.
async function fetchHtml(url, opts = {}) {
  const left = remainingMs();
  const budgetMs = left === Infinity ? 30000 : Math.max(2000, Math.min(30000, left));
  const res = await gotScraping({
    url,
    timeout: { request: budgetMs },
    signal: AbortSignal.timeout(budgetMs),
    retry: { limit: 2 },
    ...opts,
  });
  return res.body;
}

try {
  // ---- source-specific logic goes here ----
  // Example: iterate pages, parse with cheerio, call pushResult(item) for each row; break when it
  // returns false. Check timeBudgetOk() at the top of each page/item iteration too, not just here.
  if (!timeBudgetOk()) throw new Error('Out of time budget before any work started');
  const html = await fetchHtml('https://example.com/');
  const $ = cheerio.load(html);
  await pushResult({ title: $('title').text().trim(), url: 'https://example.com/' });
} catch (err) {
  log.exception(err, 'Run failed');
  await Actor.fail(`Run failed: ${err.message}`);
}
// pushResult() returns false (not a throw) on a charge-then-push crash, so a real Actor's own
// loop keeps going past the single example call above -- check it once here, after the loop
// has had its chance to stop on its own `false` return, same place every other RUN_SUMMARY/
// status-message logic belongs (deferred to the end, per PLAYBOOK, so nothing upstream is skipped).
if (pushCrashError) {
  log.error(pushCrashError);
  await Actor.fail(pushCrashError);
}
log.info(`Done. Pushed ${pushed} results.`);
await Actor.exit();
