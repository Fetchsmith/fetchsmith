import { createHash } from 'crypto';
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';

await Actor.init();
const input = (await Actor.getInput()) ?? {};

const STATUS_MESSAGE_MAX = 500;
// Apify silently truncates `statusMessage` at 500 chars -- watchLabel has no schema maxLength
// (plain textfield), so a long caller-supplied value could push the trailing remediation sentence
// off the end. `suffix` is RESERVED out of the budget rather than appended after clamping (fleet
// convention, cf. fec-campaign-finance-scraper:1114), so the "what do I do now" advice always
// survives even if the base (which also carries the echoCap'd watchLabel) has to be cut.
// `lastStatusMessage` records the exact clamped text of the most recent status set anywhere in
// the run (c3928 fleet shape), so the webhook payload can carry the same words the Apify console
// shows instead of counts only. Captured here because every setStatusMessage/Actor.fail site in
// this file is being routed through this helper (c3937).
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
    const budget = Math.max(STATUS_MESSAGE_MAX - suffix.length, 0);
    if (msg.length <= budget) {
        lastStatusMessage = msg + suffix;
        return lastStatusMessage;
    }
    const cut = msg.slice(0, Math.max(budget - 4, 0));
    const lastSpace = cut.lastIndexOf(' ');
    lastStatusMessage = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
    return lastStatusMessage;
};
const echoCap = (s, max = 60) => (s.length > max ? `${s.slice(0, max)}...` : s);

// Pre-charge input validation stops the run through Actor.fail(), NOT a bare `throw` (PLAYBOOK,
// cycle 2357): a bare throw does charge $0 correctly, but it leaves the FAILED run's
// `statusMessage` empty, so the explanation lands only in the run log as a stack trace -- which
// buyers do not read. Actor.fail() calls setStatusMessage() before exiting. This Actor was not
// among the four c2357 converted and still had every pre-charge stop (startUrl parsing, date
// bounds, pscCodes/award-amount/expiring guards, the post-probe filter-drop guard) as a bare
// throw until cycle 2649 (c2648's fleet-wide follow-up). Safe from a top-level-await module
// because Actor.init() has always run by the time input is parsed.
// The trailing `throw` is unreachable in practice (Actor.fail() process.exit()s before its
// promise resolves) and exists only so a rejected value can never fall through as "no filter".
async function failInput(msg) {
    await Actor.fail(msg);
    throw new Error(msg);
}

const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }
let timeBudgetExceeded = false;

const API = 'https://api.usaspending.gov/api/v2/search/spending_by_award/';
const PAGE_SIZE = 100; // API max for this endpoint

// award_type_codes must come from ONE group per request — mixing contract and grant codes
// returns HTTP 400 "must only contain types from one group". So each selected category is
// its own paginated query and the results are merged here.
//
// Every category also carries "F0xx" codes alongside its legacy 2-digit ones — both sets are
// live in USAspending's own /api/v2/references/award_types/ groupings, and F001/F002/F003/F004/
// F006/F010 are NOT rare: live-checked 2026-09-26 (and re-checked cycle 2549, 2026-11-01, via
// /api/v2/search/spending_by_award_count/ since 2007-10-01 — all six have grown roughly 2x-10x
// in the 5 weeks between checks, so the 2026-09-26 figures were themselves an undercount, not a
// one-off: F001 167,102 grants, F002 27,387 grants, F003 13,597 loans, F004 153,424 loans, F006
// 67,617 direct payments, F010 2,354 other-financial-assistance), including some of the single
// largest awards in the dataset (e.g. a $22.4B DOE loan guarantee to Georgia Power, a $17.7B
// EV-battery loan to BlueOval SK, both still present as of cycle 2549). Before the original fix
// those codes were entirely absent from every category's query, so any buyer filtering by
// category silently never saw them. F005/F007/F009 were measured at 0 awards on 2026-09-26 but
// are NOT zero any more (cycle 2549 re-check, same count endpoint/window): F005 is now 9,062
// "other" awards, F007 is 61,264 direct-payment awards, F009 is 1,417 "other" awards — only F008
// is still genuinely 0. All four (F005/F007/F008/F009) were already being queried regardless of
// count, so this was never a reachability bug, only a stale comment — but it is corrected here
// because the old "returned 0 awards" wording, read on its own, could wrongly look like
// permission to drop these codes as dead weight in a future "simplify this" pass: dropping F007
// alone would silently delete 61k+ real direct-payment awards from every unfiltered pull. Keep
// all four codes in their categories regardless of what any future count check reads.
const CATEGORIES = {
    contracts: { codes: ['A', 'B', 'C', 'D'], kind: 'contract' },
    idvs: { codes: ['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E'], kind: 'contract' },
    grants: { codes: ['02', '03', '04', '05', 'F001', 'F002'], kind: 'assistance' },
    direct_payments: { codes: ['06', '10', 'F006', 'F007'], kind: 'assistance' },
    other_financial_assistance: { codes: ['09', '11', '-1', 'F005', 'F008', 'F009', 'F010'], kind: 'assistance' },
    loans: { codes: ['07', '08', 'F003', 'F004'], kind: 'loan' },
};

// Every award kind has its own field mapping on the API. These are the fields verified to
// come back with real (non-null) data for that kind — NOT because the API rejects a field
// outside a kind's mapping (it does not: live-verified cycle 2885, a cross-kind field like
// "End Date"/"NAICS" on the loan kind, and even a made-up field name, all come back 200 with
// that key set to null, no 400). Only `sort` is strictly validated — against both `fields` and
// the kind's own sort mapping, see SORTS/SUB_SORTS below — so a copy-paste field-list bug would
// silently deliver an always-null column instead of erroring; keep these lists accurate per kind.
const BASE_FIELDS = [
    'Award ID', 'Recipient Name', 'Recipient UEI', 'recipient_id',
    'Awarding Agency', 'Awarding Sub Agency', 'Funding Agency', 'Funding Sub Agency',
    'Description', 'Last Modified Date', 'Base Obligation Date',
    'Place of Performance State Code', 'Place of Performance Country Code', 'Place of Performance Zip5', 'pop_city_name',
    'recipient_location_city_name', 'recipient_location_state_code', 'recipient_location_country_name',
    'recipient_location_address_line1', 'generated_internal_id', 'def_codes',
];
const KIND_FIELDS = {
    contract: ['Award Amount', 'Total Outlays', 'Start Date', 'End Date', 'Contract Award Type', 'NAICS', 'PSC'],
    assistance: ['Award Amount', 'Total Outlays', 'Start Date', 'End Date', 'Award Type', 'Assistance Listings'],
    loan: ['Loan Value', 'Subsidy Cost', 'Issued Date', 'Award Type', 'Assistance Listings'],
};
// The API rejects any `sort` value that is not also in `fields` — so sorts are per-kind too.
const SORTS = {
    awardAmount: { contract: 'Award Amount', assistance: 'Award Amount', loan: 'Loan Value' },
    lastModifiedDate: { contract: 'Last Modified Date', assistance: 'Last Modified Date', loan: 'Last Modified Date' },
    startDate: { contract: 'Start Date', assistance: 'Start Date', loan: 'Issued Date' },
    recipientName: { contract: 'Recipient Name', assistance: 'Recipient Name', loan: 'Recipient Name' },
};

// Sub-award rows come from the same endpoint with `subawards: true`, but they have their own
// field mapping — same caveat as BASE_FIELDS/KIND_FIELDS above: putting a prime-award field
// like "Award Amount" in `fields` is NOT itself a 400 (live-verified cycle 2885: comes back
// null, 200 OK); only SORTING by a prime-award field is a hard 400 "not found in Sub-Award
// mappings" (assertFiltersApplied's probeField, below, already relies on this correctly). This
// list is the API's own Sub-Award mapping, taken verbatim from that 400 error text.
const SUB_FIELDS = [
    'Sub-Award ID', 'Sub-Award Type', 'Sub-Awardee Name', 'Sub-Award Date', 'Sub-Award Amount',
    'Sub-Award Description', 'Sub-Recipient UEI',
    'Awarding Agency', 'Awarding Sub Agency',
    'Prime Award ID', 'Prime Recipient Name', 'Prime Award Recipient UEI', 'prime_award_recipient_id',
];
// Sub-awards carry no "last modified" date; that sort falls back to the sub-award action date.
const SUB_SORTS = {
    awardAmount: 'Sub-Award Amount',
    lastModifiedDate: 'Sub-Award Date',
    startDate: 'Sub-Award Date',
    recipientName: 'Sub-Awardee Name',
};

// startUrl: paste a usaspending.gov saved-search link instead of re-picking keyword/award-type
// filters by hand. The site stores every Advanced Search behind an opaque hash
// (usaspending.gov/search?hash=<32 hex> or /search/<32 hex>); api.usaspending.gov's own public,
// documented endpoint resolves that hash back into the filter object the UI built ("Accepts a
// hash generated by /api/v2/references/filter/ and returns an Advanced Search filter object" --
// api.usaspending.gov/docs/endpoints).
//
// Deliberately partial: the resolved object can also carry agency/location/NAICS/PSC/
// award-amount/date-range filters, but no live example this Actor could inspect (including
// usaspending.gov's own "search by keyword" blog posts, which is the mechanism's documented use
// case) ever populated those -- only `keyword` and (via the UI's award-type checkboxes)
// `awardType`. Mapping the others' nested shapes without a real populated example to check
// against would mean guessing, and a wrong guess silently drops or mis-applies a filter the
// pasted URL actually set. So only keyword and award-type are carried over; anything else
// present in the pasted search is named in a warning instead of silently dropped.
const startUrlInput = input.startUrl ? String(input.startUrl).trim() : null;
let startUrlKeywords = [];
let startUrlCategories = [];
if (startUrlInput) {
  let host;
  try {
    host = new URL(startUrlInput).hostname.replace(/^www\./, '');
  } catch {
    await failInput(`"startUrl" is not a valid URL: ${JSON.stringify(startUrlInput)}`);
  }
  if (host !== 'usaspending.gov') {
    await failInput(`"startUrl" must be a usaspending.gov link, got host ${JSON.stringify(host)}.`);
  }
  const hashMatch = startUrlInput.match(/[?&#]hash=([a-f0-9]{32})/i) ?? startUrlInput.match(/\/search\/([a-f0-9]{32})/i);
  if (!hashMatch) {
    await failInput(
      '"startUrl" is a usaspending.gov link but no saved-search hash was found in it (expected '
      + '?hash=<32 hex chars> or /search/<32 hex chars>). Copy the link from the "Share" action '
      + 'on a usaspending.gov Advanced Search results page.',
    );
  }
  const hash = hashMatch[1].toLowerCase();
  let resolveResp;
  try {
    resolveResp = await gotScraping({
      url: 'https://api.usaspending.gov/api/v2/references/hash/',
      method: 'POST',
      json: { hash },
      responseType: 'json',
      throwHttpErrors: false,
    });
  } catch (err) {
    // Same network-level failure mode as postPage's retry loop, but this is a single pre-flight
    // call before any row is pushed or charged, so fail fast with a message that says what to do
    // instead of letting a raw TimeoutError surface as an unexplained crash.
    await failInput(
      `"startUrl"'s saved-search hash (${hash}) could not be resolved: the request to `
      + `api.usaspending.gov failed (${err.message}). This is a network-level failure, not a bad `
      + 'link -- re-run the Actor; nothing was charged.',
    );
  }
  if (resolveResp.statusCode !== 200 || !resolveResp.body?.filter?.filters) {
    await failInput(
      `"startUrl"'s saved-search hash (${hash}) could not be resolved (HTTP ${resolveResp.statusCode}). `
      + 'It may have expired, or the link was mistyped -- copy it fresh from usaspending.gov.',
    );
  }
  const resolved = resolveResp.body.filter.filters;
  const unapplied = [];

  const rawKeyword = resolved.keyword;
  if (rawKeyword && typeof rawKeyword === 'object') {
    const vals = Array.isArray(rawKeyword) ? rawKeyword : Object.values(rawKeyword);
    // The UI preserves the literal quote marks a buyer typed for a phrase search (e.g.
    // `"national monument"`); confirmed live against /api/v2/search/spending_by_award/ that
    // quoted and unquoted forms return identical results, so stripping them is cosmetic only.
    startUrlKeywords = vals.map((v) => String(v).trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  }

  const rawAwardType = Array.isArray(resolved.awardType) ? resolved.awardType : [];
  if (rawAwardType.length) {
    const codeToCategory = new Map();
    for (const [name, def] of Object.entries(CATEGORIES)) {
      for (const code of def.codes) codeToCategory.set(code, name);
    }
    const matched = new Set();
    const unmatched = [];
    for (const code of rawAwardType) {
      const cat = codeToCategory.get(code);
      if (cat) matched.add(cat);
      else unmatched.push(code);
    }
    startUrlCategories = [...matched];
    if (unmatched.length) unapplied.push(`award type code(s) ${unmatched.join(', ')} (no matching category)`);
  }

  for (const [field, label] of [
    ['selectedAwardingAgencies', 'awarding agency'], ['selectedFundingAgencies', 'funding agency'],
    ['selectedRecipients', 'recipient'], ['selectedLocations', 'place of performance'],
    ['selectedRecipientLocations', 'recipient location'],
    ['awardAmounts', 'award amount'],
    ['time_period', 'custom date range'], ['timePeriodFY', 'fiscal year'],
  ]) {
    const v = resolved[field];
    const nonEmpty = v && (Array.isArray(v) ? v.length : Object.keys(v).length);
    if (nonEmpty) unapplied.push(label);
  }
  // naicsCodes/pscCodes are always `{require:[],exclude:[],counts:[]}` even when unset -- a
  // plain Object.keys().length check on them is always 3 and would false-positive every time
  // (caught by a real local run against a hash with no NAICS/PSC filter set).
  for (const [field, label] of [['naicsCodes', 'NAICS code'], ['pscCodes', 'PSC code']]) {
    const v = resolved[field];
    const nonEmpty = v && ['require', 'exclude', 'counts'].some((k) => Array.isArray(v[k]) && v[k].length);
    if (nonEmpty) unapplied.push(label);
  }
  if (unapplied.length) {
    log.warning(
      `"startUrl" also had a ${unapplied.join(', ')} filter set on usaspending.gov, but this Actor `
      + 'only carries the keyword and award-type filters over from a pasted link -- set the '
      + 'equivalent input (agencies/fundingAgencies/recipients/placeOfPerformanceStates/'
      + 'recipientStates/naicsCodes/pscCodes/minAwardAmount/maxAwardAmount/startDate/endDate) '
      + 'by hand if you need it too.',
    );
  }
  log.info(
    `"startUrl" resolved hash ${hash}: ${startUrlKeywords.length} keyword(s)`
    + (startUrlCategories.length ? `, award categories [${startUrlCategories.join(', ')}]` : ', no award-type filter')
    + '. These override the "keywords"/"awardCategories" inputs.',
  );
}

const isSubaward = String(input.awardLevel ?? 'prime').toLowerCase().trim() === 'subaward';

const categories = (startUrlCategories.length ? startUrlCategories : (input.awardCategories ?? ['contracts']))
    .map((c) => String(c).toLowerCase().trim())
    .filter((c) => Object.hasOwn(CATEGORIES, c));
if (!categories.length) categories.push('contracts');

const today = new Date();
const isoDay = (d) => d.toISOString().slice(0, 10);
// The API refuses time_period start dates before 2007-10-01.
const EARLIEST = '2007-10-01';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Round-trip through Date.UTC rather than just checking the regex shape: Date.UTC normalizes
// an impossible day (Feb 30 -> Mar 2) instead of rejecting it, so the regex alone would accept
// a calendar-impossible date. (The pre-cycle-2315 version of this code had no validity check at
// all -- `String(input.startDate).slice(0, 10)` just sliced whatever was typed and sent it to
// USAspending as-is.)
const isValidYmd = (y, m, d) => {
    if (!(m >= 1 && m <= 12)) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const parseDateBound = async (raw, field, fallback) => {
    if (raw == null || raw === '') return fallback;
    const s = String(raw).trim().slice(0, 10);
    if (!DATE_RE.test(s) || !isValidYmd(Number(s.slice(0, 4)), Number(s.slice(5, 7)), Number(s.slice(8, 10)))) {
        await failInput(`"${field}" is not a real calendar date: ${JSON.stringify(raw)}. Use YYYY-MM-DD, e.g. 2026-08-01.`);
    }
    return s;
};
const endDate = await parseDateBound(input.endDate, 'endDate', isoDay(today));
const startDate = await parseDateBound(input.startDate, 'startDate', isoDay(new Date(today.getTime() - 365 * 86400_000)));
if (startDate > endDate) {
    await failInput(`"startDate" (${startDate}) is after "endDate" (${endDate}) — the window is empty. Swap them.`);
}
const effectiveStart = startDate < EARLIEST ? EARLIEST : startDate;

const keywords = (startUrlKeywords.length ? startUrlKeywords : (input.keywords ?? [])).map((k) => String(k).trim()).filter(Boolean);
// Top-tier agency names exactly as USAspending spells them (GET /api/v2/references/toptier_agencies/,
// 111 agencies, live-snapshotted 2026-09-30). The "agencies" filter below matches this field
// case-sensitively -- live-verified cycle 1009/1010: "department of energy" -> 0 rows,
// "Department of Energy" -> 3 -- but names like "Department of Energy" and "National Aeronautics
// and Space Administration" carry lowercase function words ("of", "and", "the") that a blind
// .toUpperCase()/title-case would mangle, so this is a real lookup table, not a transform.
const TOPTIER_AGENCY_NAMES = [
  '400 Years of African-American History Commission', 'Access Board', 'Administrative Conference of the U.S.',
  'Advisory Council on Historic Preservation', 'African Development Foundation', 'Agency for International Development',
  'American Battle Monuments Commission', 'Appalachian Regional Commission', 'Armed Forces Retirement Home',
  'Barry Goldwater Scholarship and Excellence In Education Foundation', "Commission for the Preservation of America's Heritage Abroad",
  'Commission of Fine Arts', 'Commission on Civil Rights', 'Committee for Purchase from People Who Are Blind or Severely Disabled',
  'Commodity Futures Trading Commission', 'Consumer Financial Protection Bureau', 'Consumer Product Safety Commission',
  'Corporation for National and Community Service', 'Corps of Engineers - Civil Works',
  'Council of the Inspectors General on Integrity and Efficiency', 'Court Services and Offender Supervision Agency',
  'Defense Nuclear Facilities Safety Board', 'Delta Regional Authority', 'Denali Commission', 'Department of Agriculture',
  'Department of Commerce', 'Department of Defense', 'Department of Education', 'Department of Energy',
  'Department of Health and Human Services', 'Department of Homeland Security', 'Department of Housing and Urban Development',
  'Department of Justice', 'Department of Labor', 'Department of State', 'Department of Transportation',
  'Department of Veterans Affairs', 'Department of the Interior', 'Department of the Treasury', 'District of Columbia Courts',
  'Election Assistance Commission', 'Environmental Protection Agency', 'Equal Employment Opportunity Commission',
  'Executive Office of the President', 'Export-Import Bank of the United States', 'Farm Credit System Insurance Corporation',
  'Federal Communications Commission', 'Federal Deposit Insurance Corporation', 'Federal Election Commission',
  'Federal Financial Institutions Examination Council', 'Federal Labor Relations Authority', 'Federal Maritime Commission',
  'Federal Mediation and Conciliation Service', 'Federal Mine Safety and Health Review Commission',
  'Federal Permitting Improvement Steering Council', 'Federal Trade Commission', 'General Services Administration',
  'Government Accountability Office', 'Gulf Coast Ecosystem Restoration Council', 'Harry S Truman Scholarship Foundation',
  'Institute of Museum and Library Services', 'Inter-American Foundation', 'International Trade Commission',
  'James Madison Memorial Fellowship Foundation', 'Japan-United States Friendship Commission',
  'John F. Kennedy Center for the Performing Arts', 'Marine Mammal Commission', 'Merit Systems Protection Board',
  'Millennium Challenge Corporation', 'Morris K. Udall and Stewart L. Udall Foundation',
  'National Aeronautics and Space Administration', 'National Archives and Records Administration',
  'National Capital Planning Commission', 'National Council on Disability', 'National Credit Union Administration',
  'National Endowment for the Arts', 'National Endowment for the Humanities', 'National Labor Relations Board',
  'National Mediation Board', 'National Science Foundation', 'National Transportation Safety Board',
  'Northern Border Regional Commission', 'Nuclear Regulatory Commission', 'Nuclear Waste Technical Review Board',
  'Occupational Safety and Health Review Commission', 'Office of Government Ethics', 'Office of Navajo and Hopi Indian Relocation',
  'Office of Personnel Management', 'Office of Special Counsel', 'Overseas Private Investment Corporation',
  'Patient-Centered Outcomes Research Trust Fund', 'Peace Corps', 'Pension Benefit Guaranty Corporation', 'Presidio Trust',
  'Privacy and Civil Liberties Oversight Board', 'Public Buildings Reform Board', 'Railroad Retirement Board',
  'Securities and Exchange Commission', 'Selective Service System', 'Small Business Administration',
  'Social Security Administration', 'Southeast Crescent Regional Commission', 'Southwest Border Regional Commission',
  'Surface Transportation Board', 'U.S. Agency for Global Media', 'U.S. Interagency Council on Homelessness',
  'U.S. International Development Finance Corporation', 'United States Chemical Safety Board',
  'United States Court of Appeals for Veterans Claims', 'United States Trade and Development Agency', 'Vietnam Education Foundation',
];
const AGENCY_NAME_BY_LOWER = new Map(TOPTIER_AGENCY_NAMES.map((n) => [n.toLowerCase(), n]));
const unknownAgencyNames = [];
const canonAgencyName = (name) => {
  const canonical = AGENCY_NAME_BY_LOWER.get(name.toLowerCase());
  if (!canonical) { unknownAgencyNames.push(name); return name; }
  if (canonical !== name) log.info(`Agency name "${name}" matched USAspending's "${canonical}" — the "agencies"/"fundingAgencies" filters compare these case-sensitively, so it was corrected for you.`);
  return canonical;
};
const agencies = (input.agencies ?? []).map((a) => String(a).trim()).filter(Boolean).map(canonAgencyName);
const fundingAgencies = (input.fundingAgencies ?? []).map((a) => String(a).trim()).filter(Boolean).map(canonAgencyName);
// Forward-compatible: an unrecognised name is still sent (USAspending may add/rename agencies), but
// say so loudly -- unlike a dropped value, a name USAspending doesn't match narrows results to
// nothing rather than widening them (same rationale as sam-gov-opportunities-scraper's setAsideTypes,
// cycle 1008).
if (unknownAgencyNames.length) {
  log.warning(
    `Agency name ${unknownAgencyNames.map((n) => `"${n}"`).join(', ')} is not one of USAspending's ${TOPTIER_AGENCY_NAMES.length} top-tier agency names `
    + '(see https://api.usaspending.gov/api/v2/references/toptier_agencies/) — sent through as-is, but USAspending matches agency names exactly, '
    + 'so an unrecognised spelling narrows your results to nothing rather than widening them. Fix the spelling or drop it.',
  );
}
const recipients = (input.recipients ?? []).map((r) => String(r).trim()).filter(Boolean);
const awardIds = (input.awardIds ?? []).map((a) => String(a).trim()).filter(Boolean);
const states = (input.placeOfPerformanceStates ?? []).map((s) => String(s).trim().toUpperCase()).filter(Boolean);
const recipientStates = (input.recipientStates ?? []).map((s) => String(s).trim().toUpperCase()).filter(Boolean);
const recipientTypes = (input.recipientTypes ?? []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
const naicsCodes = (input.naicsCodes ?? []).map((c) => String(c).trim()).filter(Boolean);
// The API rejects anything but 1-4 uppercase alphanumerics with a 422, so uppercase here
// (buyers type "r425") and fail fast on the rest with a message that names the bad code.
const pscCodes = (input.pscCodes ?? []).map((c) => String(c).trim().toUpperCase()).filter(Boolean);
const badPsc = pscCodes.find((c) => !/^[A-Z0-9]{1,4}$/.test(c));
if (badPsc) {
  await failInput(`"pscCodes" entry ${JSON.stringify(badPsc)} is not a PSC code — must be 1 to 4 letters/digits, e.g. "R425" (leaf), "R4" or "10" (prefix group), "R" (whole category).`);
}
// Disaster Emergency Fund Codes (re-verified live against api.usaspending.gov/api/v2/references/def_codes/,
// 2026-10-10): of the API's 52 accepted codes, exactly 9 carry a `disaster` flag -- L/M/N/O/P/U/V are
// "covid_19" and 1/Z are "infrastructure" (IIJA, P.L. 117-58 non-emergency/emergency). The schema enum
// is those 9; the other 43 codes are unflagged appropriation codes we deliberately do not surface.
// Restricted to the Apify UI's enum, so unlike every other filter above this one cannot be sent
// misspelled -- USAspending itself fails CLOSED (400, names the valid list) on any value outside its
// 52, so no canary probe is needed in guardedFilters() below. Note `1` is a digit, not a letter:
// the .toUpperCase() normalization below is a no-op for it, which is correct.
const defCodes = (input.defCodes ?? []).map((c) => String(c).trim().toUpperCase()).filter(Boolean);
const minAwardAmount = input.minAwardAmount != null ? Number(input.minAwardAmount) : null;
const maxAwardAmount = input.maxAwardAmount != null ? Number(input.maxAwardAmount) : null;
if (minAwardAmount != null && maxAwardAmount != null && minAwardAmount > maxAwardAmount) {
  await failInput(`"minAwardAmount" (${minAwardAmount}) is greater than "maxAwardAmount" (${maxAwardAmount}) — no award can ever match. Swap them.`);
}
const expiringWithinDays = input.expiringWithinDays != null ? Number(input.expiringWithinDays) : null;
const expiringAfterDays = input.expiringAfterDays != null ? Number(input.expiringAfterDays) : null;
if (expiringWithinDays != null && (!Number.isFinite(expiringWithinDays) || expiringWithinDays < 1)) {
  await failInput('"expiringWithinDays" must be a positive integer number of days.');
}
if (expiringAfterDays != null && (!Number.isFinite(expiringAfterDays) || expiringAfterDays < 0)) {
  await failInput('"expiringAfterDays" must be a non-negative integer number of days.');
}
if (expiringAfterDays != null && expiringWithinDays == null) {
  log.warning('"expiringAfterDays" requires "expiringWithinDays" to also be set -- ignoring "expiringAfterDays".');
}
if (expiringAfterDays != null && expiringWithinDays != null && expiringAfterDays >= expiringWithinDays) {
  await failInput(`"expiringAfterDays" (${expiringAfterDays}) must be less than "expiringWithinDays" (${expiringWithinDays}) — otherwise no award can ever match.`);
}
if (expiringWithinDays != null && isSubaward) {
  log.warning('"expiringWithinDays"/"expiringAfterDays" only apply in awardLevel="prime" mode -- sub-award records carry no period-of-performance end date. Ignoring.');
}
// Categories whose rows carry no period-of-performance end date at all, so the client-side
// expiring filter below can never keep one: loans have no "End Date" in the API's own loan
// field mapping, and IDVs do request it but USAspending returns null for every single one
// (live-verified cycle 884: 10/10 IDVs, 4 agencies, start years 2008-2025, all endDate null).
// Warn up front rather than returning a silent zero -- same rule as the subaward warning above.
const NO_END_DATE_CATEGORIES = new Set(['idvs', 'loans']);
if (expiringWithinDays != null && !isSubaward) {
  const blind = categories.filter((c) => NO_END_DATE_CATEGORIES.has(c));
  const usable = categories.filter((c) => !NO_END_DATE_CATEGORIES.has(c));
  if (blind.length) {
    log.warning(
      `"expiringWithinDays" can never match award categor${blind.length > 1 ? 'ies' : 'y'} [${blind.join(', ')}] `
      + '-- USAspending reports no period-of-performance end date for those, so every such row is dropped. '
      + (usable.length
          ? `Only [${usable.join(', ')}] can match this run.`
          : 'That is every category you selected, so this run will return zero rows: drop "expiringWithinDays", '
            + 'or add a category that does carry an end date (contracts, grants, direct_payments, other_financial_assistance).'),
    );
  }
}
const includeOpportunityScore = Boolean(input.includeOpportunityScore);
if (includeOpportunityScore && isSubaward) {
  log.warning('"includeOpportunityScore" only applies in awardLevel="prime" mode -- sub-award records carry no period-of-performance end date to score recompete urgency from. Ignoring.');
}
const effectiveIncludeOpportunityScore = includeOpportunityScore && !isSubaward;
// Period-of-performance end date has no server-side filter on this API (its `time_period`
// date_type is restricted to action_date/date_signed/last_modified_date -- verified live,
// a "period_of_performance_current_end_date" date_type is rejected with a 400 naming the
// three valid values), so this is applied client-side against the "End Date" field this
// Actor already fetches for every contract/assistance row -- same "filter what we already
// have, before charging" shape as shopify's price filters.
const TODAY_UTC = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
function daysUntilEnd(endDateStr) {
  if (!endDateStr) return null;
  const d = new Date(`${endDateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.round((d - TODAY_UTC) / 86400000);
}
function passesExpiringFilter(item) {
  if (expiringWithinDays == null || isSubaward) return true;
  const days = daysUntilEnd(item.endDate);
  if (days == null || days < 0 || days > expiringWithinDays) return false;
  if (expiringAfterDays != null && days < expiringAfterDays) return false;
  return true;
}

// Deterministic (non-LLM) 0-100 "how worth pursuing is this" score, modeled on a smaller
// competitor's published "AI Opportunity Scoring" feature (confirmed cycle 549 to itself be a
// plain weighted formula, not an actual model call) -- every weight below is also spelled out
// in the README so it reads as a transparent heuristic, not a black box, matching this fleet's
// honesty standard for e.g. expiringWithinDays above.
const PRIORITY_TECH_TERMS = [
  'artificial intelligence', ' ai ', 'machine learning', 'cyber', 'cybersecurity', 'cloud computing',
  'cloud', 'solar', 'renewable energy', 'clean energy', 'quantum', 'robotics', 'autonomous',
  'biotechnology', 'biotech', 'semiconductor', 'data analytics',
];
// IDVs/BPAs are an ongoing multi-year vehicle (a relationship to pursue, not a one-off), so they
// score above a one-time definitive contract; grants/assistance/loans score lowest since this
// formula is aimed at recompete/bid-style opportunities, not funding awards.
const CATEGORY_TYPE_SCORE = { idvs: 15, contracts: 12, grants: 8, other_financial_assistance: 6, direct_payments: 5, loans: 4 };
function opportunityScore(item) {
  // 1) Award size, log-scaled 0-40 so a $50M+ mega-award doesn't swamp every other factor the
  //    way a linear scale would.
  const amount = item.awardAmount ?? 0;
  const amountScore = amount > 0 ? Math.min(40, (Math.log10(amount + 1) / Math.log10(50_000_000)) * 40) : 0;
  // 2) Tech/priority-sector keyword match, 0-25. Prefers the buyer's own "keywords" input (it
  //    already searched on them, so a hit there is the more relevant signal) and falls back to
  //    a fixed priority-sector list otherwise.
  const haystack = `${item.description ?? ''} ${item.naicsDescription ?? ''} ${item.pscDescription ?? ''}`.toLowerCase();
  const termList = keywords.length ? keywords.map((k) => k.toLowerCase()) : PRIORITY_TECH_TERMS;
  const keywordScore = termList.some((t) => haystack.includes(t)) ? 25 : 0;
  // 3) Award category, 0-15 (see CATEGORY_TYPE_SCORE comment above).
  const typeScore = CATEGORY_TYPE_SCORE[item.awardCategory] ?? 5;
  // 4) Recompete urgency, 0-20: higher the sooner the period of performance ends, 0 past 365
  //    days out or already expired -- same daysUntilEnd() used by expiringWithinDays above.
  const days = daysUntilEnd(item.endDate);
  const urgencyScore = (days != null && days >= 0 && days <= 365) ? Math.round(20 * (1 - days / 365)) : 0;
  return Math.round(Math.min(100, amountScore + keywordScore + typeScore + urgencyScore));
}
const sortBy = Object.hasOwn(SORTS, input.sortBy) ? input.sortBy : 'awardAmount';
const order = input.order === 'asc' ? 'asc' : 'desc';
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 10000);
const maxPagesPerCategory = Math.min(Math.max(Number(input.maxPagesPerCategory ?? 50), 1), 200);
// Both schema ceilings -- a "raise X" remedy is unreachable advice once the buyer is already here
// (same defect class fixed on google-play-reviews-scraper c4243 / google-news-scraper c4241).
const maxResultsAtCeiling = maxResults === 10000;
const maxPagesAtCeiling = maxPagesPerCategory === 200;
const watchLabel = String(input.watchLabel ?? '').trim();
const watchChanges = Boolean(input.watchChanges);

// Convenience completion ping (same shape as grants-gov-scraper, cycle 421). A bad value is
// warned and ignored rather than thrown -- this is a notification nicety, not core function.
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

// Watch mode: a stateful "only new awards/sub-awards since my last run" filter. Both prime
// and sub-award mode have a real "new since last time" concept (new awards get made, new
// sub-awards get filed), unlike FEC's candidates mode which returns a fixed roster. The
// baseline (award/sub-award ids already delivered under this label+filter set) lives in a
// NAMED key-value store on the buyer's own account so it survives across runs.
const WATCH_STORE = 'fetchsmith-usaspending-watch';
const SEED_CAP = 20000; // bound the cost of a baseline run against a broad/unfiltered category
const WATCH_KEEP = 20000; // bound the record size; oldest ids fall off first
let baselineTruncated = 0; // ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label
// Per-category page cap used only while seeding, independent of the buyer's own
// maxPagesPerCategory cost cap -- same fix as eu-ted-tenders/uk-find-a-tender: the buyer's
// own scan-depth budget must never also bound how comprehensive a baseline is, or an
// incremental run would report older, merely-unscanned awards as "new".
const SEED_PAGE_CAP = 1000;

function watchKeyFor(label, criteria) {
  const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
  const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
  return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

const watchMode = watchLabel.length > 0;
// watchChanges only makes sense in prime mode: sub-award records carry no reliable
// last-modified/amount drift signal (subAwardDate is a static filing date), unlike prime
// awards where USAspending's own "Last Modified Date" plus amount/outlays/end-date are thin
// fields that genuinely mutate post-publication (change orders, option exercises, extensions).
const effectiveWatchChanges = watchChanges && !isSubaward;
if (watchMode && watchChanges && isSubaward) {
  log.warning(
    '"watchChanges" is only supported in awardLevel="prime" mode -- sub-award records have no '
    + 'reliable drift signal to compare against. Ignoring the flag; watch mode still alerts on genuinely new sub-awards.',
  );
}
// Change-blind filters (the cycle 860/861/1560/1561/1567 class): a filter whose job is to narrow
// the query also decides which rows reach changesBetween() at all, so a filter ON A WATCHED FIELD
// makes that field's change structurally undetectable -- the row simply stops matching and the run
// reports nothing. Two instances here, and the second one is a NEW SUB-SHAPE for this class: it is
// a CLIENT-side filter (passesExpiringFilter, applied at the top of the row loop, before the
// already-seen/changed branch), not a server-side param. Same outcome either way -- the row is
// dropped before the comparison -- so the question is "can any filter exclude the row", not "is it
// sent to the API".
//   1) minAwardAmount/maxAwardAmount -> USAspending's own `award_amounts` lower_bound/upper_bound,
//      filtering exactly the 'Award Amount' field that snapshotOf() reads as awardAmount. Neither
//      direction is safe, because an award amount is NOT monotonic: an upper bound blinds increases
//      (change orders, option exercises, added obligations -- the dominant direction and the main
//      reason to watch amounts at all), a lower bound blinds de-obligations/descopes. Live-measured
//      at cycle 1568 ($0, real api.usaspending.gov): award 70T05026F5900N033, Award Amount
//      $958,748.70, returns 1 row with upper_bound=1000000 and 0 rows with upper_bound=900000.
//   2) expiringWithinDays/expiringAfterDays -> a window on period-of-performance end date, which
//      snapshotOf() watches as endDate. An extension is exactly what moves endDate, and a long
//      enough extension pushes the award out of the window, so the row is dropped and the
//      extension -- "your recompete just slipped", the single most valuable alert this Actor's own
//      expiring-contract use case promises -- is never reported.
// Advisory only: all four inputs default to null, so a plain watchChanges run fires nothing.
const watchChangeBlindFilters = [];
if (watchMode && effectiveWatchChanges) {
  if (minAwardAmount != null || maxAwardAmount != null) {
    watchChangeBlindFilters.push('awardAmount');
    log.warning(
      'watchChanges cannot see an amount change that crosses your own amount bound: '
      + `${[minAwardAmount != null ? `minAwardAmount=${minAwardAmount}` : null, maxAwardAmount != null ? `maxAwardAmount=${maxAwardAmount}` : null].filter(Boolean).join(' / ')}`
      + ' is sent to USAspending as the server-side award_amounts filter on the same "Award Amount" '
      + 'field this run watches for changes. An award whose amount moves out of your bound stops '
      + 'matching the query entirely, so the change is never compared and never reported -- the run '
      + 'just says nothing was new. Both directions are affected: an upper bound hides increases '
      + '(change orders, option exercises), a lower bound hides de-obligations and descopes.',
    );
  }
  // effectiveWatchChanges is already false in subaward mode, where expiringWithinDays is ignored
  // with its own warning, so no isSubaward guard is needed here.
  if (expiringWithinDays != null) {
    watchChangeBlindFilters.push('endDate');
    log.warning(
      `watchChanges cannot see a period-of-performance extension past your own window: expiringWithinDays=${expiringWithinDays}`
      + `${expiringAfterDays != null ? ` (with expiringAfterDays=${expiringAfterDays})` : ''} drops each award by its `
      + 'end date before the change comparison runs, and endDate is also one of the fields this run '
      + 'watches. An extension long enough to push the award out of the window makes the row vanish '
      + 'instead of being reported as changed -- so the one alert you most likely wanted here, "this '
      + 'recompete just slipped", is the one it cannot deliver.',
    );
  }
  if (watchChangeBlindFilters.length) {
    log.warning(
      'What to do: run the watchChanges label WITHOUT the filter that overlaps the field you care '
      + 'about (drop minAwardAmount/maxAwardAmount for amount drift, drop expiringWithinDays for '
      + 'extensions) and filter the delivered rows yourself, or keep two labels -- a narrow one for '
      + 'new awards and a wide one with watchChanges for drift on the awards you already track.',
    );
  }
}

let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let watchSkipped = 0;
let changedCount = 0;
// award/sub-award id -> last-seen snapshot of thin fields (already fetched, no extra API
// calls) that can change on an otherwise-already-delivered PRIME award: lastModifiedDate
// (USAspending's own "this record changed" signal), awardAmount/totalOutlays (contracts and
// assistance) or loanValue/subsidyCost (loans), and endDate (period-of-performance
// extensions). effectiveWatchChanges decides whether a change re-delivers the row; the
// snapshot itself is always kept current so turning the flag on later detects only future
// drift, not a backlog since the baseline.
const watchSeen = new Map();

function snapshotOf(item) {
  return {
    lastModifiedDate: item.lastModifiedDate ?? null,
    awardAmount: item.awardAmount ?? null,
    totalOutlays: item.totalOutlays ?? null,
    loanValue: item.loanValue ?? null,
    subsidyCost: item.subsidyCost ?? null,
    endDate: item.endDate ?? null,
  };
}

// A changed award is re-delivered with these fields describing exactly what moved, so a buyer
// doesn't have to diff the row against their own last-seen copy to find out.
function changesBetween(prev, next) {
  if (!prev) return null;
  const types = [];
  const previous = {};
  for (const field of ['lastModifiedDate', 'awardAmount', 'totalOutlays', 'loanValue', 'subsidyCost', 'endDate']) {
    if (prev[field] !== undefined && prev[field] !== null && prev[field] !== next[field]) {
      types.push(field);
      previous[field] = prev[field];
    }
  }
  return types.length ? { types, previous } : null;
}

if (watchMode) {
  // When awardIds is set every other filter is dropped by buildFilters (exact-ID lookup), so
  // the fingerprint follows that override instead of also keying on filters with no effect on
  // the actual query sent -- same rule eu-ted-tenders applies to its expertQuery override.
  const criteria = awardIds.length
    ? { awardLevel: isSubaward ? 'subaward' : 'prime', awardIds: [...awardIds].sort() }
    : {
      awardLevel: isSubaward ? 'subaward' : 'prime',
      categories: [...categories].sort(),
      keywords: [...keywords].sort(),
      agencies: [...agencies].sort(),
      fundingAgencies: [...fundingAgencies].sort(),
      recipients: [...recipients].sort(),
      states: [...states].sort(),
      recipientStates: [...recipientStates].sort(),
      recipientTypes: [...recipientTypes].sort(),
      naicsCodes: [...naicsCodes].sort(),
      pscCodes: [...pscCodes].sort(),
      defCodes: [...defCodes].sort(),
      minAwardAmount: minAwardAmount ?? null,
      maxAwardAmount: maxAwardAmount ?? null,
      // Raw day counts, not resolved dates -- the countdown moves every day on its own (same
      // rolling-default rule as startDate/endDate below), but the buyer's chosen thresholds
      // don't, so fingerprinting the raw numbers doesn't force a fresh baseline daily.
      expiringWithinDays: expiringWithinDays ?? null,
      expiringAfterDays: expiringAfterDays ?? null,
      // Raw buyer input, not the resolved value -- startDate/endDate default to "one year
      // ago"/"today" and roll forward every single day, so fingerprinting the resolved value
      // would force a fresh baseline daily (a daily version of the cycle-297 FEC electionYear
      // trap, which only rolls every two years).
      startDateRaw: input.startDate ?? null,
      endDateRaw: input.endDate ?? null,
    };
  watchStore = await Actor.openKeyValueStore(WATCH_STORE);
  const { key, fingerprint } = watchKeyFor(watchLabel, criteria);
  watchKey = key;
  const existing = await watchStore.getValue(key);
  if (existing && Array.isArray(existing.seenIds)) {
    watchRecord = existing;
    // Pre-change-tracking records stored `seenIds` as a flat array of id strings (every
    // record predates this feature) -- those ids get a null snapshot, so effectiveWatchChanges
    // only starts detecting drift from this run onward, never against a backlog it never captured.
    for (const entry of existing.seenIds) {
      if (entry && typeof entry === 'object') {
        watchSeen.set(String(entry.i), {
          lastModifiedDate: entry.m ?? null,
          awardAmount: entry.a ?? null,
          totalOutlays: entry.o ?? null,
          loanValue: entry.l ?? null,
          subsidyCost: entry.s ?? null,
          endDate: entry.e ?? null,
        });
      } else {
        watchSeen.set(String(entry), {
          lastModifiedDate: null, awardAmount: null, totalOutlays: null, loanValue: null, subsidyCost: null, endDate: null,
        });
      }
    }
    log.info(
      `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
      + `${watchSeen.size} already-delivered award(s)/sub-award(s). Only ones NOT in that baseline will be returned and charged`
      + (effectiveWatchChanges ? ', plus any already-delivered prime award whose last-modified date, amount, outlays or end date changed.' : '.'),
    );
  } else {
    watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
    seeding = true;
    log.info(
      `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline `
      + 'run. It records which awards/sub-awards already match and returns ZERO results (you are charged nothing). '
      + 'Run it again on the same label and filters -- on a schedule, typically -- to get only what is new since now.',
    );
  }
}

async function saveWatchRecord(status) {
  const all = Array.from(watchSeen.entries());
  const entries = all.slice(-WATCH_KEEP);
  // An id past the record cap is not forgotten harmlessly: the next run does not find it in the
  // baseline, so it is delivered and CHARGED again even though the buyer already paid for it.
  // The dropped end is oldest-FIRST-SEEN (re-seeing an id re-uses its existing Map key and does
  // not move it), so on USAspending -- where an award keeps matching the same filter for years --
  // the ids that fall off are exactly the long-lived awards that will match again on the very
  // next run. SEED_CAP == WATCH_KEEP here, so a baseline that fills its own cap starts evicting
  // as soon as the first incremental run adds anything. The cap itself is deliberate (KV record
  // size budget); the bug was that it applied in silence.
  baselineTruncated = all.length - entries.length;
  baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
  if (baselineTruncated > 0) {
    log.warning(
      `The baseline for "${watchLabel}" exceeded the ${WATCH_KEEP}-entry record cap; the ${baselineTruncated} `
      + 'oldest award/sub-award id(s) were dropped and will be returned and CHARGED as new on a future run '
      + `(${baselineTruncatedTotal} dropped over the life of this label). Narrow the watch query `
      + '(agencies, keywords, state, minAmount, the date window, awardTypes) or split it across several '
      + 'labels so each baseline stays under the cap.',
    );
  }
  await watchStore.setValue(watchKey, {
    ...watchRecord,
    label: watchLabel,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: status,
    runCount: (watchRecord.runCount ?? 0) + 1,
    seenCount: entries.length,
    truncatedLastRun: baselineTruncated,
    truncatedTotal: baselineTruncatedTotal,
    // Compact per-entry shape (id + 6 short-keyed snapshot fields) -- WATCH_KEEP can hold up
    // to 20,000 of these in one KV record.
    seenIds: entries.map(([id, snap]) => ({
      i: id, m: snap.lastModifiedDate, a: snap.awardAmount, o: snap.totalOutlays, l: snap.loanValue, s: snap.subsidyCost, e: snap.endDate,
    })),
  });
}

function buildFilters(codes) {
    const filters = {
        award_type_codes: codes,
        time_period: [{ start_date: effectiveStart, end_date: endDate }],
    };
    // Exact-ID lookup is exclusive: every other filter is dropped and the date window is
    // widened to the API's full supported range, so an award_ids match can never be silently
    // hidden by an unrelated filter — same trap class as grants-gov's oppNum, clinicaltrials'
    // nctIds and nih-reporter's projectNums.
    if (awardIds.length) {
        filters.award_ids = awardIds;
        filters.time_period = [{ start_date: EARLIEST, end_date: isoDay(today) }];
        return filters;
    }
    if (keywords.length) filters.keywords = keywords;
    if (recipients.length) filters.recipient_search_text = recipients;
    if (agencies.length || fundingAgencies.length) {
        filters.agencies = [
            ...agencies.map((name) => ({ type: 'awarding', tier: 'toptier', name })),
            ...fundingAgencies.map((name) => ({ type: 'funding', tier: 'toptier', name })),
        ];
    }
    if (states.length) {
        filters.place_of_performance_locations = states.map((state) => ({ country: 'USA', state }));
    }
    if (recipientStates.length) {
        filters.recipient_locations = recipientStates.map((state) => ({ country: 'USA', state }));
    }
    if (recipientTypes.length) filters.recipient_type_names = recipientTypes;
    if (minAwardAmount != null || maxAwardAmount != null) {
        const bound = {};
        if (minAwardAmount != null) bound.lower_bound = minAwardAmount;
        if (maxAwardAmount != null) bound.upper_bound = maxAwardAmount;
        filters.award_amounts = [bound];
    }
    // 2/4/6-digit NAICS prefixes are all accepted and ORed by the API; grants/loans have no
    // NAICS so this filter just returns nothing for those categories rather than erroring.
    if (naicsCodes.length) filters.naics_codes = { require: naicsCodes };
    // PSC takes the flat-list form (NOT the tiered ["Service","R","R4","R425"] paths the
    // filter-tree endpoint returns — those only work inside `require`). 1-4 char prefixes are
    // all accepted and ORed, verified: R425 17,465 + R499 71,409 = 88,874 for the pair, exactly.
    // Only contracts/IDVs carry a PSC, so grants/loans/direct payments return nothing here.
    if (pscCodes.length) filters.psc_codes = pscCodes;
    if (defCodes.length) filters.def_codes = defCodes;
    return filters;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function postPage(body) {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        if (!timeBudgetOk()) {
            timeBudgetExceeded = true;
            return null;
        }
        let resp;
        try {
            resp = await gotScraping({
                url: API,
                method: 'POST',
                json: body,
                responseType: 'text', // error bodies are not always JSON; parse explicitly
                throwHttpErrors: false,
                retry: { limit: 0 },
                timeout: { request: 60000 },
                headers: { accept: 'application/json', 'content-type': 'application/json' },
            });
        } catch (err) {
            // A network-level failure (timeout, ECONNRESET, DNS) throws instead of resolving with
            // a status code — without this catch it crashes the whole run instead of retrying like
            // a 429/5xx does, even though the same backoff is exactly as valid here.
            const waitS = attempt * 10;
            log.warning(`USAspending request failed (${err.message}); retrying in ${waitS}s (${attempt}/4).`);
            await sleep(Math.min(waitS * 1000, Math.max(remainingMs(), 0)));
            continue;
        }

        if (resp.statusCode === 429 || resp.statusCode >= 500) {
            // A server Retry-After has no upper bound of its own (a real one logged elsewhere on
            // this fleet: 3600s) -- never let it sleep past this run's own timeout.
            const waitS = Number(resp.headers['retry-after']) || attempt * 10;
            const waitMs = Math.min(waitS * 1000, Math.max(remainingMs(), 0));
            log.warning(`USAspending returned ${resp.statusCode}; retrying in ${Math.round(waitMs / 1000)}s (${attempt}/4).`);
            await sleep(waitMs);
            continue;
        }
        let parsed = null;
        try { parsed = JSON.parse(resp.body); } catch { /* handled below */ }
        if (resp.statusCode !== 200) {
            const detail = parsed?.detail ?? parsed?.message ?? String(resp.body).slice(0, 300);
            log.warning(`USAspending API ${resp.statusCode}: ${detail}`);
            return null;
        }
        if (!parsed) {
            log.warning(`USAspending returned a non-JSON body: ${String(resp.body).slice(0, 200)}`);
            return null;
        }
        return parsed;
    }
    log.warning('USAspending kept rate-limiting/erroring after 4 attempts; stopping this category early.');
    return null;
}

// USAspending fails CLOSED on a filter VALUE that matches nothing but fails OPEN on a dropped or
// misspelled filter NAME -- a typo'd key inside `filters` is silently ignored by the API and the
// full unfiltered award index comes back at the same HTTP 200. Same trap class as SAM.gov/OpenFEC
// (cycle 748/750, see /blog/government-apis-fail-open-on-a-dropped-filter-name), measured live
// here across every optional filter this Actor sends -- keywords, recipient_search_text, agencies,
// place_of_performance_locations, recipient_locations, recipient_type_names, award_amounts,
// naics_codes, psc_codes, and award_ids all show the identical shape: a canary value that cannot
// match any real award returns 0 results under the correct name, 1+ (the unfiltered index) under a
// one-character-off name. Unlike SAM.gov/FEC, every one of those filters is safely canary-probeable
// -- none rejects an out-of-range value with a 400/422 -- so the probe is uniform across those
// fields instead of needing a second per-field shape. `def_codes` (added 2026-09-28) is the one
// exception: USAspending itself fails CLOSED with a 400 naming the valid code list (verified live)
// AND the Apify UI restricts the field to a hard enum, so a dropped/misspelled def_codes can never
// reach the API silently in the first place -- no probe needed, see guardedFilters() below.
const FILTER_CANARY = '__fetchsmith_canary_no_such_value__';

function guardedFilters() {
    // Only the keys buildFilters() will actually set this run are worth probing -- an unused key
    // can't leak anything. Mirrors buildFilters()'s own branching.
    if (awardIds.length) return [['award_ids', [FILTER_CANARY]]]; // exclusive, same as buildFilters()
    const probes = [];
    if (keywords.length) probes.push(['keywords', [FILTER_CANARY]]);
    if (recipients.length) probes.push(['recipient_search_text', [FILTER_CANARY]]);
    if (agencies.length || fundingAgencies.length) {
        probes.push(['agencies', [{ type: 'awarding', tier: 'toptier', name: FILTER_CANARY }]]);
    }
    if (states.length) probes.push(['place_of_performance_locations', [{ country: 'USA', state: 'ZZ' }]]);
    if (recipientStates.length) probes.push(['recipient_locations', [{ country: 'USA', state: 'ZZ' }]]);
    if (recipientTypes.length) probes.push(['recipient_type_names', [FILTER_CANARY]]);
    if (minAwardAmount != null || maxAwardAmount != null) {
        probes.push(['award_amounts', [{ lower_bound: 999999999999, upper_bound: 999999999999 }]]);
    }
    if (naicsCodes.length) probes.push(['naics_codes', { require: ['999999'] }]);
    if (pscCodes.length) probes.push(['psc_codes', ['ZZZZ']]);
    return probes;
}

async function assertFiltersApplied() {
    const probes = guardedFilters();
    if (!probes.length) return;
    const { codes } = CATEGORIES[categories[0]];
    const timePeriod = awardIds.length
        ? [{ start_date: EARLIEST, end_date: isoDay(today) }]
        : [{ start_date: effectiveStart, end_date: endDate }];
    // Sub-Award mode has a completely separate field mapping: asking for 'Award ID' (or letting the
    // API fall back to it as the default sort) is a hard 400 "not found in Sub-Award mappings", which
    // made every probe below fail with a mere "could not verify" warning -- i.e. the fail-open guard
    // this whole function exists to provide was silently INERT for every awardLevel="subaward" run,
    // the one failure mode that would deliver and CHARGE the entire unfiltered index. Found and fixed
    // at cycle 1568; sort is passed explicitly so the API never falls back to its own default.
    const probeField = isSubaward ? 'Sub-Award ID' : 'Award ID';
    for (const [name, canaryValue] of probes) {
        const filters = { award_type_codes: codes, time_period: timePeriod, [name]: canaryValue };
        const body = await postPage({
            filters, fields: [probeField], sort: probeField, order: 'desc', limit: 1, page: 1, subawards: isSubaward,
        });
        if (!body) {
            // An upstream blip is not evidence of a dropped filter -- do not fail the run on it.
            log.warning(`Could not verify that USAspending still honours the "${name}" filter (probe request failed); continuing.`);
            continue;
        }
        const results = body.results ?? [];
        if (results.length > 0) {
            await failInput(
                `USAspending no longer recognises the "${name}" search filter: a probe request with `
                + `"${name}" set to a value that cannot match any real award still returned `
                + `${results.length} row(s), which means the parameter is now being silently dropped `
                + 'and this search would return the entire unfiltered award index instead of your '
                + 'filtered subset. Stopping before any unfiltered rows are delivered or charged. '
                + 'This is an upstream USAspending API change -- please report it so the Actor can be updated.',
            );
        }
    }
}

function uniq(arr) {
    return Array.from(new Set((arr ?? []).filter((v) => v != null && v !== '')));
}

function normalize(r, category, kind) {
    const gid = r.generated_internal_id ?? null;
    const listings = r['Assistance Listings'] ?? [];
    return {
        awardId: r['Award ID'] ?? null,
        awardUrl: gid ? `https://www.usaspending.gov/award/${encodeURIComponent(gid)}` : null,
        generatedInternalId: gid,
        awardLevel: 'prime',
        awardCategory: category,
        awardType: r['Contract Award Type'] ?? r['Award Type'] ?? null,

        recipientName: r['Recipient Name'] ?? null,
        recipientUei: r['Recipient UEI'] ?? null,
        recipientId: r.recipient_id ?? null,
        recipientAddress: r.recipient_location_address_line1 ?? null,
        recipientCity: r.recipient_location_city_name ?? null,
        recipientState: r.recipient_location_state_code ?? null,
        recipientCountry: r.recipient_location_country_name ?? null,

        awardingAgency: r['Awarding Agency'] ?? null,
        awardingSubAgency: r['Awarding Sub Agency'] ?? null,
        fundingAgency: r['Funding Agency'] ?? null,
        fundingSubAgency: r['Funding Sub Agency'] ?? null,

        description: r.Description ?? null,

        // Loans report money as face value + subsidy cost instead of obligated/outlayed amounts.
        awardAmount: typeof r['Award Amount'] === 'number' ? r['Award Amount'] : null,
        totalOutlays: typeof r['Total Outlays'] === 'number' ? r['Total Outlays'] : null,
        loanValue: typeof r['Loan Value'] === 'number' ? r['Loan Value'] : null,
        subsidyCost: typeof r['Subsidy Cost'] === 'number' ? r['Subsidy Cost'] : null,

        startDate: r['Start Date'] ?? r['Issued Date'] ?? null,
        endDate: r['End Date'] ?? null,
        baseObligationDate: r['Base Obligation Date'] ?? null,
        lastModifiedDate: r['Last Modified Date'] ?? null,

        placeOfPerformanceCity: r.pop_city_name ?? null,
        placeOfPerformanceState: r['Place of Performance State Code'] ?? null,
        placeOfPerformanceZip: r['Place of Performance Zip5'] ?? null,
        placeOfPerformanceCountry: r['Place of Performance Country Code'] ?? null,

        naicsCode: r.NAICS?.code ?? null,
        naicsDescription: r.NAICS?.description ?? null,
        pscCode: r.PSC?.code ?? null,
        pscDescription: r.PSC?.description ?? null,
        cfdaNumbers: uniq(listings.map((l) => l.cfda_number)),
        cfdaProgramTitles: uniq(listings.map((l) => l.cfda_program_title)),
        disasterEmergencyFundCodes: uniq(r.def_codes),

        kind,
    };
}

function normalizeSub(r, category) {
    const primeGid = r.prime_award_generated_internal_id ?? null;
    return {
        awardLevel: 'subaward',
        subAwardId: r['Sub-Award ID'] ?? null,
        subAwardType: r['Sub-Award Type'] ?? null,
        subAwardDate: r['Sub-Award Date'] ?? null,
        subAwardAmount: typeof r['Sub-Award Amount'] === 'number' ? r['Sub-Award Amount'] : null,
        subAwardDescription: r['Sub-Award Description'] ?? null,

        subRecipientName: r['Sub-Awardee Name'] ?? null,
        subRecipientUei: r['Sub-Recipient UEI'] ?? null,

        primeAwardId: r['Prime Award ID'] ?? null,
        primeRecipientName: r['Prime Recipient Name'] ?? null,
        primeRecipientUei: r['Prime Award Recipient UEI'] ?? null,
        primeRecipientId: r.prime_award_recipient_id ?? null,
        primeAwardGeneratedInternalId: primeGid,
        // Same URL shape as a prime row's awardUrl, so a sub-award row can be joined straight
        // back to the prime award page (or to a prime-level run of this Actor).
        primeAwardUrl: primeGid ? `https://www.usaspending.gov/award/${encodeURIComponent(primeGid)}` : null,

        awardingAgency: r['Awarding Agency'] ?? null,
        awardingSubAgency: r['Awarding Sub Agency'] ?? null,

        awardCategory: category,
        kind: 'subaward',
    };
}

let pushed = 0;
let beforePush = 0;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// Set on either the refused-charge branch (budget already exhausted, this push never happened)
// or the just-became-exhausted branch (this push happened, no more will) -- RUN_SUMMARY below
// needs to tell "stopped on the buyer's own charge/budget limit" apart from "stopped on
// maxResults", which `keepGoing` alone cannot (google-news-scraper fleet shape, c4302/c4303).
let chargeLimitHit = false;
// A charge settles the instant Actor.charge() returns, with no in-run way to reverse it -- so an
// unguarded Actor.pushData() throw right after it would kill the top-level category walk below
// before RUN_SUMMARY, the status message, the webhook or Actor.exit() ever ran, losing an
// already-charged row completely unseen (the c4348 shape, already fixed fleet-wide). Caught here
// and recorded so the run stops cleanly and the loss is visible to the buyer (see the run-level
// override in RUN_SUMMARY/the zero-row status messages below).
let pushCrashError = null;
async function pushResult(item) {
    if (isPPE) {
        const r = await Actor.charge({ eventName: 'result', count: 1 });
        if (r.chargedCount === 0) { chargeLimitHit = true; return false; }
        try {
            await Actor.pushData(item); pushed += 1;
        } catch (err) {
            pushCrashError = 'This run was charged for 1 result that then failed to save '
                + `(${err.message}). Apify settles a charge the instant it is made with no in-run way `
                + 'to reverse it, so this charge cannot be undone here -- if it needs reviewing, '
                + "contact Apify support from this Actor's page in Apify Console. Stopping the run now "
                + 'rather than risk this happening again unseen.';
            return false;
        }
        if (r.eventChargeLimitReached) { chargeLimitHit = true; return false; }
        return pushed < maxResults;
    }
    await Actor.pushData(item); pushed += 1;
    return pushed < maxResults;
}

if (awardIds.length) {
    log.info(
        `USAspending: exact award-ID lookup awardIds=[${awardIds.join(', ')}] (all other filters ignored) maxResults=${maxResults}`
        + (isSubaward ? ' — in subaward mode these are PRIME award IDs; every sub-award under them is returned' : ''),
    );
} else {
    log.info(
        `USAspending: level=${isSubaward ? 'subaward' : 'prime'} categories=[${categories.join(',')}] ${effectiveStart}..${endDate} `
        + `sort=${sortBy} ${order} maxResults=${maxResults}`
        + (keywords.length ? ` keywords=[${keywords.join(', ')}]` : '')
        + (recipients.length ? ` recipients=[${recipients.join(', ')}]` : '')
        + (agencies.length ? ` agencies=[${agencies.join(', ')}]` : '')
        + (fundingAgencies.length ? ` fundingAgencies=[${fundingAgencies.join(', ')}]` : '')
        + (naicsCodes.length ? ` naicsCodes=[${naicsCodes.join(', ')}]` : '')
        // Log the codes as actually sent (uppercased): an unrecognised PSC returns zero rows
        // instead of erroring, so this line is what makes an empty run diagnosable.
        + (pscCodes.length ? ` pscCodes=[${pscCodes.join(', ')}]` : '')
        + (defCodes.length ? ` defCodes=[${defCodes.join(', ')}]` : ''),
    );
}

// Probe every filter this run actually uses BEFORE any billable page is fetched (see
// `assertFiltersApplied` above -- a dropped name fails OPEN and would otherwise silently
// return/charge the whole unfiltered award index).
await assertFiltersApplied();

const seen = new Set();
let scanned = 0;
let keepGoing = true;
// A page request that fails outright (postPage() exhausts its own retries and returns null) is
// indistinguishable, at this point, from "no more results" -- the while loop below just breaks
// either way. During seeding that ambiguity matters: a baseline saved after a genuine API failure
// would be missing everything past the failure point, and the next incremental run would deliver
// and charge for all of it as "new" (see the eu-ted/fda-recall/etc. sweep in LEARNINGS.md).
let seedError = false;
// Categories where a page request exhausted postPage()'s own retries (persistent API error or
// rate-limiting), as opposed to this run simply running out of time -- that case already has its
// own `timeBudgetExceeded` flag, and double-counting it here would blame the wrong cause.
const erroredCategories = [];
// Categories whose scan ended because the per-category PAGE cap ran out while USAspending's own
// `page_metadata.hasNext` was still true -- i.e. more matching awards provably exist and were never
// looked at. Live-proved buyer-facing (cycle 3592): the loop below already breaks cleanly on
// `!hasNext`, so `page > pageCap` is an UNAMBIGUOUS truncation signal, yet neither end-of-run
// branch mentioned it. With `maxPagesPerCategory:1` a contracts+expiringWithinDays:15 run scanned
// exactly 1 page, pushed 0, and reported "No awards matched your filters" -- flatly false: the
// identical filters at `maxPagesPerCategory:8` delivered 9 awards from later pages. The same cap
// also silently truncates a SUCCESSFUL run (9 pushed of a requested 150, statusMessage absent
// entirely, because `pushed >= maxResults` was the only depth-related cause tracked).
const pageCapTruncated = [];
// Categories whose turn never came because an earlier category already exhausted maxResults /
// the charge limit / the time budget -- RUN_SUMMARY accounting only, same shape as
// google-news-scraper's feedsSkipped (c3928 fleet precedent for "the clock/cap ran out before
// every requested unit was even attempted", distinct from erroredCategories/pageCapTruncated,
// which were attempted and then truncated).
const attemptedCategories = new Set();

for (const category of categories) {
    if (!keepGoing || pushed >= maxResults || timeBudgetExceeded) break;
    attemptedCategories.add(category);
    const { codes, kind } = CATEGORIES[category];
    const fields = isSubaward ? SUB_FIELDS : [...BASE_FIELDS, ...KIND_FIELDS[kind]];
    const sort = isSubaward ? SUB_SORTS[sortBy] : SORTS[sortBy][kind];
    const filters = buildFilters(codes);
    // While seeding a watch baseline, scan deeper than the buyer's own maxPagesPerCategory so
    // the baseline reflects the whole current match set, not just its first N pages. Incremental
    // runs keep the buyer's own cap unchanged: it's an honest scan-depth cost control here (see
    // its schema description), not a delivery limit doing double duty as one (unlike the
    // ats-jobs/hacker-news traps), so it's the buyer's own choice for a normal run either way.
    const pageCap = seeding ? Math.max(maxPagesPerCategory, SEED_PAGE_CAP) : maxPagesPerCategory;

    let page = 1;
    let categoryRows = 0;
    while (keepGoing && pushed < maxResults && page <= pageCap) {
        const body = await postPage({ filters, fields, page, limit: PAGE_SIZE, sort, order, subawards: isSubaward });
        if (!body) {
            if (seeding) seedError = true;
            else if (!timeBudgetExceeded) erroredCategories.push(category);
            break;
        }
        const results = body.results ?? [];
        if (!results.length) break;
        scanned += results.length;

        for (const row of results) {
            // `internal_id`/`Sub-Award ID` alone is NOT a safe dedup key: USAspending's FSRS
            // numbering reuses the same id across genuinely different filings (a later
            // modification re-filed under the original sub-award number, or -- live-verified on
            // two unrelated primes -- even a different sub-awardee name under the same id/date/
            // amount). Keying on the full tuple collapses true duplicates (identical id+date+
            // amount, rounded to the dollar to absorb FSRS's own sub-cent resubmission noise)
            // while keeping amendments (same id, different date/amount) and the rare mismatched-
            // name rows (same id/date/amount, different name) as separate rows instead of
            // silently dropping one.
            const key = isSubaward
                ? `sub:${row.internal_id ?? row['Sub-Award ID']}:${row['Sub-Award Date'] ?? ''}:`
                    + `${Math.round(row['Sub-Award Amount'] ?? 0)}:${row['Sub-Awardee Name'] ?? ''}`
                : row.generated_internal_id ?? `${category}:${row.internal_id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            categoryRows += 1;
            const item = isSubaward ? normalizeSub(row, category) : normalize(row, category, kind);
            if (effectiveIncludeOpportunityScore) item.opportunityScore = opportunityScore(item);
            if (!passesExpiringFilter(item)) continue;

            if (watchMode && seeding) {
                watchSeen.set(key, snapshotOf(item));
                keepGoing = watchSeen.size < SEED_CAP;
                if (!keepGoing) break;
                continue;
            }
            if (watchMode && watchSeen.has(key)) {
                // Already delivered under this watch label. Normally dropped before any charge,
                // so an award is never paid for twice -- UNLESS effectiveWatchChanges is on and
                // its snapshot drifted since we last saw it, in which case it is re-delivered
                // (charged like a new row) tagged with exactly what changed.
                const nextSnap = snapshotOf(item);
                const change = effectiveWatchChanges ? changesBetween(watchSeen.get(key), nextSnap) : null;
                if (!change) {
                    // Snapshot kept current either way, so enabling the flag later detects only
                    // drift from that point, not a backlog since the baseline.
                    watchSeen.set(key, nextSnap);
                    watchSkipped += 1;
                    continue;
                }
                keepGoing = await pushResult({ ...item, _watchChangeType: change.types, _watchPrevious: change.previous });
                if (pushed > beforePush) { watchSeen.set(key, nextSnap); changedCount += 1; }
                beforePush = pushed;
                if (!keepGoing) break;
                continue;
            }

            keepGoing = await pushResult(item);
            // Recorded as delivered only after the charge actually succeeded -- anything dropped
            // by maxResults or a charge limit stays "new" for the next run.
            if (watchMode && pushed > beforePush) watchSeen.set(key, snapshotOf(item));
            beforePush = pushed;
            if (!keepGoing) break;
        }
        log.info(`${category} page ${page}: ${results.length} ${isSubaward ? 'sub-awards' : 'awards'} (pushed ${pushed}/${maxResults})`);
        if (!body.page_metadata?.hasNext) break;
        page += 1;
        if (page > pageCap) {
            // hasNext was true one line above, so this is the cap biting, not an exhausted match set.
            pageCapTruncated.push(category);
            log.warning(
                `${category}: stopped after ${pageCap} page(s) because of your "maxPagesPerCategory" `
                + `cap (${maxPagesPerCategory}) -- USAspending reports MORE matching ${isSubaward ? 'sub-awards' : 'awards'} `
                + 'beyond this point that were never scanned. '
                + (maxPagesAtCeiling
                    ? '"maxPagesPerCategory" is already at this Actor\'s maximum of 200, so there is no higher value to raise it to; narrow the filters instead '
                    : 'Raise "maxPagesPerCategory" (max 200, 100 per page) or narrow the filters ')
                + 'so the matches you want fall inside the first pages '
                + `(your current sort is "${sortBy}" ${order}).`,
            );
        }
    }
    log.info(`${category}: pushed ${categoryRows} ${isSubaward ? 'sub-awards' : 'awards'}.`);
}

// Empty unless a change-blind filter is actually in play. Without this, a run that CAN NEVER report
// one of its watched fields changing is byte-for-byte indistinguishable from a healthy quiet run --
// and this is a monitor, so the buyer schedules it and stops reading the log (the 1556 monitor rule).
function blindNote() {
    if (!watchChangeBlindFilters.length) return '';
    return ` NOTE: this run cannot report any ${watchChangeBlindFilters.join('/')} change at all`
        + ' (see the change-blind-filter warning(s) in the log), so "nothing changed" is not evidence here.';
}

// Empty unless WATCH_KEEP actually dropped something, so it can never add noise to a healthy run.
function truncationNote() {
    if (baselineTruncated <= 0) return '';
    return ` WARNING: the baseline hit its ${WATCH_KEEP}-entry cap and ${baselineTruncated} oldest id(s) were`
        + ' dropped -- those will be delivered and charged again as "new". Narrow the query or split it across labels.';
}

// `timeBudgetExceeded` can be set during `assertFiltersApplied()`'s pre-walk probes (which also
// call `postPage`) before the main category walk ever runs and gets a chance to set `seedError`
// itself -- a seed cut short there must not look like a genuine zero-match baseline either.
const seedFailure = seeding && (seedError || timeBudgetExceeded);
if (watchMode && seedFailure) {
    const cause = timeBudgetExceeded
        ? 'ran out of run-timeout budget'
        : 'hit a USAspending API failure';
    const retryAdvice = timeBudgetExceeded
        ? 'Raise the run timeout or narrow the filters so the whole seed fits in one run.'
        : 'Re-run this exact seed (same label and filters) to try again.';
    log.warning(
        `Seed walk for watch label "${watchLabel}" ${cause} and stopped early -- baseline `
        + `NOT saved. ${retryAdvice} Saving a truncated baseline `
        + 'here would risk charging you for pre-existing awards/sub-awards as "new" on the next incremental run.',
    );
    await Actor.setStatusMessage(clampStatusMessage(
        `Baseline run for watch label "${watchLabel}" failed midway (${timeBudgetExceeded ? 'run-timeout budget' : 'USAspending API error'}) -- nothing saved, 0 charged. ${retryAdvice}`,
    ));
} else if (watchMode) {
    await saveWatchRecord(seeding ? 'seeded' : 'incremental');
    if (seeding) {
        log.info(
            `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} award(s)/sub-award(s) recorded as `
            + 'already-seen, 0 results returned, 0 charged. The next run on this label and these filters returns '
            + 'only what is new.'
            + (watchSeen.size >= SEED_CAP
                ? ` NOTE: the baseline hit the ${SEED_CAP}-record cap. Narrow the filters so the whole current match `
                    + 'set fits, or the first incremental run may report older, merely-unscanned awards as new.'
                : ''),
        );
        await Actor.setStatusMessage(clampStatusMessage(
            `Baseline run for watch label "${watchLabel}": ${watchSeen.size} existing award(s)/sub-award(s) recorded, 0 charged. Run again later to get only what's new.`
            + truncationNote()
            + blindNote(),
        ));
    } else {
        log.info(
            `Watch label "${watchLabel}": ${pushed - changedCount} new award(s)/sub-award(s)`
            + (effectiveWatchChanges ? ` and ${changedCount} changed prime award(s) (last-modified/amount/outlays/end date)` : '')
            + ` since the last run (${watchSkipped} already-delivered, unchanged hit(s) skipped, not charged); baseline now holds ${watchSeen.size}.`,
        );
        // `pushCrashError === null` guard: with a charged row lost, `pushed === 0` is not an
        // empty result set -- without this, the branch below would claim nothing new had been
        // delivered, a false statement about the registry made to a buyer who was just billed
        // for a row that never saved.
        if (pushCrashError !== null) {
            log.warning(pushCrashError);
            await Actor.setStatusMessage(clampStatusMessage(pushCrashError));
        } else if (pushed === 0) {
            await Actor.setStatusMessage(clampStatusMessage(
                `Nothing new for watch label "${watchLabel}" since its last run -- every matching award/sub-award had already been delivered. That is the expected result most of the time; you were charged for nothing.`
                + truncationNote()
                + blindNote(),
            ));
        } else if (baselineTruncated > 0) {
            // A run that delivered rows would otherwise leave the default status message in place
            // and the truncation would only be visible in the log.
            await Actor.setStatusMessage(clampStatusMessage(
                `Watch label "${watchLabel}": ${pushed} row(s) delivered.` + truncationNote(),
            ));
        }
    }
}

// `pushCrashError === null` guard: with a charged row lost to a push crash, `pushed === 0` is
// not evidence the registry has no match -- without this the diagnostic below would blame the
// buyer's own filters for a result that is actually a lost, already-charged row.
if (pushCrashError === null && pushed === 0 && !watchMode) {
    log.warning(
        `No awards matched. Scanned ${scanned} rows. `
        // Put this FIRST and unnumbered when it applies: it is not a "most common cause" guess but a
        // measured fact about THIS run, and it makes every filter-shaped cause below a red herring.
        + (pageCapTruncated.length
            ? `READ THIS FIRST: the scan was cut short by your own "maxPagesPerCategory" cap (${maxPagesPerCategory}) `
                + `in: ${pageCapTruncated.join(', ')} — USAspending reports more matching rows past that depth which `
                + 'were never looked at, so "no match" here does NOT mean your filters match nothing. '
                + (maxPagesAtCeiling
                    ? '"maxPagesPerCategory" is already at this Actor\'s maximum of 200, so there is no higher value to raise it to; narrow the filters instead and re-run. '
                    : 'Raise "maxPagesPerCategory" (max 200) and re-run before changing any filter. ')
            : '')
        + 'Most common causes, in order: '
        + '(1) the filters are ANDed — a keyword plus a state plus a minimum amount over a short date window '
        + 'often has zero real matches; drop one filter and retry. '
        + '(2) "agencies"/"fundingAgencies" must be the exact top-tier agency name as USAspending spells it '
        + '(e.g. "Department of Energy", not "DOE" or "Energy"). '
        + '(3) the date window is USAspending\'s award-level time_period filter, a coarse recency '
        + 'bound rather than a strict window — widen "startDate"/"endDate", and move the END date, '
        + 'which is what actually changes the result set '
        + '(dates before 2007-10-01 are not supported by the API and are clamped). '
        + '(4) state codes must be 2-letter USPS codes (CA, TX). Rows that match nothing are never charged.'
        + (isSubaward
            ? ' (5) awardLevel="subaward" only covers prime awards whose recipient filed FSRS sub-award reports — '
                + 'small awards and most loans/direct payments have none; try awardLevel="prime" to confirm the prime award exists.'
            : '')
        + (expiringWithinDays != null
            ? ` (${isSubaward ? 6 : 5}) "expiringWithinDays"=${expiringWithinDays}${expiringAfterDays != null ? ` with "expiringAfterDays"=${expiringAfterDays}` : ''} `
                + 'is a narrow window and only counts categories that report a period-of-performance end date — contracts, grants, direct payments and other financial assistance, but NOT IDVs or loans, which report none and are always dropped. Try widening it or dropping it to confirm awards exist at all first.'
            : ''),
    );
}

// The two branches above only ever call `log.warning`/`log.info` -- a non-watch run (the
// Actor's default and most common mode) never called `Actor.setStatusMessage()` at all, on any
// outcome: a zero-match run, a category that errored out of its retries, or a run cut short by
// the timeout all looked identical to a clean success on the console.
if (!watchMode) {
    if (pushCrashError !== null) {
        await Actor.setStatusMessage(clampStatusMessage(pushCrashError));
    } else if (pushed === 0) {
        // The page-cap clause replaces the "no awards matched your filters" claim outright rather
        // than appending to it: with the cap binding, that claim is not merely incomplete, it is
        // false, and it points the buyer at their filters instead of the one knob that would work.
        await Actor.setStatusMessage(clampStatusMessage(
            (pageCapTruncated.length
                ? `0 rows, but your filters were NOT proven empty: the scan stopped at your "maxPagesPerCategory" cap (${maxPagesPerCategory}) in ${pageCapTruncated.join(', ')} and more matching awards exist past that depth. `
                    + (maxPagesAtCeiling
                        ? '"maxPagesPerCategory" is already at this Actor\'s maximum of 200, so there is no higher value to raise it to; narrow the filters instead.'
                        : 'Raise it (max 200) before changing any filter.')
                : 'No awards matched your filters.')
            + (erroredCategories.length
                ? ` Also, the USAspending API kept failing for: ${erroredCategories.join(', ')} -- those categories were skipped, not just empty.`
                : '')
            + (timeBudgetExceeded ? ' Also, this run ran out of run-timeout budget before finishing.' : ''),
            ' See the log for details.',
        ));
    } else {
        const causes = [];
        if (erroredCategories.length) causes.push(`the USAspending API kept failing for: ${erroredCategories.join(', ')} -- those categories' results may be incomplete`);
        if (timeBudgetExceeded) causes.push('ran out of run-timeout budget before finishing every category/page -- narrow the filters or raise the timeout to see the rest');
        if (pushed >= maxResults) causes.push(`hit your "maxResults" cap (${maxResults}) -- more matches may exist; ${maxResultsAtCeiling ? '"maxResults" is already at this Actor\'s maximum of 10000, so there is no higher value to raise it to; narrow the filters instead' : 'raise it or narrow the filters to confirm'}`);
        // Was the one depth cap with no disclosure at all: a run that stopped on pages rather than on
        // maxResults delivered fewer rows than asked for and set NO status message whatsoever.
        if (pageCapTruncated.length) causes.push(`hit your "maxPagesPerCategory" cap (${maxPagesPerCategory}) in ${pageCapTruncated.join(', ')} -- more matching awards exist past that scan depth; ${maxPagesAtCeiling ? '"maxPagesPerCategory" is already at this Actor\'s maximum of 200, so there is no higher value to raise it to; re-sort instead so the ones you want come first' : 'raise it (max 200) or re-sort so the ones you want come first'}`);
        if (causes.length) {
            await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} row(s). NOTE -- this result may be incomplete: ${causes.join('. Also, ')}.`));
        }
    }
}

log.info(`Done. Scanned ${scanned} ${isSubaward ? 'sub-awards' : 'awards'}, pushed ${pushed}.`);

// RUN_SUMMARY: this run's completeness and its causes, in a form a buyer's pipeline can branch on
// without parsing the prose status message. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// Ported cycle 4303 (NEW c4288a, port 3 of 4) from the pattern in google-news-scraper /
// google-play-reviews-scraper, mapped onto this Actor's own already-computed causes rather than
// copied verbatim.
//
// What counts as incomplete: only causes that cost the buyer rows they asked for and could not
// have predicted from their own input.
//   NOT incomplete, on purpose:
//   - pushed === 0 with no cause below   USAspending genuinely has no match for these filters;
//                                         "zero rows" is a real answer, not a scrape failure.
//   - watchSkipped / baselineTruncated   watch-mode bookkeeping already surfaced on its own
//                                         (truncationNote()/blindNote()); not a cause of THIS
//                                         run returning fewer rows than it could.
//   - erroredCategories / pageCapTruncated themselves are the causes (named below); the ALWAYS
//     arrays exist so a pipeline can see exactly which categories, not just that some did.
const maxResultsReached = pushed >= maxResults;
const seedCapReached = watchMode && seeding && watchSeen.size >= SEED_CAP;
const sourceErrored = erroredCategories.length > 0;
const depthCapped = pageCapTruncated.length > 0;
const pushCrashed = pushCrashError !== null;
const complete = !pushCrashed && !maxResultsReached && !chargeLimitHit && !timeBudgetExceeded
    && !seedCapReached && !sourceErrored && !depthCapped;
// Enum values are the fleet's own names where one already exists for the same cause (measured
// fresh this cycle: 'max-results'/'time-budget'/'charge-limit'/'seed-cap'/'source-error' are all
// reused verbatim from google-play-reviews-scraper's port). 'depth-cap' is reused from that same
// port rather than trademark-search-scraper's 'page-depth-limit': `maxPagesPerCategory` is a
// BUYER-set per-category fetch-depth knob (same shape as that Actor's `maxReviewsPerApp`), not an
// upstream-imposed wall like TMview's page-depth ceiling -- the semantics, not just the name,
// decide which fleet enum to reuse. 'upstream-error' (the pushCrashError charge-then-save-crash
// shape, same port) is checked FIRST -- a charged-but-unsaved row is the most severe of these
// causes, and it is the only one that costs the buyer money with nothing to show for it.
const incompleteReason = complete
    ? null
    : pushCrashed ? 'upstream-error'
        : maxResultsReached ? 'max-results'
            : timeBudgetExceeded ? 'time-budget'
                : chargeLimitHit ? 'charge-limit'
                    : seedCapReached ? 'seed-cap'
                        : sourceErrored ? 'source-error'
                            : 'depth-cap';
// Several causes can be true at once (e.g. one category errors while another hits its page cap
// in the same run) -- spell out every cause that actually fired rather than making a pipeline
// re-derive them from the booleans below.
const incompleteDetails = [];
if (pushCrashed) incompleteDetails.push(pushCrashError);
if (maxResultsReached) incompleteDetails.push(`reached the maxResults cap of ${maxResults}${maxResultsAtCeiling ? ` (this Actor's ceiling -- split the request across runs)` : ''}`);
if (timeBudgetExceeded) incompleteDetails.push('ran out of run-timeout budget before finishing every category/page');
if (chargeLimitHit) incompleteDetails.push("reached the run's pay-per-event charge limit");
if (seedCapReached) incompleteDetails.push(`the watch baseline hit the ${SEED_CAP}-record seed cap`);
if (sourceErrored) incompleteDetails.push(`the USAspending API kept failing for: ${erroredCategories.join(', ')}`);
if (depthCapped) incompleteDetails.push(`hit the maxPagesPerCategory cap (${maxPagesPerCategory}) in: ${pageCapTruncated.join(', ')}${maxPagesAtCeiling ? ' (already at this Actor\'s maximum of 200)' : ''}`);
const categoriesSkipped = categories.length - attemptedCategories.size;
if (categoriesSkipped > 0) incompleteDetails.push(`${categoriesSkipped} of ${categories.length} categor${categories.length > 1 ? 'y(ies)' : 'y'} never attempted before the run stopped`);
await Actor.setValue('RUN_SUMMARY', {
    delivered: pushed,
    scanned,
    awardLevel: isSubaward ? 'subaward' : 'prime',
    maxResults,
    maxResultsAtCeiling,
    maxPagesPerCategory,
    maxPagesAtCeiling,
    complete,
    incompleteReason,
    incompleteDetail: incompleteDetails.length ? incompleteDetails.join('; ') : null,
    // The stop flags behind `incompleteReason`, kept as individual booleans so a pipeline can
    // tell a cap stop from a clock stop without string-matching the enum.
    maxResultsReached,
    chargeLimitHit,
    timeBudgetExceeded,
    seedCapReached,
    // Category accounting.
    categoriesRequested: categories.length,
    categoriesAttempted: attemptedCategories.size,
    categoriesSkipped,
    // ALWAYS arrays ([] when nothing to report), so a pipeline needs no presence check.
    erroredCategories,
    pageCapTruncated,
    // Watch-mode accounting, null when this run is not in watch mode (same convention as the
    // existing webhookUrl payload below).
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? seeding : null,
    watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
    watchChangedCount: watchMode && !seeding ? changedCount : null,
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    watchChangeBlindFilters: watchMode ? watchChangeBlindFilters : null,
});

// Built here, above the webhook block, rather than at the Actor.fail() call below it (c3928 shape,
// ported from federal-register-scraper c3932): failing has to stay the LAST statement (h287 --
// failing earlier would skip the webhook and any later bookkeeping), but a webhook consumer still
// needs to learn about a dead baseline from THIS POST, not a later one that never comes. Building
// it here also routes it through clampStatusMessage, which is what puts the verbatim text into
// `lastStatusMessage` for the payload below.
let willFailMessage = null;
if (seedFailure) {
    willFailMessage = timeBudgetExceeded
        ? clampStatusMessage(
            `Seed walk for watch label "${echoCap(watchLabel)}" ran out of run-timeout budget and stopped early; `
                + 'baseline was not saved.',
            ' Raise the run timeout or narrow the filters so the whole seed fits in one run.',
        )
        : clampStatusMessage(
            `Seed walk for watch label "${echoCap(watchLabel)}" hit a USAspending API failure and stopped early; `
                + 'baseline was not saved.',
            ' Re-run this exact seed (same label and filters) to try again.',
        );
}

// Fires after every row is already pushed and charged, so a slow or failing webhook can never
// affect the result set or the bill -- best-effort only, one attempt, short timeout, failures are
// a warning not a thrown error.
if (webhookUrl) {
    const env = Actor.getEnv();
    const payload = {
        actorRunId: env.actorRunId ?? null,
        defaultDatasetId: env.defaultDatasetId ?? null,
        finishedAt: new Date().toISOString(),
        pushed,
        scanned,
        watchLabel: watchMode ? watchLabel : null,
        watchSeeding: watchMode ? seeding : null,
        watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
        watchChangedCount: watchMode && !seeding ? changedCount : null,
        // >0 means the baseline lost ids to the WATCH_KEEP cap and a future run will re-deliver
        // and re-charge them; the cumulative figure is the drift over the whole life of the label.
        baselineTruncated: watchMode ? baselineTruncated : null,
        baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
        // Watched fields this run's own filters make structurally undetectable -- a pipeline that
        // treats "0 changed" as "nothing moved" must read this first. [] means the run was honest.
        watchChangeBlindFilters: watchMode ? watchChangeBlindFilters : null,
        // Categories cut short by maxPagesPerCategory while USAspending still had pages. Non-empty
        // means `pushed` is a floor, not the match count -- the same honesty contract as the two
        // flags above, for the one depth cap that previously reported nothing anywhere.
        pageCapTruncated,
        // c3928 fleet shape. `failed` is the RUN OUTCOME: true only when this run is about to end
        // FAILED (a dead watch baseline, or a push crash below) -- not the same thing as a plain
        // zero-match or truncated-but-successful run, which still reports `failed: false` here.
        // Mutually exclusive by construction: `willFailMessage` only ever sets during watch-seed
        // failure, which records straight into `watchSeen` and never calls `pushResult()`, so it
        // and `pushCrashError` can never both be set on the same run.
        failed: willFailMessage !== null || pushCrashError !== null,
        errorMessage: pushCrashError ?? (willFailMessage !== null ? (timeBudgetExceeded ? 'run-timeout budget' : 'USAspending API error') : null),
        // Verbatim clamped text of the status the Console carries for this run, including the
        // not-yet-sent failure message built just above.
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

// Deferred to the very last statement on purpose (h287): failing any earlier would skip the
// webhook above. Nothing was charged this run (a seed pushes no rows), so failing is free -- and
// failing loudly, instead of exiting 0 with an unsaved baseline, stops a scheduled run from
// quietly reading "seeded" and moving on to incremental. Message already built above the webhook
// block (see there for why); this only sends it. `pushCrashError` checked first: it is confirmed
// mutually exclusive with `willFailMessage` above, and failing loudly here is the only way a
// scheduled run surfaces a charged-and-lost row instead of exiting 0.
if (pushCrashError !== null) {
    await Actor.fail(clampStatusMessage(pushCrashError));
} else if (willFailMessage !== null) {
    await Actor.fail(willFailMessage);
}

await Actor.exit();
