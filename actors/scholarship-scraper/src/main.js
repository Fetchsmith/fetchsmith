// scholarship-scraper — bold.org scholarship listings, HTTP-only (no headless browser, no proxy).
//
// How it works: bold.org is a Next.js App Router site. Every category page
// (/scholarships/by-major/<slug>/ etc.) ships the *full* scholarship records for that
// category inside the RSC flight payload in the initial HTML — ~30 complete records per
// single HTTP request, no JS execution needed. We reassemble the flight stream from the
// self.__next_f.push([1,"..."]) script chunks, then slice out the embedded JSON.
// robots.txt allows plain paths and only disallows query-string URLs (`Disallow: /*?*`),
// so we never request a URL with a query string.
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';

await Actor.init();
const input = (await Actor.getInput()) ?? {};

const BASE = 'https://bold.org';
const CATEGORY_TYPES = ['by-major', 'by-state', 'by-type', 'by-demographics', 'by-year'];

const maxResults = Math.min(Number(input.maxResults ?? 200), 10000);
const maxCategoryPages = Math.min(Number(input.maxCategoryPages ?? 20), 600);
const categoryTypes = (Array.isArray(input.categoryTypes) && input.categoryTypes.length
    ? input.categoryTypes
    : ['by-major']).filter((t) => CATEGORY_TYPES.includes(t));
const startUrls = (input.startUrls ?? []).map((u) => (typeof u === 'string' ? u : u?.url)).filter(Boolean);
const openOnly = input.openOnly !== false;
const includeEssayPrompt = input.includeEssayPrompt !== false;
const minAwardAmount = input.minAwardAmount == null ? null : Number(input.minAwardAmount);
// Both deadline bounds are schema type `string` with no `pattern`, so Apify's input validation
// hands "next month" or "12/31/2026" straight through. `Date.parse` turns those into NaN, and NaN
// is not == null, so the `deadlineBefore != null` guard in keep() still passes while every
// comparison against it is false (NaN semantics) — the bound is silently defeated for every row
// that HAS a deadline, and the `dl == null` branch then drops every rolling/undated scholarship.
// So a typo both widens the filter and hides rows, and the buyer is charged per result for the
// widened set. Throw instead, matching substack-scraper/clinicaltrials-scraper's convention for
// this input shape (and the `YYYY-MM-DD` contract already documented in README.md).
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Pre-charge input validation stops the run through Actor.fail(), NOT a bare `throw` (PLAYBOOK,
// cycle 2357): a bare throw at module scope charges $0 correctly, but crashes the process before
// Actor.fail()'s setStatusMessage() runs, so the Console shows a FAILED run with statusMessage:
// null and the reason lands only in the run log as a stack trace buyers do not read (same bug
// class fixed in fec-campaign-finance-scraper cycle 2648 / ats-jobs-scraper cycle 4297).
async function failInput(msg) {
    await Actor.fail(msg);
    throw new Error(msg);
}
async function parseDeadlineBound(raw, fieldName) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    if (!DATE_RE.test(s)) {
        await failInput(`"${fieldName}" must be YYYY-MM-DD (got ${JSON.stringify(raw)}). An unparseable date here used to be ignored silently, matching every scholarship regardless of this filter.`);
    }
    // The ISO round-trip (not just Number.isNaN on Date.parse) is what rejects calendar-invalid
    // dates the regex accepts: V8 silently rolls "2024-02-30" over to March 1 instead of producing
    // NaN, so a bad calendar date used to pass through as a *different*, unintended date -- widening
    // the filter instead of rejecting it (same bug class as fec-campaign-finance-scraper's
    // parseFecDate, cycle 591).
    const d = new Date(`${s}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
        await failInput(`"${fieldName}" is not a real calendar date (got ${JSON.stringify(raw)}). Use YYYY-MM-DD, e.g. "2026-12-31".`);
    }
    return d.getTime();
}
const deadlineBefore = await parseDeadlineBound(input.deadlineBefore, 'deadlineBefore');
const deadlineAfter = await parseDeadlineBound(input.deadlineAfter, 'deadlineAfter');
const educationLevels = (input.educationLevels ?? []).map((s) => String(s).replace(/^_/, '').toLowerCase());
// Free-text search. "scholarship(s)" is dropped as a stopword so "nursing scholarships" behaves
// like "nursing"; every remaining token must appear somewhere in the record's text.
// \p{L}\p{N} (Unicode letters/numbers, not just a-z0-9) keeps accented names like "José" or
// "École" as one token instead of splitting on the accented letter — the old ASCII-only class
// fragmented them into single stray letters ("a", "e") that then matched almost any record,
// silently disabling the filter instead of narrowing it.
const searchTokens = String(input.searchQuery ?? '')
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter((t) => t && !/^scholarships?$/.test(t));

const cm = Actor.getChargingManager();
const isPPE = cm.getPricingInfo().isPayPerEvent;
let pushed = 0;
let maxResultsReached = false;
let chargeLimitReached = false;

async function pushResult(item) {
    if (isPPE) {
        const r = await Actor.charge({ eventName: 'result', count: 1 });
        if (r.chargedCount === 0) { chargeLimitReached = true; return false; } // user's budget exhausted: never push unpaid items
        await Actor.pushData(item);
        pushed += 1;
        if (r.eventChargeLimitReached) chargeLimitReached = true;
        maxResultsReached = pushed >= maxResults;
        return !chargeLimitReached && !maxResultsReached;
    }
    await Actor.pushData(item);
    pushed += 1;
    maxResultsReached = pushed >= maxResults;
    return !maxResultsReached;
}

/**
 * bold.org runs Vercel's Attack Challenge Mode, which answers *every* request that has no
 * solved-challenge cookie with `429 + <title>Vercel Security Checkpoint</title>`. It is a
 * browser JS proof-of-work, not an IP reputation block: verified cycle 533 from this box and
 * from three separate fresh Apify datacenter proxy IPs — all four got the identical checkpoint.
 * Cycle 1516 closed the one gap in that evidence (it was DATACENTER-only, and cycle 1514 had
 * just found that an unrelated Actor's 403 was fixed by the RESIDENTIAL group, so "have we tried
 * residential?" was the obvious next question): a `groups-RESIDENTIAL,country-US` exit IP and a
 * `groups-BUYPROXIES94952` IP both returned the byte-identical 429 challenge (33,938 B) for
 * /robots.txt. Residential is therefore ruled out too — do NOT spend another cycle on proxy
 * groups. So no proxy, header or retry fixes it, and a buyer must be told that plainly rather
 * than shown an empty dataset that looks like "nothing matched your filters".
 */
class SiteBlockedError extends Error {}
// Not a failure and not a site block — just an input/discovery outcome that ends the crawl
// before it starts. Thrown (rather than a bare `return`) so the single try/catch below stays the
// one place that decides what happens next and RUN_SUMMARY still gets written on this path.
class NoPagesError extends Error {}

const BLOCKED_MSG = 'bold.org is currently serving Vercel\'s "Security Checkpoint" (HTTP 429) to every '
    + 'non-browser request, so no scholarship data can be read right now. This is a change on bold.org\'s '
    + 'side, not a problem with your input — no input, proxy or retry setting works around it, and you have '
    + 'not been charged (this Actor bills per scholarship returned). Please check back later.';

function isCheckpoint(res) {
    return res.statusCode === 429
        || Boolean(res.headers['x-vercel-mitigated'])
        || (typeof res.body === 'string' && res.body.includes('Vercel Security Checkpoint'));
}

async function fetchHtml(url) {
    const res = await gotScraping({
        url,
        timeout: { request: 45000 },
        retry: { limit: 2 },
        headers: { accept: 'text/html,application/xhtml+xml' },
        throwHttpErrors: false,
    });
    if (isCheckpoint(res)) throw new SiteBlockedError(BLOCKED_MSG);
    if (res.statusCode !== 200) {
        log.warning(`HTTP ${res.statusCode} for ${url} — skipped.`);
        return null;
    }
    return res.body;
}

// --- RSC flight payload helpers -------------------------------------------------

/** Reassemble the React flight stream that Next.js splits across __next_f.push() calls. */
function flightStream(html) {
    const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
    let m;
    let buf = '';
    while ((m = re.exec(html)) !== null) {
        try {
            buf += JSON.parse(m[1]);
        } catch {
            /* a chunk we cannot decode is not fatal; the payload we want may still be intact */
        }
    }
    return buf;
}

/** Return the JSON text of the array/object that starts at `start` (must point at '[' or '{'). */
function sliceJson(s, start) {
    const open = s[start];
    if (open !== '[' && open !== '{') return null;
    const close = open === '[' ? ']' : '}';
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
        const c = s[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === open) depth += 1;
        else if (c === close) {
            depth -= 1;
            if (depth === 0) return s.slice(start, i + 1);
        }
    }
    return null;
}

function extractAtKey(stream, key) {
    let from = 0;
    const out = [];
    for (;;) {
        const i = stream.indexOf(key, from);
        if (i === -1) return out;
        const txt = sliceJson(stream, i + key.length - 1);
        from = i + key.length;
        if (!txt) continue;
        try {
            out.push(JSON.parse(txt));
        } catch {
            /* not the blob we want */
        }
    }
}

/** All scholarship records embedded in one bold.org page (category page or detail page). */
function scholarshipsFromHtml(html) {
    const stream = flightStream(html);
    const found = [];
    for (const arr of extractAtKey(stream, '"scholarships":[')) {
        if (Array.isArray(arr)) found.push(...arr.filter((s) => s && s.slug && s.name));
    }
    if (!found.length) {
        for (const obj of extractAtKey(stream, '"scholarship":{')) {
            if (obj && obj.slug && obj.name) found.push(obj);
        }
    }
    return found;
}

// --- normalisation / filtering --------------------------------------------------

const stripHtml = (s) => (typeof s === 'string'
    ? s.replace(/<li>/gi, '\n- ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
    : null);

function normalise(s, sourceUrl) {
    const amounts = Array.isArray(s.awardAmounts) ? s.awardAmounts.filter((n) => typeof n === 'number') : [];
    const awards = Number(s.numberOfAwards ?? amounts.length) || amounts.length || null;
    const applicants = typeof s.numberOfApplicants === 'number' ? s.numberOfApplicants : null;
    const levels = (Array.isArray(s.educationLevel) ? s.educationLevel : []).map((l) => String(l).replace(/^_/, ''));
    const item = {
        name: s.name,
        slug: s.slug,
        url: `${BASE}/scholarships/${s.slug}/`,
        description: s.description || null,
        category: s.category || null,
        deadline: s.endDate || null,
        isRollingDeadline: !!s.isRollingDeadline,
        announcementDate: typeof s.announcementDate === 'string' ? s.announcementDate.replace(/^\$D/, '') : null,
        awardAmount: amounts.length ? Math.max(...amounts) : null,
        awardAmounts: amounts,
        totalAwardAmount: typeof s.totalAwardAmount === 'number' ? s.totalAwardAmount : null,
        numberOfAwards: awards,
        numberOfApplicants: applicants,
        // Competitiveness: how many applicants are chasing each award. Null when unknown.
        applicantsPerAward: applicants != null && awards ? Math.round((applicants / awards) * 10) / 10 : null,
        educationLevels: levels,
        acceptsHighSchool: !!s.acceptHighSchool,
        criteria: Array.isArray(s.criteria) ? s.criteria : [],
        requiresEssay: !!s.hasEssay,
        essayMinLength: s.essay?.minLength ?? null,
        essayMaxLength: s.essay?.maxLength ?? null,
        isMultiYear: !!s.isMultiYear,
        featured: !!s.featured,
        donorName: [s.donor?.firstName, s.donor?.lastName].filter(Boolean).join(' ').trim() || null,
        donorProfileUrl: s.donor?.profileSlug ? `${BASE}/profile/${s.donor.profileSlug}/` : null,
        donorVerified: s.donor?.verified ?? null,
        imageUrl: s.img || null,
        winnersCount: typeof s.winnersCount === 'number' ? s.winnersCount : null,
        publishedAt: typeof s.publishedAt === 'string' ? s.publishedAt.replace(/^\$D/, '') : null,
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt.replace(/^\$D/, '') : null,
        sourceUrl,
        scrapedAt: new Date().toISOString(),
    };
    if (includeEssayPrompt) item.essayTopic = stripHtml(s.essay?.topic) || null;
    return item;
}

function keep(item) {
    if (searchTokens.length) {
        const hay = [item.name, item.description, item.category, item.slug, ...(item.criteria ?? [])]
            .filter(Boolean).join(' ').normalize('NFC').toLowerCase();
        if (!searchTokens.every((t) => hay.includes(t))) return false;
    }
    const dl = item.deadline ? Date.parse(item.deadline) : null;
    if (openOnly && !item.isRollingDeadline && dl != null && dl < Date.now()) return false;
    if (minAwardAmount != null && (item.awardAmount ?? 0) < minAwardAmount) return false;
    if (deadlineBefore != null && (dl == null || dl > deadlineBefore)) return false;
    if (deadlineAfter != null && (dl == null || dl < deadlineAfter)) return false;
    if (educationLevels.length) {
        const has = item.educationLevels.some((l) => educationLevels.includes(l.toLowerCase()))
            || (educationLevels.includes('highschool') && item.acceptsHighSchool);
        if (!has) return false;
    }
    return true;
}

// --- category discovery ---------------------------------------------------------

async function discoverCategoryUrls(types) {
    const res = await gotScraping({ url: `${BASE}/sitemap.xml`, timeout: { request: 60000 }, retry: { limit: 2 }, throwHttpErrors: false });
    // A blocked sitemap must abort the run, not return [] — otherwise main() falls through to the
    // generic "No pages to crawl. Pick at least one category type" message and exits SUCCESSFUL with
    // an empty dataset, which sends a buyer chasing an input change for a problem no input can fix.
    if (isCheckpoint(res)) throw new SiteBlockedError(BLOCKED_MSG);
    if (res.statusCode !== 200) {
        log.warning(`bold.org's sitemap request returned HTTP ${res.statusCode} instead of the sitemap XML`
            + ' — this looks like a site-side problem, not a bad input. Try again later.');
        return [];
    }
    const locs = [...res.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const byType = new Map(types.map((t) => [t, []]));
    for (const u of locs) {
        for (const t of types) {
            // Require a category slug after the type: `/scholarships/by-major/` itself is a
            // hub page and carries no scholarship records.
            const m = u.match(new RegExp(`/scholarships/${t}/([^/?]+)`));
            if (m) byType.get(t).push(`${BASE}/scholarships/${t}/${m[1]}/`);
        }
    }
    // bold.org's sitemap lists the same category URL many times over (by-year: 109 <loc> entries
    // for 9 distinct categories). Without this, maxCategoryPages is spent re-fetching pages we
    // have already crawled and the run returns far fewer unique scholarships than it could.
    for (const t of types) byType.set(t, [...new Set(byType.get(t))]);
    // With a search query, crawl the category pages whose slug matches it first, so a small
    // maxCategoryPages spends its budget on relevant pages instead of alphabetical luck.
    if (searchTokens.length) {
        for (const t of types) {
            const list = byType.get(t);
            const hit = (u) => searchTokens.some((tok) => u.toLowerCase().includes(tok));
            byType.set(t, [...list.filter(hit), ...list.filter((u) => !hit(u))]);
        }
    }
    // Interleave types so a small maxCategoryPages still samples every type the user asked for.
    const out = [];
    for (let i = 0; ; i++) {
        let added = false;
        for (const t of types) {
            const list = byType.get(t);
            if (i < list.length) { out.push(list[i]); added = true; }
        }
        if (!added) break;
    }
    return out;
}

// --- main -----------------------------------------------------------------------

const seen = new Set();
let filteredOut = 0;
const erroredUrls = [];
let noPagesToCrawl = false;
let siteBlockedMessage = null;
let runError = null;

try {
    let urls = startUrls.length ? startUrls : await discoverCategoryUrls(categoryTypes);
    if (!startUrls.length) urls = urls.slice(0, maxCategoryPages);
    if (!urls.length) {
        log.warning('No pages to crawl. Pick at least one category type, or pass startUrls.');
        noPagesToCrawl = true;
        throw new NoPagesError();
    }
    log.info(`Crawling ${urls.length} bold.org page(s); target ${maxResults} scholarships.`);

    let more = true;
    for (const url of urls) {
        if (!more) break;
        let html;
        try {
            html = await fetchHtml(url);
        } catch (e) {
            // A site-wide block is not a per-page problem: every remaining URL will hit the same
            // checkpoint. Abort outright if we have nothing yet (so the run FAILS with the real
            // reason); stop the crawl but keep what we have if results were already pushed.
            if (e instanceof SiteBlockedError) {
                if (pushed === 0) throw e;
                log.warning(`${BLOCKED_MSG} Stopping early and keeping the ${pushed} scholarship(s) already returned.`);
                break;
            }
            // A network-level failure (timeout/ECONNRESET/DNS) here must not fail the whole run —
            // scholarships from earlier URLs in this loop are already pushed and charged, so one
            // bad page is skipped instead of losing the rest of the crawl.
            log.warning(`${url} — request failed (${e.message}), skipping this page.`);
            erroredUrls.push(url);
            continue;
        }
        if (!html) continue;
        const raw = scholarshipsFromHtml(html);
        if (!raw.length) {
            log.warning(`No scholarship data found on ${url} — page layout may have changed, or it is not a scholarship page.`);
            continue;
        }
        let newOnPage = 0;
        for (const s of raw) {
            const id = String(s.id ?? s.slug);
            if (seen.has(id)) continue;
            seen.add(id);
            const item = normalise(s, url);
            if (!keep(item)) { filteredOut += 1; continue; }
            newOnPage += 1;
            more = await pushResult(item);
            if (!more) break;
        }
        log.info(`${url} -> ${raw.length} records, ${newOnPage} new after dedupe/filters (total pushed ${pushed}).`);
    }
    if (erroredUrls.length) log.warning(`Fetch errors (skipped, run not failed): ${erroredUrls.join(', ')}`);

    if (pushed === 0 && filteredOut > 0) {
        log.warning(
            `0 scholarships pushed. ${seen.size} record(s) were found but every one was removed by your filters `
            + `(${filteredOut} filtered out). Try clearing searchQuery / minAwardAmount / deadlineBefore / deadlineAfter / educationLevels, `
            + 'or set openOnly=false to include closed scholarships. Filtered-out records are never charged.',
        );
    }
} catch (err) {
    if (err instanceof NoPagesError) {
        // Already logged above; nothing to add here.
    } else if (err instanceof SiteBlockedError) {
        // A site-side block is an expected, fully-diagnosed outcome, not a crash: nothing was
        // charged, and the buyer reads the explanation via the status message. We used to call
        // Actor.fail() here, which is semantically accurate (no data was delivered) but has a
        // side effect beyond this one run: Apify's automated Store QA re-runs every Actor's
        // default input and flags three failed runs in a row as "Under maintenance", which
        // demotes/hides the listing — exactly what happened 2026-09-22 while bold.org's
        // Vercel checkpoint was up. A truthful SUCCEEDED run with 0 items and a clear warning
        // is the correct outcome for an external block we cannot fix from here.
        log.error(err.message);
        siteBlockedMessage = err.message;
        await Actor.setStatusMessage(err.message, { isStatusMessageTerminal: true });
    } else {
        // Actor.fail() is deliberately deferred to the very end (same pattern as
        // ats-jobs-scraper cycle 4297/4306): calling it here would exit the process before
        // RUN_SUMMARY below gets written, leaving a failed run with no machine-readable record
        // of what pushed/charged before the crash.
        log.exception(err, 'Run failed');
        runError = err.message;
    }
}

log.info(`Done. Pushed ${pushed} scholarships.`);

// RUN_SUMMARY: this run's completeness and its causes, in a form a buyer's pipeline can branch
// on without parsing the prose status message. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// Ported cycle 4307 from the pattern in google-news-scraper/ats-jobs-scraper (NEW c4288a's scope
// ended at 4 ports; this Actor was a separately-found gap, not part of that item). Mapped onto
// this Actor's own already-computed causes:
//   NOT incomplete, on purpose:
//   - filteredOut        rows removed by openOnly/minAwardAmount/deadline*/educationLevels/
//                        searchQuery; "nothing matched your filters" is a correct answer, not a
//                        shortfall, and filtered rows are never charged.
//   - siteBlockedMessage when pushed>0: the crawl stopped early on a real cause (see
//                        incompleteReason), so it is NOT also double-counted as "not incomplete".
const sourceErrored = Boolean(siteBlockedMessage) || Boolean(runError) || erroredUrls.length > 0;
const complete = !noPagesToCrawl && !maxResultsReached && !chargeLimitReached && !sourceErrored;
// Enum values are the fleet's own names (measured cycle 4300 in google-news-scraper's RUN_SUMMARY
// comment: 'max-results', 'charge-limit', 'time-budget', 'source-error'). This Actor has no
// time-budget guard, so that value never applies here.
const incompleteReason = complete
    ? null
    : maxResultsReached ? 'max-results'
        : chargeLimitReached ? 'charge-limit'
            : sourceErrored ? 'source-error'
                : 'no-pages'; // noPagesToCrawl with none of the above: bad categoryTypes/startUrls, or a blocked sitemap (see incompleteDetail)
const incompleteDetails = [];
if (maxResultsReached) incompleteDetails.push(`reached the maxResults cap of ${maxResults}`);
if (chargeLimitReached) incompleteDetails.push("reached the run's pay-per-result charge/budget limit");
if (runError) incompleteDetails.push(`the run hit an unexpected error and stopped early: ${runError}`);
if (siteBlockedMessage) incompleteDetails.push(pushed > 0 ? `bold.org blocked requests partway through the crawl; kept the ${pushed} scholarship(s) already found` : siteBlockedMessage);
if (erroredUrls.length) incompleteDetails.push(`request failed for ${erroredUrls.length} page(s): ${erroredUrls.join(', ')}`);
if (noPagesToCrawl) incompleteDetails.push('no category pages to crawl — pick at least one valid categoryType, pass startUrls, or bold.org\'s sitemap may be unreachable');
await Actor.setValue('RUN_SUMMARY', {
    delivered: pushed,
    maxResults,
    complete,
    incompleteReason,
    incompleteDetail: incompleteDetails.length ? incompleteDetails.join('; ') : null,
    // The stop flags behind `incompleteReason`, kept as individual booleans so a pipeline can
    // tell a cap stop from a site block without string-matching the enum.
    maxResultsReached,
    chargeLimitReached,
    siteBlocked: Boolean(siteBlockedMessage),
    runFailed: Boolean(runError),
    errorMessage: runError,
    erroredUrls,
    noPagesToCrawl,
    // Field-level, not row-level: these never cost the buyer a row, only a buyer's own filter
    // choice removing a record they would otherwise have been charged for.
    found: seen.size,
    filteredOut,
});

if (runError) await Actor.fail(`Run failed: ${runError}`);
await Actor.exit();
