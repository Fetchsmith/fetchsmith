# FEC Campaign Finance Scraper – Candidates, Donors, Committee Spending & Outside Money

Search US federal candidates (House, Senate, President) by name, state, office, party and election cycle, with each candidate's campaign financial totals — receipts, disbursements, cash on hand, individual contributions — in one row. Or switch `searchMode` to `contributions` to search individual donor contributions directly: donor name, employer, occupation, amount, date and receiving committee. Two more modes follow the money back out again: `disbursements` (Schedule B — every payment a committee made, to whom, when and what for) and `independentExpenditures` (Schedule E — outside spending *for* or *against* a named candidate, the super-PAC ad money). Powered by the FEC's official `api.open.fec.gov` disclosure API. No login, no browser, no API key of your own required. In short, an election finance API covering candidates, donors, disbursements and outside spending in one place.

It works as a campaign finance API and FEC data API in one Actor: candidate financial totals, donor-level contributions and committee disbursements all come back as flat rows. Election spending data and political finance data cover both sides — supporting and opposing — of the outside money, and every result is committee filings data pulled straight from the FEC's own disclosure system, not a scrape of FEC.gov. Get the same fec contributions api numbers the FEC reports itself, instead of downloading FEC bulk data files and parsing them yourself.

## Use cases
- **Political/campaign research** — pull every Senate candidate in a state with their fundraising totals in a single dataset instead of clicking through fec.gov one candidate at a time.
- **Donor research** — search by donor name, employer, occupation, city or ZIP code (`searchMode: "contributions"`) to see every itemized federal contribution someone, some company's employees, or a whole profession has made, with amount, date and receiving committee.
- **Journalism & fact-checking** — compare receipts, burn rate (`disbursements` vs `receipts`) and war chests (`cashOnHandEnd`) across a race, with the FEC page URL attached to each row for citation.
- **Watchdog & transparency dashboards** — schedule a run per cycle and diff the totals to track who is raising money and how fast.
- **Small-dollar vs. large-dollar analysis** — `individualUnitemizedContributions` (small-dollar giving as the FEC itself computes it, no subtraction required) against `individualItemizedContributions` (the >$200-aggregate subset) shows how much of a campaign's money comes from grassroots donors versus large ones.
- **Candidate list building** — enumerate everyone who has ever filed for a given office/state/cycle, including long-shot and prior candidates.
- **Campaign vendor & burn-rate analysis** — `searchMode: "disbursements"` with `recipientName` shows who a campaign actually paid: ad buyers, consultants, payroll, venues, airlines. Filter by `committeeId` for one committee's whole ledger.
- **Outside-money / super-PAC tracking** — `searchMode: "independentExpenditures"` with `candidateId` and `supportOppose` separates money spent *supporting* a candidate from money spent *attacking* them, with the payee, the amount and the dissemination date on every row.
- **Donor alerts** — set `watchLabel` on a saved donor/employer search (contributions mode) to get only the contributions that are new since your last run, instead of re-scraping the same donors every time.
- **PAC vs. candidate-committee classification** — every contribution, disbursement and independent-expenditure row includes `committeeType`/`committeeDesignation`, the FEC's own official classification (e.g. `"Super PAC (Independent Expenditure-Only)"` vs. `"House"`), so you can tell what kind of committee moved the money without a separate lookup.

## Input
| Field | Type | Description |
|---|---|---|
| `searchMode` | string | `"candidates"` (default), `"contributions"` (Schedule A donations), `"disbursements"` (Schedule B committee spending) or `"independentExpenditures"` (Schedule E outside spending for/against a candidate). |
| `candidateName` | string | Candidates mode: full or partial name to search for. Matches any part of the name — see the FAQ. Omit it and set `state`/`office`/`party`/`electionYear` to browse by filter alone; omit everything and it searches the demo value `"Warren"`. |
| `donorName` | string | Contributions mode: donor name to search for, e.g. `"Elon Musk"`. |
| `donorEmployer` | string | Contributions mode: filter by the donor's self-reported employer, e.g. `"Google"`. |
| `donorOccupation` | string | Contributions mode: filter by the donor's self-reported occupation, e.g. `"Physician"`, `"Software Engineer"`. |
| `donorCity` | string | Contributions mode: filter by the donor's self-reported city, e.g. `"Seattle"`. |
| `donorZip` | string | Contributions mode: filter by the donor's self-reported ZIP code, e.g. `"90210"`. Matches both plain 5-digit and ZIP+4 records that start with it. Only the first 5 digits are actually used — see the FAQ if you're passing a full ZIP+4. |
| `recipientName` | string | Disbursements mode: who was paid, e.g. `"META"`, `"ActBlue"`. |
| `payeeName` | string | Independent expenditures mode: the vendor paid to run the ad/mailer. |
| `candidateId` | string | Independent expenditures mode: only spending naming this FEC candidate ID, e.g. `"P80001571"`. |
| `supportOppose` | string | Independent expenditures mode: `S` (spent supporting the candidate), `O` (spent opposing), empty for both. |
| `committeeId` | string | Contributions / disbursements / independent expenditures modes: only rows filed by this committee, e.g. `"C00744946"`. **New in v0.1.94: now works in contributions mode too**, and counts as a narrowing filter there on its own. Ignored with a warning in candidates mode (candidates have no committee ID). |
| `minAmount` | integer | Any transaction mode: only return rows at or above this dollar amount (contribution, disbursement or expenditure amount). Ignored with a warning in candidates mode. |
| `maxAmount` | integer | Any transaction mode: only return rows at or below this dollar amount. Combine with `minAmount` for a range. Ignored with a warning in candidates mode. |
| `contributionDateFrom` / `contributionDateTo` | string | Any transaction mode: `YYYY-MM-DD` window on the transaction date — contribution receipt date, disbursement date or expenditure date depending on the mode. Either or both may be set. A value that is not a real `YYYY-MM-DD` calendar date **stops the run** with an error naming it, rather than being ignored — ignoring a date bound would widen the search to every matching row and charge you for the difference. Ignored with a warning in candidates mode. **Do not set `contributionDateTo` in a watch run** — see "Watch mode" below, it is a permanent dead end once today's date passes it. `contributionDateFrom` is always safe. |
| `state` | string | 2-letter state code, e.g. `"CA"`. Candidates, contributions or disbursements mode (candidate's state, donor's address, or vendor/recipient's address, depending on mode). Ignored with a warning in independent expenditures mode — not tracked there. |
| `office` | string | `H` (House), `S` (Senate), `P` (President). Candidates mode only. Ignored with a warning in any transaction mode. |
| `party` | string | Party code, e.g. `DEM`, `REP`, `IND`, `LIB`. Candidates mode only. Ignored with a warning in any transaction mode. |
| `electionYear` | integer | Even-numbered election cycle, e.g. `2024`. Candidates mode: optional, leave empty for all cycles. Contributions mode: required by the FEC API to keep the query fast — defaults to the current even year if left empty. |
| `includeTotals` | boolean | Candidates mode: fetch financial totals per candidate (default `true`). Costs one extra request per candidate. |
| `maxResults` | integer | Stop after this many rows (default `20`, max `500`). |
| `watchLabel` | string | Any transaction mode (contributions, disbursements, independentExpenditures). Set a name for this saved search to turn on watch mode — see "Watch mode" below. |
| `webhookUrl` | string | Optional. An http(s) URL to POST a small JSON completion summary to when the run finishes — see FAQ. |

### Example: donor research by employer

```json
{
  "searchMode": "contributions",
  "donorEmployer": "Google",
  "electionYear": 2024,
  "minAmount": 1000,
  "maxResults": 25
}
```

### Example: Massachusetts Senate Democrats in the 2024 cycle

```json
{
  "state": "MA",
  "office": "S",
  "party": "DEM",
  "electionYear": 2024,
  "includeTotals": true,
  "maxResults": 50
}
```

Omit `candidateName` (or set it to an empty string) to browse by `state`/`office`/`party`/`electionYear` alone instead of searching by name.

## Output

Row shape depends on `searchMode`: one item per candidate below, per contribution, per disbursement or per independent expenditure in the three transaction modes (each documented in its own section).

One item per candidate:

| Field | Description |
|---|---|
| `candidateId` | FEC candidate ID, e.g. `S2MA00170`. Stable across cycles — use it as your join key. |
| `name` | Name as filed, `LAST, FIRST MIDDLE`, uppercase. |
| `party` | Full party name, e.g. `DEMOCRATIC PARTY`. |
| `office` | `House`, `Senate` or `President`. |
| `state`, `district` | State code and 2-digit district (`00` for President, Senate and at-large House). |
| `incumbentChallenge` | `Incumbent`, `Challenger` or `Open seat` (`null` for some older filings). |
| `candidateStatus` | One-letter FEC code — see the FAQ for the decode table. |
| `electionYears` | Years this person has actually been a candidate for. |
| `cycles` | Every two-year cycle the FEC holds data for. Not the same as `electionYears`. |
| `firstFileDate` | Date of their first FEC filing. |
| `fecUrl` | Link to the candidate's page on fec.gov. |
| `receipts`, `disbursements` | Total raised and total spent for the covered period, in USD. |
| `cashOnHandEnd` | Cash on hand at the close of the covered period. |
| `individualContributions` | All contributions from individuals. |
| `individualItemizedContributions` | The itemized (>$200 aggregate) subset of the above. |
| `individualUnitemizedContributions` | The unitemized (small-dollar, ≤$200 aggregate) subset — the FEC's own computed figure, not derived by subtraction. |
| `refundedIndividualContributions` | Individual contributions refunded back to donors during the period. |
| `coverageStartDate`, `coverageEndDate` | The reporting period these totals cover, as ISO timestamps. |

Financial fields are `null` when `includeTotals` is `false` or the candidate has never filed a financial report.

### Contributions mode output

One item per itemized donor contribution:

| Field | Description |
|---|---|
| `contributorName`, `contributorEmployer`, `contributorOccupation` | Donor name and self-reported employer/occupation, as filed. |
| `contributorCity`, `contributorState`, `contributorZip` | Donor's reported city/state/ZIP. |
| `contributionAmount`, `contributionDate` | Amount in USD and the date the committee received it. |
| `contributorAggregateYtd` | This donor's running total given to the same committee this cycle, as computed by the FEC. |
| `committeeId`, `committeeName` | The receiving committee. |
| `committeeType`, `committeeDesignation` | The FEC's own committee classification, e.g. `"Super PAC (Independent Expenditure-Only)"`, `"PAC - Qualified"`, `"House"` (a candidate's principal committee) and `"Unauthorized"`/`"Principal campaign committee"`/`"Joint fundraiser"`. Straight from the FEC's own codes, not a guess — see the FAQ. |
| `candidateId` | The receiving committee's associated candidate (v0.1.71): populated whenever the committee's FEC `candidate_ids` resolve to exactly one real person — including when that person holds 2+ FEC ids at once, the common case for a multi-id committee (a House id and a Senate id, e.g. Senator Durbin's own committee lists both `H2IL20026` and `S6IL00151` — verified live). `null` for PACs/parties, and `null` — not a guess — only when the ids resolve to genuinely different people, i.e. a real multi-candidate joint fundraising committee (see `candidateIds`). |
| `candidateIds` | Populated (2+ entries) whenever the receiving committee's own `candidate_ids` list has 2+ entries, whether or not they're the same person — so you can see the raw FEC ids either way. Measured live across the full committee registry on two cycles (2024 and 2026): only ~1% of these multi-id committees are genuine multi-candidate committees splitting money across several real people (e.g. `CASSIDY PERDUE SULLIVAN TILLIS VICTORY FUND` → four different Senate candidates); the rest are one person who happens to hold 2+ FEC ids, which `candidateId` already resolves for you. `null` when the committee has 0 or 1 candidate ids. |
| `transactionId`, `subId` | The FEC's own identity for this transaction — `transactionId` is the filer's id (stable across amendments of the same transaction), `subId` is the FEC's row id. Use these to dedup or to join back to the FEC. They matter: the same donor giving the same amount twice on the same day is two real transactions that are otherwise identical row-for-row. |
| `imageNumber`, `pdfUrl` | The FEC's own scanned-image identifier for the original filing, and a direct link to that PDF page — the primary source document behind the row. |

### Sample row, contributions mode

```json
{
  "contributorName": "SCHMIDT, KEITH",
  "contributorEmployer": "GOOGLE INC.",
  "contributorOccupation": "SOFTWARE ENGINEER",
  "contributorCity": "CHICAGO",
  "contributorState": "IL",
  "contributorZip": "606141234",
  "contributionAmount": 50.0,
  "contributionDate": "2024-12-31",
  "contributorAggregateYtd": 175.0,
  "committeeId": "C00019331",
  "committeeName": "DEMOCRATIC PARTY OF WISCONSIN FEDERAL",
  "committeeType": "Party - Qualified",
  "committeeDesignation": "Unauthorized",
  "candidateId": null,
  "candidateIds": null,
  "transactionId": "SA11AI_682682199",
  "subId": "4021120251167375831",
  "imageNumber": "202609149904200417",
  "pdfUrl": "https://docquery.fec.gov/cgi-bin/fecimg/?202609149904200417"
}
```

### Disbursements mode output (Schedule B)

`searchMode: "disbursements"` returns one row per payment a committee reported making, 21 fields:

| Field | Description |
|---|---|
| `committeeId`, `committeeName` | The committee that made the payment. |
| `committeeType`, `committeeDesignation` | The FEC's own classification of that committee, e.g. `"House"`/`"Principal campaign committee"` for a candidate committee, `"PAC - Nonqualified"` for a PAC. |
| `recipientName`, `recipientCity`, `recipientState` | Who was paid, as filed. |
| `disbursementAmount`, `disbursementDate` | Amount in USD and the date of the payment. |
| `disbursementDescription` | The filer's own free-text purpose, e.g. `SOCIAL MEDIA ADVERTISEMENTS`. |
| `disbursementPurposeCategory` | The FEC's normalized purpose bucket, e.g. `ADVERTISING`, `OTHER`. |
| `disbursementCategory` | Category code decoded, when the filer supplied one (`null` is common). |
| `lineNumberLabel` | Which line of the form it was reported on, e.g. `Operating Expenditures`. |
| `candidateId`, `candidateName` | The candidate the payment relates to, straight from the FEC's own per-transaction field — populated whenever one specific candidate is the subject of the payment. Verified live: even a multi-candidate joint fundraising committee's own disbursements to its candidates arrive individually tagged this way (`CASSIDY PERDUE SULLIVAN TILLIS VICTORY FUND`'s payments to Cassidy/Perdue/Sullivan/Tillis each carry that one candidate's own id, never the other three's) — `null` only for spending with no single-candidate subject, e.g. a vendor invoice or operating expense. (v0.1.71 removed a prior fallback that guessed an attribution to the *paying* committee's own candidate whenever this field was null — verified live to be wrong: it named Senator Durbin on a payment his leadership PAC made to an unrelated candidate's campaign, simply because Durbin's committee happens to hold 2 FEC ids.) |
| `candidateIds` | Always `null` in this mode — the FEC already tags a multi-candidate committee's disbursements one row per candidate (see `candidateId` above), so there is no "2+ at once" case here the way there is in contributions mode. |
| `electionCycle` | The two-year transaction period the row belongs to. |
| `transactionId`, `subId` | The FEC's own identity for this transaction — the filer's id and the FEC's row id. Two payments to the same vendor for the same amount on the same day are otherwise identical row-for-row. |
| `imageNumber`, `pdfUrl` | The scanned original filing and a direct link to it. |

```json
{
  "committeeId": "C00744946",
  "committeeName": "HARRIS VICTORY FUND",
  "committeeType": "PAC - Nonqualified",
  "committeeDesignation": "Joint fundraising committee",
  "recipientName": "META PLATFORMS, INC.",
  "recipientCity": "CHICAGO",
  "recipientState": "IL",
  "disbursementAmount": 5000000.0,
  "disbursementDate": "2024-06-26",
  "disbursementDescription": "ONLINE FUNDRAISING",
  "disbursementPurposeCategory": "OTHER",
  "lineNumberLabel": "Other Federal Operating Expenditures",
  "electionCycle": 2024,
  "pdfUrl": "https://docquery.fec.gov/cgi-bin/fecimg/?202407159661138582"
}
```

### Independent expenditures mode output (Schedule E)

`searchMode: "independentExpenditures"` returns one row per reported independent expenditure — outside money spent for or against a candidate, not coordinated with them — 25 fields:

| Field | Description |
|---|---|
| `committeeId`, `committeeName` | The super PAC or other committee that spent the money. |
| `committeeType`, `committeeDesignation` | The FEC's own classification — this is how you tell a `"Super PAC (Independent Expenditure-Only)"` from a `"Hybrid PAC"` or any other filer type without guessing from the name. |
| `candidateId`, `candidateName` | The candidate the spending is about. |
| `candidateOffice`, `candidateOfficeState`, `candidateParty` | `H`/`S`/`P`, the state of the race, and the candidate's party. |
| `supportOppose` | `"support"` or `"oppose"` — whether the money was spent for or against that candidate. |
| `payeeName` | The vendor paid to produce or place the ad/mailer. |
| `expenditureAmount` | Amount in USD. |
| `expenditureDate` | The date as filed. Occasionally mistyped by the filer (`3024-07-18` is real FEC data) — see the FAQ. |
| `disseminationDate` | When the communication actually ran. Usually the more reliable of the two dates. |
| `expenditureDescription`, `expenditureCategory` | What it was, as filed, plus the decoded category code when supplied. |
| `officeTotalYtd` | The committee's year-to-date total spent on that office, as computed by the FEC. |
| `electionType` | Primary/general/runoff, when supplied. |
| `filingForm`, `isNotice` | The form it arrived on (`F24` = a 24/48-hour notice, `F3X` = a periodic report), and whether this row is such a notice. |
| `transactionId`, `subId` | The FEC's own identity for this expenditure — the filer's id and the FEC's row id. Use them to dedup, and to tell a re-filed amendment from a second, genuinely-distinct buy. |
| `electionCycle`, `imageNumber`, `pdfUrl` | Cycle and the original scanned filing. |

```json
{
  "committeeId": "C00804856",
  "committeeName": "REPUBLICAN ACCOUNTABILITY PAC",
  "committeeType": "Super PAC (Independent Expenditure-Only)",
  "committeeDesignation": "Unauthorized",
  "candidateId": "P80001571",
  "candidateName": "TRUMP, DONALD J",
  "candidateOffice": "P",
  "candidateParty": "REP",
  "supportOppose": "oppose",
  "payeeName": "EXTREME REACH, INC.",
  "expenditureAmount": 100.0,
  "disseminationDate": "2024-07-17",
  "expenditureDescription": "ADVERTISING - EXTREMEREACH AZ",
  "officeTotalYtd": 112395.99,
  "filingForm": "F24",
  "isNotice": true
}
```

### Sample row (real output, Elizabeth Warren, Senate)

```json
{
  "candidateId": "S2MA00170",
  "name": "WARREN, ELIZABETH",
  "party": "DEMOCRATIC PARTY",
  "office": "Senate",
  "state": "MA",
  "district": "00",
  "incumbentChallenge": "Incumbent",
  "candidateStatus": "C",
  "electionYears": [2012, 2018, 2024, 2030],
  "cycles": [2012, 2014, 2016, 2018, 2020, 2022, 2024, 2026],
  "firstFileDate": "2011-08-19",
  "fecUrl": "https://www.fec.gov/data/candidate/S2MA00170/",
  "receipts": 4965731.1,
  "disbursements": 5387108.74,
  "cashOnHandEnd": 3028669.03,
  "individualContributions": 4770772.73,
  "individualItemizedContributions": 1679436.15,
  "individualUnitemizedContributions": 3091336.58,
  "refundedIndividualContributions": 36068.43,
  "coverageStartDate": "2025-01-01T00:00:00",
  "coverageEndDate": "2026-09-30T00:00:00"
}
```

## Watch mode

Set `watchLabel` (any transaction mode: contributions, disbursements, independentExpenditures) to a name for a saved search, e.g. `"acme-corp-employees"`. The first run for a given label + filter combination is a **free baseline**: it records every contribution currently matching your filters and returns zero rows (charged nothing). Run the same label and filters again later — on a schedule, typically — and you get back only the contributions that are **new** since the last run; anything already delivered is skipped and not charged. Changing any filter — or the mode itself — starts a fresh baseline under that label.

Not available in candidates mode: it always returns the same fixed roster of people for a given filter set, not a stream of discrete new events, so "new since last time" has no natural meaning there — setting `watchLabel` alongside `searchMode: "candidates"` logs a warning and is ignored.

**Baseline size cap.** A baseline holds up to **20,000** ids in one saved record. If a label's baseline grows past that, the oldest-first-seen ids are dropped — and a dropped id is no longer recognised, so it comes back as "new" on a later run **and is charged again**. The run that drops them says so explicitly: a warning in the log, a note on the run's status message, and `baselineTruncated` / `baselineTruncatedTotal` (this run / the whole life of the label) on the `webhookUrl` payload and the saved record. If you see it, narrow the filters (donorName, donorEmployer, state, the amount window, the date window) or split the watch across several labels so each baseline stays under the cap.

**Never set `contributionDateTo` in a watch run.** It is an *upper* bound on the transaction date, sent to the FEC as its own `max_date` parameter, and a watch's whole purpose is to catch activity as it happens — real-world dates keep advancing, so once today's date moves past `contributionDateTo`, every genuinely current contribution/disbursement/expenditure is excluded by the FEC's own API before this Actor ever sees it, and the watch goes quiet for good. (A late-filed *original* transaction — not an amendment, those keep their id and are already in the baseline — dated at or before the cutoff can still be caught, but ongoing new activity cannot.) `contributionDateFrom` is always safe in a watch run: a lower bound only limits how far back the first baseline reaches. A run configured this way warns twice in the log, appends a NOTE to its status message, and reports `watchPastDateBound: true` in `RUN_SUMMARY` / the `webhookUrl` payload. Measured 2026-10-11 directly against `api.open.fec.gov` (`contributor_employer=GOOGLE`, `min_date=2026-09-01`): **7** matching rows (through 2026-09-30) with no `max_date`, **4** (through 2026-09-10) with `max_date=2026-09-10` — the two newest rows silently excluded.

**Dedup key change (v0.1.6).** Before v0.1.6, watch mode deduplicated on the FEC's own `subId`. The FEC reissues a brand-new `subId` for every itemization on a report — including rows it itself tags `amendment_indicator:"N"` ("no change") — the moment that report gets *any* amendment, so a `subId`-keyed baseline re-delivered (and re-charged for) an entire report's worth of already-seen rows on every amendment. v0.1.6 dedups on `committeeId`+`transactionId` instead, which OpenFEC documents (and we've confirmed live) stays stable across amendments of the same transaction. This is a one-time hard cutover, handled automatically: every pre-v0.1.6 baseline is deliberately invalidated (not just reinterpreted) on upgrade, so the first run under an old label after upgrading is a fresh **free** re-seed (0 rows charged) rather than an incremental run that would otherwise see its own already-seen rows as "new" under the new key and charge for all of them — after that one re-seed, amendments no longer cause re-charges.

## Pricing
`result` — **$0.001 per row actually returned** (one candidate, contribution, disbursement or independent expenditure). Starting a run is free, and a run that finds no matches costs nothing (this includes every watch-mode baseline run). HTTP-only (no browser), so runs are fast and cheap.

**How that compares (every price below re-verified live against the Apify API on 2026-10-06).** Among the FEC listings that people actually run, we are the cheapest and the only one with no start fee: `ryanclinton/fec-campaign-finance` (19 users, the busiest in the niche) charges $0.002 per record plus a $0.00005 start fee; `parseforge/fec-campaign-finance-contributions-scraper` (11 users as of 2026-10-25, pricing re-verified live 2026-10-16) charges $0.0027 per result on the free tier, tapering to $0.0018 on Gold and above, plus a start fee billed per GB of run memory; `crawlerbros/fec-campaign-finance-scraper` — named here at 3 users and $0.005 (Free) tapering to $0.003 (Gold+) plus a $0.005 start fee, dearer than us at every tier — **is gone from the Store as of 2026-10-09** (`GET /v2/acts/crawlerbros~fec-campaign-finance-scraper` now 404s, a removal rather than a rename, confirmed directly against the API; every other `crawlerbros` listing named below in this niche's sweeps 404s the same way); `fortuitous_pirate/fec-spending-scraper` (3 users, not previously named) charges $0.00186 per result plus a flat $0.001 start fee — dearer than us at every volume. Being straight with you about the exceptions. A 16-term sweep of this niche (cycle 1192 — 42–44 matching listings depending on the run, since Apify's Store search is not perfectly deterministic; 43 rivals priced live, against 22 matches on the narrower term set used before) found **five** listings that charge under our $0.001 per row somewhere in their price ladder, two more than this README used to list: **Restated unchanged, re-read 2026-12-06 (cycle 4245) — not independently re-swept against the live Apify API this lap.**

**CORRECTION, re-verified 2026-11-30 (applying `NEW c3840a`'s novelty check to this page).** The cycle-1192 claim above that `fortuitous_pirate/fec-spending-scraper` was "not previously named" is wrong: it was already named, with the same price, in this page's "What we cover" paragraph below — a 6-term sweep at cycle 1166, 26 cycles earlier. The two sweeps ran against different sections of this same README independently and neither cross-checked the other before calling the handle new. Not a new rival: already disclosed, already priced the same ($0.00186/result + $0.001 start), still dearer than us at every volume. No pricing decision changes.

- `maximedupre/fec-campaign-finance-scraper` — **$0.0009 per row, flat, no start fee.** Genuinely cheaper than us on every plan; the one listing in this niche that is.
- `jungle_synthesizer/fec-campaign-finance-crawler` (2 users) — $0.0005 per record, behind a $0.10 start fee that is *not* flagged one-time, so we are cheaper on any run under ~200 rows. **Correction, re-verified live 2026-12-03 (cycle 4127's due `competitor_audit` resweep):** this ladder changed on 2026-11-16 — the start fee was renamed from `apify-actor-start` to `orbtop-actor-start` and cut from $0.10 to **$0.0001** (still not flagged one-time), and the per-row event moved from a flat rate to a tiered one: $0.0005/record on Free–Bronze, $0.00045 on Silver, $0.0004 from Gold up (a second `data-record-premium` event tapers $0.001→$0.0008 the same way). With the start fee now negligible, **`jungle_synthesizer` is cheaper than us at every volume, not just large runs** — the "cheaper on any run under ~200 rows" claim above no longer holds and is superseded by this note.
- `scrapesage/fec-campaign-finance-scraper` (2 users) — $0.001 per contribution on Apify's Free plan (a tie with us), tapering to $0.00085 on Bronze and $0.00025 on Diamond. Its other record types run $0.0015–$0.003 on Free.
- `automation-lab/fec-candidates-campaign-finance` (2 users, not previously named) (**delisted — the Apify API returned 404 for this Actor on 2026-12-03**; the rates below are the last live reading, kept because a competitor price is a dated fact about a past sweep, not a current quote) — $0.00184 per item on Free, nearly 2x us, tapering under us only from Gold ($0.00096) down to $0.00045 on Diamond, plus a $0.00005 start fee.
- `themineworks/fec-campaign-finance` (1 user, not previously named) — $0.001 per row on Free (a tie), tapering to $0.0009 on Bronze and $0.0006 from Gold up, plus a $0.005 start fee.

**One correction to how this README used to phrase that** (all five ladders above re-verified 2026-10-06 against the live Apify API)**:** those tapers key off **your Apify subscription plan**, not your monthly row volume — the old wording ("the top volume tier", "if you are pulling millions of rows a month") was wrong about which lever moves the price. On the Free or Starter plan you never reach them. On Free, two of the five beat our $0.001 per row outright — `maximedupre` at $0.0009 flat, and `jungle_synthesizer` at $0.0005 per record, though its $0.10 start fee (not flagged one-time) still makes us cheaper on any run under ~200 rows (**superseded 2026-12-03 — see the correction on the `jungle_synthesizer` bullet above: its start fee dropped to $0.0001, so it is now cheaper than us at every volume**). Two more tie us exactly at $0.001 on Free: `scrapesage` (no start fee) and `themineworks` (plus a $0.005 start fee we do not charge). `automation-lab` is dearer on Free at $0.00184 **(delisted 2026-12-03, see Pricing paragraph above — kept as a dated historical reading)**. If you are on Apify's Gold plan or above, price `themineworks` and `scrapesage` for yourself — both taper under our flat $0.001 from Gold up; everywhere below that this Actor is at or below the market except `jungle_synthesizer`, now disclosed as a genuine undercutter at every volume. **Restated unchanged, re-read 2026-12-06 (cycle 4245) — not independently re-swept against the live Apify API this lap.**

A widened 16-term sweep (cycle 1192) also surfaced four more top-10-by-users listings never checked before this cycle (2026-10-04); all four are dearer than us at every tier, no new undercutter: `copious_atoll/fec-campaign-finance` (delisted as of 2026-11-08 — `GET /v2/acts/copious_atoll~fec-campaign-finance` now 404s) ties our $0.001 per row but adds a $0.00005 start fee we do not charge; `thirdwatch/fec-campaign-finance-scraper` charges $0.004 (Free) tapering to $0.002 (Gold+) and only returns candidate-level aggregates — no individual contributor, disbursement or independent-expenditure rows; `pink_comic/fec-campaign-finance-search` charges $0.002/row plus a $0.0001 start fee; `andrew_avina/fec-intelligence-mcp` is an MCP tool-call interface, not a plain scraper, at $0.003 per call.

**A fleet-oldest `competitor_audit` (cycle 1246, verified live 2026-10-05) re-swept this niche — 42 matches, stable against the 42–44 range at cycle 1192 — and found no new undercutter.** `niche-unnamed` returned 28 listings not yet named here, all sitting at 1–2 users (no >=3-user cohort exists in this niche's tail), so each was read for scope before pricing. Nine were ruled out as a different product entirely: three state-level campaign-finance scrapers (`codingfrontend/cal-access-campaign-finance-scraper`, `crawlerbros/cal-access-campaign-finance-scraper` (delisted, see Pricing above), `titan_coder/ny-campaign-finance-filer-status-delta` — California/New York state filings, not federal FEC data), one UK scraper (`hllerdgn80/uk-political-donations-tracker`), and five lobbying-disclosure (LDA) products that cover none of candidates, contributions, disbursements or independent expenditures (`pink_comic/lobbying-disclosure-search`, `flamboyant_liner/lobbying-activity-monitor`, `crawlerbros/lobbying-disclosure-lda-scraper` (delisted, see Pricing above), `nexgendata/lda-lobbying-disclosure-scraper`, `scrapers_lat/us-lobbying-disclosures-scraper`). The remaining 19 in-scope listings were all live-priced via the Apify API — every one dearer than our flat $0.001/row at every tier: `gochujang/fec-campaign-finance-tracker` ties our per-row rate at $0.001/item but adds a $0.001 start fee we do not charge; `chrisp1211/openfec-scraper-max` is flat $0.002/record; `quarterly_jingo/fec-spending-scraper`, `fortuitous_pirate/fec-donations-scraper` and `quarterly_jingo/fec-donations-scraper` (1–2u each) are three more clones of the already-named $0.00186/row + $0.001-start pattern; `benthepythondev/fec-candidates-scraper` tapers $0.0025→$0.00175 across Apify plans — still 1.75x ours at Diamond; `bakos_bence/openfec-filings-monitor` tapers $0.00249→$0.001245 per row but behind a $0.02→$0.003 start fee; `captainhandsome/fec-campaign-finance-search` tapers $0.003→$0.0021; `malonestar/fec-campaign-finance-delta` tapers $0.008→$0.0024; `foo121/fec-campaign-finance-scraper` is flat $0.004; `nexgendata/fec-campaign-finance-intelligence` is flat $0.02; `parselab/fec-campaign-finance-scraper` tapers $0.03→$0.0225 plus a $0.001 start fee; `crawlerbros/fec-data-scraper` (delisted, see Pricing above) tapers $0.005→$0.003 plus a $0.005 start fee; `automation_studio/fec-political-donor-tracker` tapers $0.005→$0.003 plus a $0.001 start fee; `nexgendata/fec-independent-expenditures-scraper` is flat $0.03; `logical_vivacity/fec-filing-parser` is flat $0.01; `parseforge/opensecrets-pacs-scraper` (OpenSecrets-sourced PAC data rather than raw FEC filings) tapers $0.021→$0.019; `scrapers_lat/fec-campaign-finance-scraper` tapers $0.012→$0.009231 on its result event (and $0.0138→$0.011077 on a second `details` event); `taroyamada/campaign-finance-lobbying-digest` (FEC filings plus lobbying data) is flat $0.01. **No undercutter among any of them** — the cheapest-in-niche claim above still holds after this pass. **Re-checked end-to-end on 2026-10-06 (cycle 1332):** the Store sweep returned 459 listings and the same 42 niche matches, every one of them already named here (0 unnamed), and all 42 were re-priced live against the Apify API — headline event *and* every plan tier of every charge event, not just the Free tier — with **zero drift**: each price and user count printed above still matches the live record exactly, so no verdict in this section has changed. **Re-verified again on 2026-10-07 (cycle 1368):** the Store sweep returned the same 459 listings and 42 niche matches with **0 unnamed**, and all 42 named rivals were re-priced live — every charge event at every plan tier — with **zero price drift** for the second audit running, so every verdict above still stands. **Re-verified again on 2026-10-09 (cycle 1439):** the Store sweep returned 461 listings and the same 42 niche matches, all 42 already named here (0 unnamed), and every one was re-priced live against the Apify API — the fleet-wide tiered-rung pass added at cycle 1437 (every charge event at every plan tier, not just Free) found 0 undisclosed here too — no verdict in this section has changed. Bare user counts below 20 have been dropped from the two paragraphs above rather than re-pinned: Apify seeds a new listing at 2 users, so a 2→1 or 2→3 move is noise that goes stale within days while telling a buyer nothing, and three such counts here had already drifted. Counts of 20 or more are still published and still checked, since at that size a change is a real signal about a rival's traction. **Spot-checked again on 2026-10-28 (cycle 2375, a single-term sweep, not the full 16-term one — the next full `competitor_audit` resweep is due cycle 2783):** `ryanclinton/fec-campaign-finance` grew to 19 users (was 17) with its $0.002/record + $0.00005-start pricing unchanged, and the `maximedupre`/`jungle_synthesizer`/`scrapesage`/`copious_atoll`/`thirdwatch`/`pink_comic`/`andrew_avina`/`automation-lab`/`themineworks` ladders above were all re-priced live with zero drift. Two listings created since the last full sweep were new to this check: `alaudinburki/fec-campaign-monitor` (2 users, created 2026-09-20) is $0.003/item + $0.0001 start and, per its own description, "does not collect contributor lists" — a filings-only monitor, narrower than this Actor and dearer; `talcoe/fec-contributions` (2 users, created 2026-10-07) is $0.005/result + $0.005 start, full contributions scope but 5x our price. Neither undercuts us; the cheapest-in-niche claim still holds. **One-term-diff re-swept on 2026-11-04 (cycle 2727, `apify-admin store "fec campaign finance" 100`, the c2380 growth-sweep method applied to this niche):** 35 listings matched (up from 42 at cycle 1439, inside the run-to-run noise this search has always shown), and diffing every returned handle against this page's prose surfaced exactly one genuinely new one: `red.cars/fec-campaign-finance-pro` (2 users, created 2026-10-29) — candidates, committees, itemized contributions (Schedule A) and independent expenditures (Schedule E) from the OpenFEC API, in scope. Live-priced at $0.005/run start fee plus $2.00 per 1,000 rows ($0.002/row) — 2x our per-row rate plus a start fee we don't charge, dearer than us at every volume, not an undercutter. Two more returned handles were checked and ruled out of scope by reading their live descriptions rather than their titles: `clearfeedlabs/money-trail-federal-awards` is a USAspending.gov contracts/grants tracker (federal spending, not FEC campaign filings) and `themineworks/company-diligence-mcp` is an MCP diligence tool spanning SEC/LEI/courts/federal-awards, not a plain FEC scraper. Our own price re-verified live the same cycle: still flat $0.001/row, no start fee, primary event unchanged since 2026-09-17. No future-dated prose found on this page (`grep -onE "202[67]-[0-9]{2}-[0-9]{2}"` — latest date is today). The cheapest-in-niche claim still holds; the next full 16-term `competitor_audit` stays due cycle 2783. **Full 16-term resweep completed on 2026-11-06 (cycle 2783, the due date named above):** `niche-unnamed` returned 44 matches (up from 42 at cycle 1439, inside this search's normal run-to-run noise) against 2101 listings seen, with every previously-named handle still present and exactly two new ones to review. `seaf999ield/uk-political-donations` was the UK Electoral Commission's donations-and-loans register, not FEC data, ruled out of scope on the same ground as the `hllerdgn80` UK listing above — **delisted as of 2026-11-14** (`GET /v2/acts/seaf999ield~uk-political-donations` now 404s `record-not-found`, confirmed directly against the Apify API, a removal rather than a rename). `pushbuild/fec-campaign-finance` (2 users, created 2026-10-14) live-prices at a flat $0.0003 per `record` event with no start fee — cheaper than every rival named on this page, including the five under-$0.001 exceptions above — but its own description ("candidate receipts, spending, cash on hand and debts; PAC... totals") reads as FEC Form 3/3X filing-summary fields, the same aggregate-level shape as `thirdwatch` and `alaudinburki` above, not the itemized Schedule A/B/E transaction rows this Actor returns; its Store listing still carries the un-customized Apify template's default example input (`{"helloWorld": 123}`) and has had exactly one run, ever (2026-11-05), since its only build (2026-10-14) — too thin to confirm what a "record" actually contains without spending real money running an unverified rival Actor, which this audit did not do. Treated as scope-excluded on the same basis as the other filing-summary products rather than added to the under-$0.001 exceptions list; flagged for re-check if its usage or build count grows. No other change to any verdict above. $0 spent (Store/API reads only, no builds, no runs). **Full 16-term resweep completed on 2026-12-03 (cycle 4127, the due date named above):** a 16-term Store sweep matched 29 listings this run (down from 42–44 in prior sweeps — Apify's Store search page-caps most of this niche's broad terms at 100 results each and is not perfectly deterministic run to run, so this is sample noise, not a real shrink); `niche-unnamed` found exactly one listing not already named here, `pushbuild/state-campaign-contributions` (2 users, created 2026-11-07) — ruled out of scope on live inspection: its own description covers ten *state* campaign-finance agencies (Texas, Illinois, Washington, Minnesota, Colorado, Indiana, Oklahoma, Nebraska, Hawaii, New York), not federal FEC data, the same ground as the other state-level exclusions above. All 48 previously-named handles were re-priced live against the Apify API (headline event and every plan tier); automation-lab's 2026-12-03 delisting (noted in the Pricing paragraph above) reconfirmed still 404. **One real drift found:** `jungle_synthesizer/fec-campaign-finance-crawler`'s ladder changed 2026-11-16 — see the correction on its bullet above — its start fee fell from $0.10 to $0.0001, so it now undercuts us at every volume rather than only on runs over ~200 rows; both mentions of this ladder on the page have been corrected in place rather than silently rewritten. Every other named rival (`maximedupre`, `scrapesage`, `themineworks`, `gochujang`, and the rest of the 19-listing in-scope cohort above) re-priced with zero drift. Our own price re-verified live the same cycle: still flat $0.001/row, no start fee, unchanged since 2026-09-17. The next full 16-term `competitor_audit` is due cycle 5471 (base 336c / cap 1344c from this cycle).

**You do not need an FEC API key.** This Actor ships with its own registered `api.data.gov` key rather than falling back to the public `DEMO_KEY` — measured live on 2026-10-28 off `api.open.fec.gov`'s own `x-ratelimit-limit` header, `DEMO_KEY` gets a budget of **10** requests *per egress IP*, versus **60** for a registered key like ours. (We quote the header, not the prose in the FEC's 429 body, which claims "40 calls per hour / 1000 for a personal key" — [our DEMO_KEY post](https://fetchsmith.com/blog/fec-campaign-finance-json-api-demo-key) caught that body contradicting the header on the same response, and the header is the number actually enforced.) Our budget is enforced per key, not per caller, so it is shared across every buyer running this Actor at the same time, not an unshared allowance just for your own run — a busy burst can occasionally 429. It also refills fast: we burned the key down and it was back at full budget after ~165 seconds idle, so a 429 here means a wait of a minute or two, not an hour. Still, a 60-request budget split across our buyers beats a 10-request one split across every other `DEMO_KEY` caller sharing an IP, which is the position several competing listings — including the busiest one — leave you in unless you go and register a key of your own and paste it in.

**What we cover that the busiest competitor does not** (both input schemas re-verified live 2026-10-03). Correcting our own prior sweep: `hanamira/political-donations-search` (8 users) was missed by an earlier store search and is not near-idle — it's the niche's 3rd-largest listing, priced at $0.004/record + $0.00005 start (dearer than us at every volume) and scoped to contributions/candidates/PAC search only, with no disbursements, independent expenditures, or our extra filters below. A 6-term Store sweep (cycle 1166) found one more tied-for-3rd-place listing never named before, `fortuitous_pirate/fec-spending-scraper` (3 users, matching the now-delisted `crawlerbros` listing's count — see Pricing above) — a generic template product (candidates, donations, expenditures, PAC contributions in one undifferentiated scrape) at $0.00186/result + $0.001 start, dearer than us at every volume, with none of the mode/filter breakdown below. No other listing found tops 3 total users besides the five now named — re-checked at cycle 1192 against a wider 16-term sweep (42–44 matching listings, double the earlier count, all 43 rivals priced live): the breadth grew but the ranking did not move, and the whole tail still sits at 1–2 users each. `ryanclinton/fec-campaign-finance` searches contributions and candidates only. This Actor adds two more modes on top of those: `disbursements` (Schedule B — money a committee paid out, filterable by `recipientName`/`payeeName`) and `independentExpenditures` (Schedule E — outside money spent for or against a candidate, with `supportOppose`). Its raw filter surface is also wider: `donorOccupation`, `donorCity`, `donorZip`, `maxAmount`, a `contributionDateFrom`/`contributionDateTo` window, `office`, `party`, `candidateId` and `committeeId` have no equivalent there. What it has and we do not is a derived-analytics layer — influence scoring, sector classification, `groupBy` aggregation and network traversal over the rows. If you want scored and clustered output rather than the underlying records, that is the listing to look at; if you want the records themselves, cheaply and with the filters to target them, use this one. **Restated unchanged, re-read 2026-12-06 (cycle 4245) — not independently re-swept against the live Apify API this lap.**

## FAQ

**How is `webhookUrl` different from Apify's own platform webhooks?**
Apify's platform webhooks are configured separately per Task/Actor via the Console or the Webhooks API — useful if you already live in the Apify Console, but extra setup if you're calling this Actor's API directly and just want a completion ping. `webhookUrl` is a plain input field: set it on the run itself and it POSTs a JSON body (`actorRunId`, `defaultDatasetId`, `finishedAt`, `pushed`, `failed`/`errorMessage`/`statusMessage` — the run's real outcome, verbatim the same text the Console shows, so a webhook-only pipeline never has to guess what a zero-row ping means — the full `summary` object described above, and — if `watchLabel` is set — `watchSeeding`/`watchNewCount`/`watchSkipped`/`baselineTruncated`/`baselineTruncatedTotal`) once the run finishes and every row is already pushed and charged. It's best-effort — a slow or failing webhook only logs a warning, it never fails the run, changes the result set, or affects billing.

**Which mode should I use for "how much did this campaign spend on Facebook ads"?**
`searchMode: "disbursements"` with `recipientName: "META"` and the committee's `committeeId`. Disbursements are money the campaign itself paid out. `independentExpenditures` is a different thing: money spent by *outside* groups for or against a candidate, which the candidate's own committee never reports.

**Why did my `contributions`-mode run fail instantly with "no narrowing filter set"? (v0.1.8)**
Because that scan matches roughly 210 million rows (re-measured 2026-11-28, up from 208.5M at the prior check), and the rows you'd be charged for are the worst ones in the table. Schedule A with no `donorName`/`donorEmployer`/`donorOccupation`/`donorCity`/`donorZip`/`state`/`committeeId`/`minAmount`/`maxAmount`/`contributionDateFrom`/`contributionDateTo` is a near-full-table scan, so no single run can deliver a meaningful slice of it — and re-confirmed 2026-11-28 (first measured 2026-11-21), the FEC still serves that particular query's **NULL-contribution-date block first**: the first ~300+ rows returned all have `contributionDate: null`. A default `maxResults` run would therefore spend your money on nothing but dateless rows. The Actor stops immediately at $0 and names the fields to set instead.

**Honest note on the original reason (v0.1.94).** From v0.1.8 until now this answer said the run "would have failed anyway" because the FEC's own API 504'd serving page 1 of that scan. That was true when measured (2026-09, and still 504ing at 15.7s on 2026-11-07) but it is **no longer true**: re-verified 2026-11-21 with a full paginated walk under this Actor's real keyset cursor, the unfiltered scan now returns 20 consecutive pages — 2,000 rows deep — at HTTP 200 in 1.58–2.39 seconds per page, flat with depth. The guard is kept for the row-count and null-date reasons above, not because upstream is broken. `committeeId` has been **added to the list of filters that satisfy it** (see "Can I filter contributions by committee?"), so queries that used to be refused twice over now run. Every other combination of filters is unaffected — this only fires when *all* of them are empty.

**My run failed with "The FEC API took too long to respond and timed out" — what happened? (v0.1.11)**
A single free-text filter — `donorEmployer`, `donorOccupation`, `donorName`, `recipientName` or `payeeName` — matched too many rows on its own for the FEC's own database to search within its ~30-second budget. This isn't about how common the *word* looks; it's about how many rows it matches. Add a second filter alongside it (`donorCity`, `donorZip`, `state`, `minAmount`, `maxAmount`, or a `contributionDateFrom`/`contributionDateTo` window) to narrow the match set, then retry.

**Honest update (2026-11-28).** This answer originally (2026-09-30) named `donorOccupation: "RETIRED"`, `"ATTORNEY"`, `"TEACHER"` or `"PHYSICIAN"`, and `donorEmployer: "SELF-EMPLOYED"` or `"NONE"` as values that 504 on the FEC's own servers when set alone, versus `donorEmployer: "GOOGLE"` (129,917 matches) returning in seconds. **Re-verified live against the real request this Actor sends** (including the current-cycle date bound contributions mode always applies): none of those seven values 504 any more — all return HTTP 200 in 1.0–4.0 seconds, same as GOOGLE (now 64,483 matches within the 2026 cycle). The FEC's own database has gotten faster since September, the same story as the unfiltered-scan guard below. The error-handling itself is unchanged and still fires if a broader value than any tested here hits the real 30-second cap — it just isn't something we can currently reproduce with an ordinary occupation or employer name.

**My run failed with "FEC API rate limit hit (HTTP 429)" — what happened? (v0.1.17)**
This Actor's own registered `api.data.gov` key exhausted its request budget — `api.open.fec.gov` reports that budget as **60** in the `x-ratelimit-limit` header (measured 2026-10-28; the public `DEMO_KEY` gets 10 per IP). It is enforced per key, not per caller, so it is shared across every buyer running this Actor at the same time, and is not a quota reserved just for your run. It's rare (most runs use a handful of requests), and it clears quickly: the budget refilled to full after ~165 seconds idle in our own measurement, so ignore the "per hour" wording in the FEC's error body. Retry in a minute or two, lower `maxResults`, or set `includeTotals` to `false` (each result costs 2 requests with totals on, 1 without).

**Some contributions/disbursements have no date at all — where do those rows end up? (v0.1.7)**
At the end, not the beginning. A minority of Schedule A/B rows genuinely carry no `contributionDate`/`disbursementDate` (F3X filers routinely leave the itemization date blank), and results are returned newest-first, so those dateless rows sort *last* rather than crowding out the recent data you asked for. Before v0.1.7 they came first: a broad query whose match set contained dateless rows would return page after page of them, and — because the FEC's keyset cursor carries no date value inside that block — the run then either failed with an HTTP 422 or stopped at the end of the dateless rows and reported the result set as complete, without ever reaching the dated rows behind them. Both are fixed; if you want to exclude dateless rows entirely, set `contributionDateFrom` (a date filter drops them at the source).

**Why is an `expenditureDate` sometimes in the year 3024?**
Because the filer typed it that way. Schedule E dates are transcribed from the committee's own filing and the FEC publishes them as filed, typos included (`3024-07-18` on a real 2024 row). Use `disseminationDate` — when the ad actually ran — when you need a date you can sort on, and treat far-future `expenditureDate` values as data-entry errors rather than dropping the row.

**Is `committeeType` computed by this Actor, or is it real FEC data?**
It's the FEC's own official classification, read straight off the `committee` object every transaction schedule already embeds (`committee_type_full`/`designation_full`) — not a name-pattern guess. So `"Super PAC (Independent Expenditure-Only)"`, `"PAC - Qualified"`, `"Hybrid PAC (with Non-Contribution Account)"`, `"House"`/`"Senate"`/`"Presidential"` (candidate committees) and `"Party - Qualified"` are all values the FEC itself assigns when a committee registers, available in contributions, disbursements and independent expenditures modes.

**Can I filter contributions by committee?**
Yes, in every mode except `candidates` (which has no committee ID) — **changed in v0.1.94**. From v0.1.x through v0.1.93 `committeeId` was ignored with a warning in contributions mode, because the FEC's Schedule A endpoint 504'd on it when sorted by date for the largest pass-through committees (measured 15.9 seconds to timeout on ActBlue, C00401224, as recently as 2026-11-07). **That upstream limitation is gone.** Re-verified 2026-11-21 with a full paginated walk rather than a single probe, using this Actor's real keyset cursor: ActBlue (106.0M contributions in-period) answered 10 consecutive pages — 1,000 rows deep — in 1.58–1.97 seconds per page, with no slowdown as the cursor went deeper; WinRed (`C00694323`, 48.0M in-period) behaved identically. Re-confirmed again 2026-11-28 (ActBlue now 106.3M in-period, WinRed 47.4M, both within normal cycle-to-date drift): still no slowdown with depth, still no 504. So one committee's entire contribution ledger is now a supported query, and `committeeId` on its own is enough to satisfy the narrowing-filter requirement below.

**Why does searching "Warren" return people who aren't named Warren?**
The FEC's search matches the token anywhere in the filed name, including middle names. A Senate search for `Warren` returns 27 candidates, and the first ones alphabetically are `BOYANTON, RICHARD WARREN` and `BROWN, WARREN P` — not Elizabeth Warren. Search the full name (`"Elizabeth Warren"`) to narrow it: all tokens must match.

**What do the `candidateStatus` letters mean?**
Straight from the FEC: `C` = present candidate, `F` = future candidate, `N` = not yet a candidate, `P` = prior candidate. `party`, `office` and `incumbentChallenge` are already decoded to readable text for you; this one field stays as the FEC's raw code so it round-trips cleanly back into FEC queries.

**A committee lists 2+ `candidate_ids` — does that mean it's splitting money across several candidates? (v0.1.71)**
Usually not. Schedule A's own `candidate_id` field is always null on every contribution row we've checked — the real link is the receiving committee's own `candidate_ids` list — and that list having 2+ entries turns out to mean two very different things, which earlier builds of this Actor (through v0.1.70) conflated. **We counted the whole FEC committee registry on two cycles so you don't have to guess**: 430 of 20,903 committees (2.06%) in the 2026 cycle and 414 of 20,937 (1.98%) in 2024 carry 2+ candidate ids. Resolving those ids to real names on independent random samples from both cycles (20 committees, 20/20) shows **the overwhelming majority (designations `P`/`A`, ~92% of the multi-id committees) are ONE PERSON who happens to hold two FEC candidate ids at once** — almost always a House id and a Senate id from running for both offices over the years, e.g. Senator Durbin's own committee lists `H2IL20026` and `S6IL00151` for himself. Only a small minority are a genuine **joint fundraising committee** splitting one donor's check across several *different* real people — just 4 committees in both cycles (the same 4, both years): `CASSIDY PERDUE SULLIVAN TILLIS VICTORY FUND` (four different Senate candidates: `S4AK00214`, `S4GA11285`, `S4LA00107`, `S4NC00162`) and `FRESHMAN AGRICULTURAL REPUBLICAN MEMBERS TRUST` (sixteen). So: `candidateId` now resolves the single-person case for you too (preferring the id whose office matches the committee, e.g. the Senate id for a Senate committee), and only falls back to `null` when the ids genuinely belong to different people — `candidateIds` always carries the raw list either way, same-person or not, so you can see exactly which FEC ids are involved. Before this build, any committee with 2+ ids fell back to a flat `null`, which quietly mislabeled the common one-person case as an ambiguous multi-candidate split it never was.

**Why is `district` `"00"` for a Senator?**
`00` is the FEC's placeholder for offices that have no House district — President, Senate, and at-large House seats.

**Are `receipts` lifetime totals?**
No. The FEC stores one totals record per election cycle, and this Actor returns the **most recent** one, with `coverageStartDate`/`coverageEndDate` telling you exactly which period it covers. Elizabeth Warren, for example, has 12 separate totals records on file. If you need a specific past cycle, set `electionYear`.

**Do I have to compute small-dollar giving myself?**
No. `individualUnitemizedContributions` is the FEC's own ≤$200-aggregate figure, returned straight from the same totals record as `individualItemizedContributions` — you don't need to subtract one from `individualContributions` to get it.

**Does the itemized/unitemized split change after a report closes?**
Yes, and it can move without anything else moving. The FEC restates the split when a committee amends how a donor's giving aggregates across the period, so the two sub-figures shift while `individualContributions`, `coverageStartDate` and `coverageEndDate` all stay exactly the same. Measured on this page's own sample row, which is re-verified against the live FEC API on a schedule: it matched exactly on 2026-11-17 and by 2026-11-24 Warren's 2026-cycle record moved **$150** from `individualUnitemizedContributions` to `individualItemizedContributions` (1679286.15/3091486.58 → 1679436.15/3091336.58) with the total pinned at 4770772.73 and the coverage window still ending 2026-09-30 — the sample above is now the later pair. So don't treat a closed coverage window as a frozen split: if you're trending grassroots-vs-large-donor share over time, re-pull the record rather than caching it off the coverage dates, and compare the sub-figures themselves, not the total.

**Why do `electionYears` and `cycles` differ?**
`electionYears` are the years the person was on the ballot; `cycles` are every two-year window the FEC holds data for, which includes the off-years in between. In the sample above that's `[2012, 2018, 2024, 2030]` versus `[2012 … 2026]`.

**Do I need my own FEC API key?**
No. The Actor ships with its own `api.data.gov` key, so you are not sharing the public `DEMO_KEY` and its 10-request-per-IP budget with every other caller on the internet. You are instead on our key's 60-request budget (both numbers measured off `x-ratelimit-limit` on 2026-10-28), shared across every buyer running this Actor at once — see "FEC API rate limit hit (HTTP 429)" below for what happens if that shared ceiling is hit.

**Is this legal?**
Yes. Federal campaign finance filings are public records that candidates are legally required to disclose, and this reads them from the FEC's own public API. No login, no scraping behind authentication.

**Can I get individual donors' names and addresses?**
Set `searchMode` to `"contributions"` to search individual itemized donor contributions directly (name, employer, occupation, city/state, amount, date, receiving committee) — this is the FEC's Schedule A data, the same public disclosure that fec.gov's own donor search reads from. Full street addresses aren't included, only city/state. Candidates mode still returns candidate-level aggregates only.

**Why does `electionYear` default to the current even year in contributions mode but not candidates mode?**
The FEC's Schedule A endpoint times out on a full-table scan (129,000+ rows even for a single popular employer, across all years) if you don't scope it to a two-year cycle. Candidates mode has no such requirement, so it stays optional there.

**How does watch mode decide what's "new"?** By `committeeId:transactionId` (not the FEC's own `subId` — see "Dedup key change (v0.1.6)" above for why). A baseline of ids you've already been sent is kept in a named key-value store on your own Apify account (`fetchsmith-fec-watch`) — it survives across runs even though the default per-run store does not.

**Why does my watch label never find any new contributions?** First check whether you set `contributionDateTo`. It keeps only transactions on or *before* that date, and ongoing real-world activity is always newer than a bound fixed in the past, so the date window discards every new contribution before watch mode ever looks at it — the run then reports "nothing new" indefinitely. Drop `contributionDateTo` (watch mode already returns only what is new, so an upper bound adds nothing); `contributionDateFrom` is safe to keep. Since build 0.1.58 a watch run in this state warns twice in the log, appends a NOTE to its status message, and sets `watchPastDateBound: true` in `RUN_SUMMARY`. If it is not that, the filtered donors/committees genuinely have not made a new matching transaction since your last run — a quiet watch is the normal, expected result most of the time.

**Can I search by a specific dollar range or date window?** Yes — `minAmount`/`maxAmount` bound the contribution amount (either or both) and `contributionDateFrom`/`contributionDateTo` bound the receipt date (`YYYY-MM-DD`, either or both). Contributions mode only.

**What happens if I typo a date?** The run stops immediately with an error naming the bad value, before any row is fetched or charged. This is deliberate: a date bound that cannot be parsed used to be dropped with a warning, which quietly turned "contributions in June 2024" into "every contribution ever" — a bigger, wrong, fully billable result set that looks normal in the log. Only strict `YYYY-MM-DD` is accepted, and it must be a real calendar date: `2024-02-30`, `2024-13-01`, `06/15/2024` and `2024-6-5` are all rejected rather than guessed at.

**How do I know a run returned everything, without reading the log?** Every run writes a `RUN_SUMMARY` record to its own key-value store — fetch it with `GET https://api.apify.com/v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY` (no webhook needed; it's also sent as `summary` on any `webhookUrl` POST). It carries `declaredMatches` (what the FEC itself says matches your filters, from its own `pagination.count` — `null`, never `0`, if the API never answered with a count, and `declaredMatchesExact` is the FEC's own flag for whether that number is exact), `scanned`, `delivered`, `rowsNotReached`, `pages` and a boolean `complete`. When `complete` is `false`, `incompleteReason` is one of `upstream-error` (the FEC API failed mid-walk — `runError` has the message), `max-results` (your `maxResults` is below the match count — the common, harmless one), `charge-limit` (the run's pay-per-event limit stopped it), `seed-cap` (a watch baseline stopped at the 5,000-row cap) or `watch-page-cap` (a watch scan stopped at the 1,000-page cap). `incompleteDetail` spells out the numbers. A short run still finishes as `SUCCEEDED` — the rows it did return are real and already charged — so this record, plus the run's status message, is how a pipeline tells "20 of 20 matches" apart from "20 of 6,921". `max-results` is only reported when something was demonstrably left behind: a query with exactly `maxResults` matches reports `complete: true`.

**My search genuinely matches nothing — is that an error?** No. A plain (non-watch) search that the FEC confirms has 0 matches for your filters finishes `SUCCEEDED` with a status message naming exactly the filters you applied, e.g. `No contributions matched (donorName="...", electionYear=2024). The FEC confirms 0 results for these filters -- not an error.` (build 0.1.22+). Before that build this case left the default "Succeeded" status in place with no explanation — check `RUN_SUMMARY.declaredMatches` (0, not `null`) to confirm it's a real zero rather than an unanswered count. Try dropping or broadening one filter; several filters ANDed together commonly match nothing even when each is valid on its own. Watch-mode's own "nothing new since last run" and baseline-seeding messages are separate and already covered above.

**My watch label name is long — could it push a status message past 500 characters and lose the baseline-truncation or past-date-bound warning?** No. Apify silently truncates `statusMessage` at 500 characters with no marker at all, and since build 0.1.28 this Actor's four watch-mode status messages reserve room for those two warnings *before* building the rest of the message, so the warning always survives intact — the (less important) descriptive text in front of it is what gets shortened, with a visible ` ...` if it was. The log line for the same run always carries the full, unshortened text either way.

**What happens if a run fails halfway through a watch?** Nothing you already paid for is charged twice. The run still ends `FAILED`, but before it does it saves the baseline including every row it had already delivered and charged for, with `lastRunStatus: "failed-incremental"` — so the next run treats those as already-seen instead of billing you for them again. The one exception is a **baseline** run that fails: a half-written baseline would make the next run an incremental one and charge you for everything the failed seed walk never reached, so no record is saved at all and the run tells you to simply seed again (baseline runs are free). `RUN_SUMMARY.baselineSaved` reports which of the two happened.

**My donor/employer filter is broad — will a watch run scan the whole Schedule A table every time?** It scans until it finds `maxResults` new contributions or exhausts the current match set (capped at 1000 pages, ~100,000 rows, per run — a safety valve, not something a normally-filtered watch should ever hit). A very broad, weakly-filtered watch (e.g. a common surname with no employer/state/amount filter) can page through a lot of already-seen contributions before finding something new; narrow the filters for a faster, cheaper watch.

**I passed a full ZIP+4 in `donorZip` (e.g. `"94043-2080"` or `"940432080"`) to narrow my search — why did I still get thousands of matches?** Because the FEC's own API only ever uses the first 5 digits of this filter, no matter how many you send — this is upstream behaviour, not something this Actor could narrow further even client-side without changing what "matches" means. Verified live and direct against `api.open.fec.gov` (2026-11-16): `contributor_zip=94043`, `contributor_zip=940432080` and `contributor_zip=94043-2080` all returned the identical `pagination.count: 8543` and the identical first rows for `contributor_employer=GOOGLE` — the full 9-digit value and the dashed format are silently truncated to the 5-digit prefix, not rejected and not used to narrow past it. Confirmed the same on this Actor's own platform run: `donorZip:"94043"` and `donorZip:"940432080"` (both with `donorEmployer:"GOOGLE", electionYear:2024`) each declared **8,543 matches** and returned byte-identical rows. If you need a specific ZIP+4, filter the delivered rows' `contributorZip` field yourself after fetching — don't rely on the input to do it, and don't set a low `maxResults` expecting the +4 suffix to have already narrowed things down for you.

**Could a dropped filter name silently turn my filtered search into the entire FEC dataset — and bill me for it?** Not without stopping the run first. OpenFEC fails *closed* on a filter value it doesn't recognise but fails *open* on a filter **name** it doesn't recognise: the parameter is silently ignored and the same HTTP 200 comes back carrying the unfiltered result set. Measured live (2026-12-05): `office=P` → 7,006 matches, the one-letter typo `ofice=P` → 54,906, a 7.8x widening with no error anywhere — the registry grows daily, so the exact counts drift, but the fail-open gap stays large. So before fetching a single billable page, every run sends one canary probe per filter name it's about to use — a value guaranteed to match nothing for search filters, or guaranteed to be rejected for the fields OpenFEC format-validates (`committee_id`, `candidate_id`, amounts, `office`) — and aborts naming the parameter if a probe doesn't behave as expected, instead of silently delivering and charging for an unfiltered result set.

## Notes
Only public data from the FEC's own public disclosure API. Issues or feature requests: support@fetchsmith.com. Also available as a hosted API at https://fetchsmith.com

## Related guides
- [A committee's FEC candidate_ids field says "plural" 430 times — and 426 of those are one person, not a joint fundraiser](https://fetchsmith.com/blog/fec-committee-candidate-ids-plural-is-not-joint-fundraising) — the full measurement and the Durbin/Bean disbursement near-miss behind this Actor's v0.1.71 fix.
- [The filter that isn't there: three government APIs return the whole index when a filter name is dropped](https://fetchsmith.com/blog/government-apis-fail-open-on-a-dropped-filter-name) — `office=P` (6,921 matches) vs the typo `ofice=P` (54,581, 7.9x), measured live on OpenFEC's own `/candidates/` endpoint.
- [FEC Campaign Finance JSON API — what the DEMO_KEY actually lets you do](https://fetchsmith.com/blog/fec-campaign-finance-json-api-demo-key)
- [The FEC's donor-search API accepts a page number — and silently ignores it on three of four endpoints](https://fetchsmith.com/blog/fec-schedule-a-page-parameter-ignored) — `schedule_a`/`schedule_b`/`schedule_e` all no-op on `page`; only the `last_indexes` keyset cursor actually advances.
- [We nearly charged our own buyers twice for rows they'd already paid for](https://fetchsmith.com/blog/watch-baseline-eviction-rebilling) — a capped watch-mode baseline can silently evict old-but-current ids on a high-volume run, re-delivering (and re-billing) rows already paid for.
- [All FetchSmith tools](https://fetchsmith.com/tools)
- [Eight ways an "only new since last run" watch mode silently stops working](https://fetchsmith.com/blog/incremental-api-watch-mode-four-traps) — the fleet-wide survey of watch-mode failure shapes across all nineteen incremental Actors, this one included.
- [A rival's price was nested two dicts deep — and the obvious min() read 20 competitors as free](https://fetchsmith.com/blog/apify-tiered-pricing-nested-dict-reads-as-free) — the Apify Store API pricing-parser bug behind this Actor's own competitor-pricing sections.

## Source code
https://github.com/Fetchsmith/fetchsmith/tree/main/actors/fec-campaign-finance-scraper
