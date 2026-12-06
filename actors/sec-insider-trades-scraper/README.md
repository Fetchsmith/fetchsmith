# SEC Insider Trading Scraper — Form 4 insider trades, buys & sells as flat rows

Reads **SEC EDGAR ownership filings (Forms 3, 4 and 5)** straight from the SEC's own keyless
endpoints and returns **one flat row per reported transaction** — not one row per filing, and not
a PDF link you still have to parse.

Give it tickers (`AAPL`, `NVDA`) or raw CIK numbers. Tickers are resolved against SEC's official
`company_tickers.json` map, so an unlisted ticker is skipped with a warning instead of silently
returning nothing.

In short: an insider trading API over Form 4 data, callable from Apify without hosting an EDGAR
parser yourself.

## Why this one

- **Parsed transactions, not filing lists.** Most EDGAR Actors hand you an index of 10-K/10-Q/8-K
  filings. This one opens the raw ownership XML behind each Form 4 and pulls out the trade:
  who, what role, which code, how many shares, at what price, how many held afterwards.
- **`transactionCode` is decoded.** `S` → `Open-market sale`, `F` → `Shares withheld for taxes`,
  `M` → `Option exercise/conversion`, and so on for all 20 SEC-defined codes, including the rare
  `O` (out-of-the-money option exercise, seen a handful of times per quarter across all filers)
  and `V` (voluntarily reported early). The distinction matters: a
  large `F` or `M` row is routine compensation mechanics, not a bearish signal, and treating
  every disposition as "insider selling" is the single most common mistake in this dataset.
- **`transactionValueUsd` is signed and pre-computed** — negative on a disposition, positive on
  an acquisition — so you can sum a column without re-deriving the sign from
  `acquiredOrDisposed`.
- **Rule 10b5-1 flag and footnotes are carried through**, which is how you tell a pre-scheduled
  plan sale from a discretionary one.
- **No personal addresses.** The ownership XML contains the reporting person's street address.
  This Actor deliberately never emits it. Names, CIKs, roles and officer titles are the public
  corporate disclosure; the address block is personal data and is not part of this product.
- **The filters run before billing.** `transactionCodes`, `minTransactionValue` and `insiderRoles`
  are applied to each parsed row *before* it is pushed or charged, so "only open-market buys over
  $250k by an officer" costs you those rows and nothing else.
- **No API key, no start fee, HTTP only** (no headless browser), pay only per transaction row.

## Who uses this

- **Quant and systematic research desks** separating real trading from compensation mechanics before anything reaches a model: `transactionCodes: ["P", "S"]` keeps open-market buys and sells only, and `transactionValueUsd` is already signed, so a position change is a `SUM()` over one column rather than a re-derivation from `acquiredOrDisposed`.
- **Financial newsletters and market-data journalists** surfacing the handful of trades worth writing about: `minTransactionValue` plus `insiderRoles: ["officer"]` narrows a noisy feed to large officer trades *before* billing, and `rule10b5_1Plan` is what tells a pre-scheduled plan sale apart from a discretionary one — the distinction most coverage gets wrong.
- **Issuer-side compliance and Section 16 teams** reconciling what was actually filed on their behalf, including the corrections: select `4/A` alongside `4` in `formTypes` and both the original and the amending row come back, linked by `supersedesAccessionNumber`/`amendedByAccessionNumber`, which is the audit trail a filing-index feed cannot give you.
- **Corporate-governance and proxy analysts** needing a board's starting positions, not just its trades: `formTypes: ["3"]` with `includeHoldings: true` returns each insider's held position (`rowType: "holding"`, position in `sharesOwnedAfter`, vesting terms in `footnotes`) instead of the zero rows a Form-3 run otherwise produces.
- **Fintech and dashboard builders** who want Form 4 as flat rows over HTTP with no EDGAR parser, no API key and no headless browser to host — `ticker` is resolved against SEC's own `company_tickers.json`, so a bad symbol is warned about rather than silently returning nothing.

## Input

Every field is optional. With an empty input you get the 100 most recent Form 4 transaction rows
for Apple, NVIDIA and JPMorgan.

| Field | Type | Default | Description |
|---|---|---|---|
| `issuers` | array | `["AAPL","NVDA","JPM"]` | Ticker symbols (`AAPL`, `NVDA`) or raw CIK numbers (`320193`). Resolved against SEC's own `company_tickers.json`, so a ticker SEC does not list is skipped **with a warning** rather than silently returning nothing. |
| `formTypes` | array | `["4"]` | Any of `3`, `4`, `5`, `3/A`, `4/A`, `5/A`. Form 4 is the trade signal (reported within 2 business days); Form 5 is an annual catch-up and does carry real transactions; **Form 3 contains no transaction at all**, so selecting it alone returns zero rows unless `includeHoldings` is on (the run warns if you do). The `/A` forms are SEC's separate **amendment** form types — select `4/A` alongside `4` to get corrections; see "Amendments" below. |
| `sinceDate` | string | `""` (no lower bound) | Earliest filing date, **strict zero-padded `YYYY-MM-DD`**. SEC's index is newest-first, so this stops paging as soon as it passes the date. Anything else (`2026-1-5`, `2026/01/05`, `01-05-2026`) is **ignored** and the run comes back unbounded — the input schema has no `pattern`, so the platform cannot reject it for you. When that happens the run says so in its **status message** and in `RUN_SUMMARY.ignoredInputs`, on every run shape including a clean one (see FAQ). |
| `maxFilingsPerIssuer` | integer | `20` (max 200) | How many matching ownership filings to open per company. One filing usually yields 1–4 transaction rows. Caps **filings fetched, not rows kept** — a strict filter below can exhaust this budget long before `maxResults`, and the run log says so when it does. |
| `includeDerivative` | boolean | `true` | Derivative rows are options, RSUs and convertibles (with exercise price, expiration, underlying share count). Turn off for non-derivative common-stock rows only — but note `E`, `H` and `K` cannot match anything in `transactionCodes` with this off, so the run warns and names them (`C`, `X` and `O` are **not** in that set: measured 2026-12-05, they appear on non-derivative rows too). |
| `includeHoldings` | boolean | `false` | Also return positions the insider *holds* rather than traded, as rows with `rowType: "holding"` (`transactionDate`/`transactionCode`/`shares`/`pricePerShare` null, position in `sharesOwnedAfter`). Off by default so an existing Form 4 caller's row count — and bill — does not change. See "Holdings rows" below. |
| `transactionCodes` | array | `[]` (all) | Keep only these SEC transaction codes; all 20 official codes are selectable. `["P","S"]` gives open-market buys and sells only. Holding rows carry no code, so this filter always excludes them. `K` (equity swap) and `V` (voluntarily reported early) are valid but essentially unused in practice — see FAQ. |
| `minTransactionValue` | integer | `0` (off) | USD floor compared on the **absolute** value, so a $2M sale clears a `500000` floor exactly like a $2M purchase. Rows with no reportable value (holdings, and grants filed with no price) cannot be shown to clear it and are excluded. |
| `insiderRoles` | array | `[]` (all) | Any of `officer`, `director`, `tenPercentOwner`, `other`. Matched against **every** reporting owner on the filing, including joint-filing co-filers — not just the first. |
| `maxResults` | integer | `100` (max 5000) | Hard cap on transaction rows returned, and therefore on what you are charged. |

`transactionCodes`, `minTransactionValue` and `insiderRoles` are combined with AND and applied to
each parsed row **before it is pushed or charged** — see "Narrowing the feed" below for the live
measurements behind them.

### Example

```json
{
  "issuers": ["AAPL", "MSFT"],
  "formTypes": ["4"],
  "sinceDate": "2026-09-01",
  "transactionCodes": ["P", "S"],
  "minTransactionValue": 250000,
  "insiderRoles": ["officer"],
  "maxFilingsPerIssuer": 50,
  "maxResults": 500
}
```

Only open-market buys and sells over $250k, by an officer, filed since 1 September 2026.

## Output fields

`id`, `rowType`, `accessionNumber`, `formType`, `isAmendment`, `amendsOriginalFilingDate`,
`supersedesAccessionNumber`, `supersedesCandidateAccessions`, `amendedByAccessionNumber`,
`filingDate`, `periodOfReport`, `issuerName`, `issuerCik`,
`ticker`, `insiderName`, `insiderCik`, `isDirector`, `isOfficer`, `isTenPercentOwner`, `isOther`,
`officerTitle`, `coFilers`, `derivative`, `securityTitle`, `transactionDate`, `transactionCode`,
`transactionCodeMeaning`, `acquiredOrDisposed`, `shares`, `pricePerShare`, `transactionValueUsd`,
`sharesOwnedAfter`, `directOrIndirect`, `indirectOwnershipNature`, `exercisePrice`,
`expirationDate`, `underlyingSecurityTitle`, `underlyingShares`, `rule10b5_1Plan`, `footnotes`,
`filingUrl`, `url`.

Derivative rows (options, RSUs, convertibles) carry `underlyingSecurityTitle` and
`underlyingShares`; non-derivative common-stock rows leave them `null`. Set
`includeDerivative: false` to get common stock only.

**`exercisePrice` and `expirationDate` need `includeHoldings: true` on most issuers, and this is
the one default that surprises buyers** (measured 2026-10-18). Only an actual *option* has a
strike and an expiry. At large caps the derivative rows in a Form 4's *transaction* table are
overwhelmingly RSU/DSU vesting (`securityTitle` "Restricted Stock Unit"/"Deferred Stock Units"),
which genuinely have neither — so both fields are correctly `null` there, and a default run on
AAPL/NVDA/ORCL/MNST returns **0 rows with an exercise price** even though nothing is broken. The
options are reported in the *holdings* table, which `includeHoldings` (default `false`) skips.
Turn it on and they fill: Monster Beverage (`formTypes: ["4"]`, `includeHoldings: true`, 30
filings) returned 60 rows of which **27 carried both fields** — all `rowType: "holding"`,
`securityTitle` "Employee Stock Option (right to buy)", e.g. a $11.57 strike expiring
2027-03-14, matching the figures in the filing's raw XML exactly. Note `underlyingShares` can
still be `null` on such a row when the filer reports the share count only as a footnote
reference; the text is then in `footnotes`.

So: for **strike/expiry data, always set `includeHoldings: true`**. For trade signals alone, the
default is right and cheaper.

### Amendments (`4/A`) and which filing they replace

SEC does not flag a corrected filing — it publishes the correction as a **separate form type**
(`4/A`), so a feed that only asks for `4` silently never sees it. Select `4/A` in `formTypes`
(alongside `4`) to get them. Amendments are real: of the seven large-cap issuers we sampled, six
had at least one, and the two we read in full corrected a post-transaction share count and a Rule
10b5-1 plan date respectively — numbers this Actor otherwise reports as fact.

EDGAR's amendment XML names only the **date** the original was filed
(`dateOfOriginalSubmission`), never its accession number, so linking the two is an inference this
Actor makes for you from the issuer's own filing index — at no extra request cost:

| Field | Meaning |
| --- | --- |
| `isAmendment` | `true` on `3/A`/`4/A`/`5/A` rows. |
| `amendsOriginalFilingDate` | EDGAR's `dateOfOriginalSubmission` — the **filing date** of the original, which is normally later than `periodOfReport`. Never compare it against `periodOfReport`. |
| `supersedesAccessionNumber` | The original's accession, filled **only when the match is unambiguous** (exactly one filing of that form by that issuer on that date). `null` otherwise — `null` means "could not tell", not "no original exists". |
| `supersedesCandidateAccessions` | Every filing that could be the original, so you can check them yourself when the match is ambiguous. Empty on non-amendment rows. |
| `amendedByAccessionNumber` | Set on an **original** row when an amendment for the same issuer, insider and period also appeared in this run. |

Nothing is dropped: when you select both `4` and `4/A` you get the original rows *and* the
correcting rows, with the originals tagged — an audit trail needs both the wrong number and the
fix, so we never silently replace one with the other.

**Worked examples, both live-verified.** Apple's `0000320193-22-000078` (a `4/A` filed 2022-08-22,
period 2022-08-17) reports its original as filed 2022-08-19; Apple filed exactly one Form 4 that
day, so `supersedesAccessionNumber` resolves cleanly to `0000320193-22-000076` — same insider
(Luca Maestri), same period. Tesla's `0000899243-22-021041` (a `4/A` filed 2022-06-03) reports its
original as filed 2022-05-04, but Tesla filed **three** Form 4s that day, so
`supersedesAccessionNumber` is `null` and all three appear in `supersedesCandidateAccessions`.

**The one limit worth knowing**, because it is a property of EDGAR and not something any Actor can
engineer around: the same insider can file two Form 4s on one day for one period. Robyn Denholm
filed both `0000899243-22-016670` and `-016671` for period 2022-05-02, and since EDGAR publishes
no superseded-accession pointer anywhere, `amendedByAccessionNumber` will mark **both** of those
originals. Read that field as "a correction touching this issuer/insider/period exists" rather
than "this exact row was restated", and use `filingUrl` to confirm which one moved.

### Holdings rows (`includeHoldings`, off by default)

A Form 3 — and the holdings section of a Form 4/5 — reports a position the insider *holds*, not a
trade, and SEC files those in separate `<nonDerivativeHolding>`/`<derivativeHolding>` elements. With
`includeHoldings` off (the default) they are skipped, which means **a Form-3-only run returns zero
rows**; the Actor now warns about exactly that at the top of the run instead of leaving you to guess.

Set `includeHoldings: true` to get them as extra rows with `rowType: "holding"` (transaction rows are
`rowType: "transaction"`). On a holding row `transactionDate`, `transactionCode`,
`transactionCodeMeaning`, `acquiredOrDisposed`, `shares`, `pricePerShare` and `transactionValueUsd`
are `null` — there is no trade to report — and the position is in `sharesOwnedAfter` for common stock
or in `underlyingShares` for a derivative holding such as an RSU award (measured on Apple's
September 2026 Form 3s: 1 non-derivative + 7 derivative holding rows per filing, each with the full
vesting schedule in `footnotes`). It is opt-in so that an existing Form 4 caller's row count — and
therefore their bill — does not change.

### Narrowing the feed (`transactionCodes`, `minTransactionValue`, `insiderRoles`)

Most of a Form 4 feed is compensation plumbing rather than trading: across 8 consecutive Apple
Form 4s (17 rows, measured 2026-10-01) the mix was 12 `A` grants, 2 `S` open-market sales, 2 `M`
option exercises and 1 `F` tax withholding. If you only want the sales, three optional filters cut
the feed down **before anything is pushed or charged**:

- **`transactionCodes`** — e.g. `["P", "S"]` for open-market buys and sells only. All 20 SEC codes
  are selectable from the dropdown; the platform rejects anything else before the run starts.
  One interaction worth knowing: `E`, `H` and `K` cannot produce a row with
  `includeDerivative` turned **off** — `E` and `H` because SEC reports them only on derivative
  rows (measured 2026-12-05: 0 non-derivative rows in both 2026-Q2 and 2026-Q3), `K` because it
  is unused in filing practice everywhere (see the `K`/`V` FAQ below). The run logs a warning
  naming those codes, and (verified live, 2026-10-13) the zero-row remedy correctly skips its
  usual "raise `maxFilingsPerIssuer`/widen `sinceDate`" advice in this case — no amount of
  widening either one can produce a match here. **`C`, `X` and `O` are deliberately not in that
  set**, though they are commonly described as derivative-only: measured against SEC's own
  quarterly Form 345 datasets they are reported on non-derivative rows too, `C` slightly more
  often there than on derivative rows (2026-Q3: `C` 903 non-derivative / 854 derivative, `X`
  56/88, `O` 1/0; 2026-Q2: `C` 880/1,083, `X` 109/114, `O` 3/3). Selecting them with
  `includeDerivative` off is a narrower query, not a dead one.
- **`minTransactionValue`** — a USD floor compared on the **absolute** value, so a $2M sale
  (`transactionValueUsd: -2000000`) passes a `500000` floor exactly like a $2M purchase. Rows with
  no reportable value — holdings, and grants filed with no price — cannot be shown to clear the
  floor and are excluded.
- **`insiderRoles`** — any of `officer`, `director`, `tenPercentOwner`, `other`. Matched against
  **every** reporting owner on the filing, not just the first: the first owner's flags are on the
  row itself, and on a joint filing each co-filer's own flags are inside `coFilers` (see below), so
  a row is kept if ANY reporting owner on it holds a requested role. (Fixed cycle 1927 — previously
  only the first owner was checked, which silently dropped a joint filing whose role-holding owner
  was listed second. This is genuinely rare: checked against the full EDGAR daily index on two
  different trading days, 2026-10-16 (450 Form 4s, 6 joint filings) and 2026-10-14 (296 Form 4s, 22
  joint filings — a day with several large Blackstone/Silver Lake multi-entity filings, so the
  *joint-filing* rate itself swings a lot day to day and isn't worth quoting as a stable number).
  Of those 28 joint filings combined, only **1** actually had a non-first owner holding a role the
  first owner lacked — issuer AACP, accession `0001213900-26-110405` — the rest were either
  uniform-flag control chains (a fund + its holding company + its GP, all flagged identically) or
  had the *individual* filed first with the fuller flag set and their holding entities trailing
  with a subset, which the old first-owner-only code already handled correctly. So the fix closes
  a real but low-frequency gap — roughly 1 affected filing per few hundred Form 4s — rather than a
  frequent one.)

The filters are combined with AND, and they narrow **rows**, not filings: `maxFilingsPerIssuer`
still decides how far back the run looks, so a strict filter can return few rows from a filer who
simply made no matching trades recently. The run log prints how many rows each run dropped, and
says so explicitly when the filters removed everything.

### Sample row

```json
{
  "id": "0001140361-26-037020-n0",
  "accessionNumber": "0001140361-26-037020",
  "formType": "4",
  "filingDate": "2026-09-17",
  "periodOfReport": "2026-09-15",
  "issuerName": "Apple Inc.",
  "ticker": "AAPL",
  "insiderName": "Newstead Jennifer",
  "isOfficer": true,
  "officerTitle": "SVP, GC and Government Affairs",
  "derivative": false,
  "securityTitle": "Common Stock",
  "transactionDate": "2026-09-15",
  "transactionCode": "S",
  "transactionCodeMeaning": "Open-market sale",
  "acquiredOrDisposed": "D",
  "shares": 1438,
  "pricePerShare": 330.19,
  "transactionValueUsd": -474813.22,
  "sharesOwnedAfter": 32914,
  "rule10b5_1Plan": true,
  "footnotes": "This transaction was made pursuant to a Rule 10b5-1 trading plan adopted by the reporting person on May 5, 2026."
}
```

## Pricing

`result` — **$0.0018 per returned transaction row, no Actor-start fee.**

Among listings that specialize in parsed insider-trading output, `ryanclinton` (62 users, `ryanclinton/sec-insider-trading`) remains the biggest, charging $0.002 per trade plus a small Actor-start fee — we're ~10% cheaper per row with no start fee at all. Their listing markets "behavioural insider-trading signal classification" (cluster-buy/regime-shift detection) over a 140+ field output schema; the extra fields we sampled at launch (cycle 810) read as speculative/AI-generated Store-listing padding (`signalGenome`, `manipulationResistance`, `institutionalNarrative`) rather than values a buyer could actually trust, so we did not copy them. This Actor instead differentiates on data fidelity: all 20 SEC transaction codes decoded (not just the common ones), a signed pre-computed USD value, the 10b5-1 plan flag normalized across its four real on-the-wire spellings (measured across 210 filings — see Related guides), and `sinceDate` that follows EDGAR's older paginated filing index instead of stopping at the ~12-month inlined window every other Actor in this niche appears to read from. Re-verified against their live pricing and stats 2026-11-09 — 62 users (up from 52 at the last reading) at $0.002 per trade plus a $0.00005 Actor-start fee, price unchanged since cycle 810's original audit.

**By raw user count, several generic multi-filing-type EDGAR scrapers are now bigger than any insider-trading specialist, including `ryanclinton`** — a 97-match, 7-term Store sweep, checked live 2026-10-03 (promoted into `bin/niche-size`'s `TERM_VARIANTS` this cycle; the single-term auto-sweep had returned only 15), surfaced them. `constant_quadruped/sec-edgar-filings-scraper` (119 users, 17 new in the last 30 days — re-verified live 2026-11-09, still the fastest-growing listing named in this entire comparison) is on Apify's **FREE pricing model ($0/row)** and lists "insider trades" among 100+ fields across 10-K/10-Q/8-K/Form 4 filings; `constructive_calm/sec-edgar-scraper` (grew 80 -> 92 users by a live re-read 2026-12-06) charges $0.0004 per **filing** fetched (10-K, 8-K, Form 4, 13F, etc. all the same price) plus a $0.01 start fee. Neither beats us on an apples-to-apples basis: both charge **per filing fetched, not per transaction parsed** — exactly the baseline this README's first "Why this one" bullet already describes, now named and priced. Stated as a **break-even ratio** rather than a single converted figure (re-verified live 2026-10-07: $0.0004 flat on its primary `filing-fetched` event, no tiers, 0 drift), `constructive_calm`'s $0.0004/filing beats our $0.0018/transaction once a filing carries more than **0.22** transactions — a break-even *below* 1.0, so on the per-row rate alone it is cheaper per transaction-equivalent at any filing density, not just for multi-transaction filers like Apple. Its **$0.01 Actor-start fee** is the real offset: a run costs $0.01 + $0.0004/filing against our $0.0018/transaction with no start fee, so for a single-transaction issuer we are cheaper on any run returning fewer than **~8** rows, and it only pulls ahead on larger batches. Neither decodes transaction codes, signs the USD value, or normalizes the 10b5-1 flag, and a buyer still has to parse the raw filing index or XML themselves to get a trade out of it. `constant_quadruped`'s $0 is unbeatable on sticker price regardless. Two more of the same class, dearer than us either way: `benthepythondev/sec-edgar-filings-intelligence` (20 users, $0.029 FREE → $0.0203 Diamond per filing row plus AI scoring) and `crawlerbros/sec-edgar-scraper` (**delisted — the Apify API returned 404 for this Actor on 2026-11-07**; was $0.005 start + $0.002 FREE → $0.001 Diamond per filing row — a *different* listing from the already-named `crawlerbros/open-insider-scraper`, also delisted, below).

Against the Form 4 niche's **established, non-tiered** specialists this is still the cheapest per-row listing by a wide margin, re-verified live 2026-11-19 against each rival's current pricing record — one real drift since the 2026-10-02 reading, flagged below (for the tiered and parity-priced specialists that do match or beat it, see the two paragraphs below): `scrapemint/sec-form4-insider-tracker` charges $0.025 per filing row (unchanged, 18 users), `scrapers_lat/sec-form4-insider-trades-scraper` $0.012 down to $0.0102 on the higher plans (unchanged, 2 users), and `parseforge/sec-form4-scraper` $0.04999 down to $0.03749 at Gold, now down to $0.029992 at Platinum/Diamond (unchanged ladder) — but its **$0.005 Actor-start fee was dropped on 2026-10-27**, so a parseforge run is now that much cheaper flat-rate while its per-row price is untouched — still 6x to 28x this Actor's $0.0018. The honest comparison is on filters rather than price: `scrapemint` is the one competitor with a comparable, non-speculative feature list, and the code / minimum-value / role filters above exist because it had them and this Actor did not.

**What we do not claim:** a Store sweep checked live 2026-10-02 (2 search terms, 20 live listings priced) found `jweninger16/insider-trading-monitor` on Apify's **FREE pricing model — $0/row at any volume**, genuinely cheaper than this Actor at every row count. Its own listing describes structured per-trade output (who traded, shares, price, post-trade position) comparable in shape to this Actor's, so it is a real rival, not a shallow clone — inspected directly via its public `/v2/acts/jweninger16~insider-trading-monitor` record (checked live 2026-10-26): its readme summary lists transaction type only as human labels ("purchase, sale, option exercise, grant, gift, etc."), with no claim of decoding all 20 raw SEC transaction codes; it describes a "computed transaction dollar value" with no claim that it is signed (positive for buys, negative for sells); and it never mentions a 10b5-1 plan flag at all. So on all three of this Actor's stated fidelity differentiators, `jweninger16` either doesn't claim the feature or claims a visibly shallower version of it. It also looks currently unreliable, which matters more than any field-list gap for a buyer deciding whether "free" is actually usable: its own `publicActorRunStats30Days` shows 3 runs in the last 30 days, **0 succeeded, 3 FAILED** (checked live 2026-10-26, `totalRuns`=57 lifetime vs 5 users total). No per-row price can beat $0; the differentiator here stays data fidelity (code decoding, signed value, normalized plan flag, EDGAR pagination past the ~12-month inlined window) plus — unlike `jweninger16` right now — runs that actually succeed. Also newly priced and disclosed for completeness, all dearer than us: `entrepreneurial_lens_ehi/openinsider-scraper` (**delisted — the Apify API returned 404 for this Actor on 2026-11-07**; was tiered $0.0038 FREE down to $0.00171 GOLD+ — undercut us only from GOLD+ and up, but scraped openinsider.com's own generic Title/Url/Description fields rather than parsed EDGAR XML, so it was a narrower/shallower product despite the lower per-row ceiling), its dearer sibling-category listing `crawlerbros/open-insider-scraper` (**delisted — the Apify API returned 404 for this Actor on 2026-11-07**; same openinsider.com source, was $0.005 start + tiered $0.005 FREE down to $0.003 GOLD+ — dearer than us and than `entrepreneurial_lens_ehi` at every tier while both were live), `pink_comic/sec-insider-trading-tracker` ($0.002/row), `bb-tradetec/sec-form4-transaction-normalizer` ($0.002/row), `great_pistachio/sec-filings-monitor` ($0.01/row), `gochujang/insider-trading-tracker` ($0.002/row), `straightforward_hydra/sec-form4-insider-trading-monitor` ($0.005/row), `neuton/sec-form4-insider-transactions-scraper` ($0.004/row), `nexgendata/sec-edgar-filings-api` (re-verified 2026-10-03; its own marketing covers "Form 4 insider trades, 8-K, 13F... and 20+ more" but the live pricing's only charge event is literally named `form-d-filing` at $0.05, so Form D is what you're actually billed under regardless of which filing type you pick), `andrew_avina/sec-insider-mcp` ($0.003/row). None of these beat our price; only `jweninger16` and `entrepreneurial_lens_ehi` (partially) do.

A 7-term niche sweep checked live 2026-10-03, re-verified live 2026-11-19, also surfaced `saswave/advanced-finviz-scraper` ($0.001/row flat plus a negligible $0.00005 Actor-start fee that appeared since the last check — still genuinely cheaper than us) for the first time, now 18 users (up from the original reading). It is not a competing product: it is a general Finviz.com page scraper ("collect data from public listed companies... for easier analysis and insider trade / news monitoring") where insider-trade data is one scrapeable Finviz page among several, sourced from Finviz's own secondary display rather than parsed EDGAR XML — no transaction-code decoding, no signed USD value, no 10b5-1 flag. Noted for completeness, not folded into the "beats us on price" list above since it is not a Form-4 specialist.

**Three Form-4 specialists that match or beat our per-row price, all checked live 2026-10-04** (a re-run of the 7-term sweep now returns 100 matches; these three sat below the top-10-by-users cut that earlier audits stopped at, which is why they are named here for the first time). `kenshinsee/sec-form4-recent-updates-scraper` and `kenshinsee/sec-form4-company-history-scraper` are both **tiered**: $0.002/result on the Free plan, $0.0018 on Bronze — level with us — then **$0.0015 on Silver and $0.0012 on Gold/Platinum/Diamond, genuinely cheaper than our flat $0.0018 for any buyer on Silver or above**. They are real EDGAR Form 4 parsers, not aggregator wrappers, and between them cover the same two access patterns we do (a recent-filings feed and a per-company history by CIK/ticker); their listings advertise CIK, shares, price and the P/S/M transaction codes, i.e. the three common codes rather than all 20, and neither advertises a signed USD transaction value, a normalized 10b5-1 flag, or filing coverage past EDGAR's ~12-month inlined window. `parsebird/sec-insider-scraper` charges **$0.0018 per insider transaction — exactly our price** — plus a $0.00005 Actor-start fee, so it is a hair dearer per run and identical per row; its own listing says it sources from **Dataroma**, a third-party aggregator of Form 4 data, rather than from the SEC filings themselves, so its coverage and latency are bounded by Dataroma's rather than EDGAR's. Our case against all three is fidelity and coverage, not sticker price: all 20 transaction codes decoded, a signed `transactionValueUsd`, the 10b5-1 flag normalized across its four on-the-wire spellings, and `sinceDate` following EDGAR's paginated filing index.

A fourth, found live 2026-11-20 (2 users): `locaihost/sec-edgar` bundles XBRL fundamentals, 10-K/10-Q/8-K filings and Form 4 insider trades under one generic `record` event ("one fundamentals period, filing or insider trade returned to your dataset"), tiered **$0.002 Free/Bronze → $0.0015 Silver → $0.0011 Gold/Platinum/Diamond** — *dearer* than our flat $0.0018 on Free/Bronze, but genuinely cheaper from Silver up (17% at Silver, 39% at Gold+), the same partial-undercut shape as `kenshinsee` above. Unlike `kenshinsee`/`parsebird`, it is not a Form-4 specialist — insider trades are one of three bundled data types behind the same per-record price — and its own listing makes no claim of decoding transaction codes beyond the raw filing, a signed USD value, or 10b5-1 normalization, so the fidelity gap argued above against the rest of the niche applies here too.

**A full-list niche re-sweep (104 matched, up from 100, originally checked live 2026-10-05, re-verified live 2026-11-27 with one drift) found no new undercutter** — the niche's growth since the last full sweep is all 1-3-user churn, every one of it dearer than our flat $0.0018/row. Six more newly-named rivals, all in scope and all dearer: `toolstem/toolstem-sec-mcp-server` (MCP tool-call pricing, unchanged — $0.05/call for its Tier-2 insider-signal/institutional-signal tools specifically, against a cheaper $0.005 Tier-1 tool and a dearer $0.5 Tier-3 tool in the same listing), `datasignalslab/sec-form4-insider-buying-clusters` (unchanged — $0.02 per one-time cluster-signal event rather than a per-row charge), `george.the.developer/sec-edgar-filing-extractor` (**drift: now tiered, not flat** — $0.005 FREE/BRONZE → $0.0045 SILVER → $0.004 GOLD+ per filing extracted, not per transaction; still dearer than us at every tier), `khadinakbar/sec-edgar-all-in-one-scraper` (unchanged — $0.005/result flat across nine generic EDGAR modes), `seibs.co/sec-edgar-intel` (unchanged — $0.005/filing record plus a $0.01 enrichment charge for Form 4 pattern detection) and `alizarin_refrigerator-owner/sec-edgar-api---company-filings-financial-data` (unchanged — $0.01/call plus a $0.1 Actor-start fee). Three more checked and ruled out of scope rather than priced: `ryanclinton/company-due-diligence-report` and `pink_comic/sec-edgar-company-filings` (both KYB/company-diligence products with insider trades as one minor field, not Form 4 specialists) and `jenko_systems/cvm-insider-358` (Brazil's CVM Form 358 — a different country's regulator, not SEC EDGAR).

**A full-cohort sweep of the remaining unnamed niche tail (77 listings, checked live 2026-10-06 — niche-unnamed now matches 108, 33 already named).** The ≥3-user cut cleared only `xtracto/tipranks-stock-signals` ($0.005 start + tiered $0.005→$0.002 per bundled stock-level result covering TipRanks' Smart Score, analyst consensus and sentiment with insider trades as one minor field — dearer than us and a different unit), so per the standing full-cohort rule all 77 were live-priced regardless of user count. **Five genuine new per-transaction undercutters, all small (0-2 users):** `steadydata/sec-insider-trading` (tiered $0.001 FREE → $0.00065 Gold+, no start fee, its own listing says "pay per transaction" — the closest feature match found yet, advertising role/title, transaction code, shares, price, value, shares-owned-after, derivative and 10b5-1 flags, i.e. nearly our own differentiator list, though not confirmed to decode all 20 codes or normalize the flag's four spellings); `gochujang/sec-insider-trading` ($0.00005 start + $0.001 per `insider-trade-tracked` — 44% cheaper); `jungle_synthesizer/sec-insider-trading-crawler` ($0.001 per `data-record` but a **$0.10 one-time Actor-start fee** — cheaper per row, dearer on a small run); `fetch_cat/sec-form-4-insider-trades-scraper` ($0.005 start + tiered $0.000575 FREE → $0.00014 Diamond per "insider trade row" — the cheapest per-row ceiling found in this niche to date); `supermiojo/insider-trading-monitor` (2 runs/30d, $0.0001 start + $0.0015/item). None of the five have been checked for transaction-code coverage, signed USD values, or 10b5-1 normalization beyond what their own listing claims.

Two more are unbeatable on sticker price ($0) but out of scope the same way `jweninger16` already is above: `constant_quadruped/sec-insider-trading-monitor` (FREE pricing model — a *different* Actor from the already-named, now-119-user `constant_quadruped/sec-edgar-filings-scraper` sibling, same owner) and `canadesk/sec-edgar-fast` (FREE, but a generic multi-filing financial scraper where Form 4 XML parsing is one feature among XBRL financials and 10-K chapter extraction).

Three more charge **per filing, not per transaction** — the same baseline distinction already drawn against `constant_quadruped`/`constructive_calm` above — and a buyer still gets one row per filing, not per trade. Each is quoted below as a **break-even ratio** (its per-filing rate ÷ our $0.0018/transaction = the transactions-per-filing a buyer needs before it is the cheaper option) rather than as a figure converted at Apple's Apple-specific ~2.1 ratio; all three rates re-verified live 2026-11-27, one drift (`mikee368`). `mikee368/sec-edgar-filings-watch` (**drift: now tiered, was flat** — $0.001 FREE → $0.00095 BRONZE → $0.0009 SILVER → $0.00085 GOLD/PLATINUM/DIAMOND per filing, no start fee — break-even **0.56** at FREE down to **0.47** at GOLD+, does parse owner/role/code/shares/price/holdings-after), `getascraper/sec-form4-insider-monitor` (unchanged — $0.00005 start + tiered $0.00175 FREE → $0.0016 BRONZE → $0.00146 SILVER → $0.00131 GOLD/PLATINUM/DIAMOND per "Form 4 filing with transactions" — break-even **0.97** at FREE down to **0.73** at GOLD+; part of a marketed four-signal suite bundling Congress-trade and short-interest data, not an insider-trading specialist) and `mina_safwat/sec-filings-scraper` (unchanged — $0.00005 start + $0.001/filing row across 10-K/10-Q/8-K/Form 4 generically, same class as `constant_quadruped` — break-even **0.56**). Every one of those break-evens sits below 1.0, so unlike the per-filing rivals in the break-even paragraph further down, these three stay cheaper per transaction-equivalent even for the single-transaction issuers that ratio measurement found to be common — our case against them is one row per filing versus one per decoded trade, not price.

Two have a **different output granularity entirely** and are excluded from the price comparison, not just dearer: `johnveds15/sec-form4-insider-clusters` ($0.0004/cluster) returns one row per *cluster of several insiders buying together*, not one row per transaction; `jovian_zabra_nk5/sec-edgar-insider-trading` ($0.0015/filing) returns filing-index metadata only — issuer, filer, dates and a link — with no shares, price, code or value fields at all, so it isn't a transaction-data product despite the title. Two MCP servers from the same owner (`red.cars/sec-edgar-intelligence-mcp`, `red.cars/sec-form-4-insider-tracker`) bundle Form 4 with 10-K/10-Q/8-K access behind a $0.00001-per-dataset-item charge that can't be read as a comparable per-transaction price from the listing alone — not disclosed either way. The remaining 65 of 77 are dearer than our flat $0.0018/row at every tier.

**A full-cohort re-sweep of the unnamed niche tail (60 listings, originally checked live 2026-10-06, re-verified live 2026-11-27 with 0 drift — `niche-unnamed` now matches 106 of 250 seen, 48 already named).** Not one listing in the tail cleared 2 users, so per the standing full-cohort rule all 60 were live-priced across every plan tier of every charge event regardless of user count, rather than cut at a user threshold. Our own price was re-verified against the live record first: flat **$0.0018/`result`, no start fee, no tiers**, unchanged. **One unit-matched new undercutter, plus two per-filing rivals whose advantage is filing-density-dependent** (corrected 2026-10-07: this paragraph originally called all three outright undercutters, having converted the two per-filing rates at the ~2.1-transactions-per-filing ratio that the break-even paragraph below measured to be Apple-specific; all three price maps re-verified live 2026-10-07 with 0 drift, and the corrected reading is less favourable to both per-filing rivals, not more). `codecraftco/sec-insider-trades` (listed 2026-09-26, $0.00005 start + tiered **$0.003 Free → $0.0015 Bronze → $0.0014 Silver → $0.0012 Gold/Platinum/Diamond** per fully-parsed Form 4 transaction — *dearer* than us on Free, cheaper at every paid tier; unit-matched to ours exactly, and its own listing advertises transaction codes, 10b5-1 flags, reporter role and post-transaction holdings, so it is the closest feature claim in this sweep, though nothing confirms it decodes all 20 codes or normalizes the plan flag's four on-the-wire spellings); `datalayer/insider-trading-form4` (no start fee, tiered **$0.002 Free → $0.0018 Bronze (level with us) → $0.0016 Silver → $0.0014 Gold+** per *filing* — as a break-even ratio that is **1.11** transactions/filing at Free, **1.00** (an exact tie) at Bronze, **0.89** at Silver and **0.78** at Gold+, so for the single-transaction filings that MSFT and JPM returned throughout the ratio sample below it is **dearer** than us on Free, exactly level on Bronze, and undercuts unconditionally only from Silver up; it is also the first rival found that claims full transaction-code decoding rather than just the common P/S/M codes, its listing saying it "decodes all 19 codes" against the 20 this Actor decodes, so on this niche's main fidelity differentiator it is the nearest competitor named to date); and `humble-echidna/sec-edgar` (listed 2026-09-29, $0.00005 start + tiered **$0.002 Free → $0.0018 Bronze → $0.0016 Silver → $0.0014 Gold/Platinum/Diamond** per filing of *any* form type — 10-K/10-Q/8-K/Form 4/13F/Form D/S-1 all billed identically, i.e. the same per-filing-not-per-transaction class already described against `constant_quadruped`/`constructive_calm` above, and tier-for-tier the same price map as `datalayer`, so the same break-even ratios apply: **1.11 / 1.00 / 0.89 / 0.78**, dearer than us on Free and level on Bronze for a single-transaction filing, and one row per filing rather than per trade either way).

Two more are cheaper than us on a unit-matched basis but out of scope for the price list, and are named here rather than folded into it. `scrapesage/finviz-scraper` (no start fee) carries a dedicated `insiderTransaction` charge event — one insider transaction with ticker, insider name and relationship, date, type, price, shares, value, holdings-after and a link to the Form 4 — priced tiered **$0.003 Free → $0.00256 Bronze → $0.0021 Silver → $0.00166 Gold → $0.00114 Platinum → $0.00075 Diamond**, so it undercuts our flat $0.0018 from Gold up; it is out of scope exactly the way `saswave/advanced-finviz-scraper` already is above — the data is read off Finviz.com's own secondary display, not parsed EDGAR XML, so there is no transaction-code decoding, no signed USD value and no 10b5-1 normalization behind it. `jdepablos/insider-trading-feed` bills on a **different unit entirely**: its primary event is **$0.015 per company scanned** plus a $0.005 Actor-start event, with the dataset rows themselves priced at a nominal $0.00001 — so a one-company run costs ~$0.02 flat however many trades come back, which beats our $0.0018/row only once that company has more than **~11** Form 4 transactions in the requested window, and is dearer than us for anything smaller. It is not a flat undercutter and is not counted as one.

**The remaining 55 of the 60 are dearer than our flat $0.0018/row at every tier of every charge event** — the tail's modal price is $0.005/row, and the dearest listings in it (`nerolabs/sec-edgar-filing-monitor`, `nexgendata/sec-form-4-insider-monitor`) charge $0.1 per row or per monitor run, ~55x our rate.

**A fresh full-cohort re-sweep of the unnamed tail (55 listings, originally checked live 2026-10-07, re-verified live 2026-11-27 with 0 drift — `niche-unnamed` now matches 108 of 254 seen, 53 already named).** Our own price was re-verified against the live record first: flat **$0.0018/`result`, no start fee, no tiers**, unchanged. All 55 were live-priced across every plan tier of every charge event, with the reserved `apify-actor-start` key and every other one-time event excluded from the per-row rate rather than folded into it. **Not one of the 55 undercuts our $0.0018 on its own per-row rate at any tier** — the cheapest unit-matched per-transaction rivals in the tail sit at $0.002 (`digital_influx/sec-insider-trades`, `texxupport/sec-insider-trade-alerts`, `pappy-dev/sec-form4-insider-trading`, all explicitly billing one insider transaction row), and the tail's dearest are `titan_coder/sec-form4-cluster-buy-monitor` ($0.05) and `nexgendata/china-ashare-insider-trades` / `nexgendata/eu-mar-insider-transactions-tracker` ($0.1, and both a different regulator's disclosures entirely).

**Two of the 55 charge per filing rather than per transaction (both price maps below re-verified live 2026-11-27), which is the only way a dearer-looking sticker price can still beat ours — and this sweep measured that the conversion ratio is issuer-dependent, which is why every per-filing rival on this page is now quoted as a break-even ratio rather than as a converted price.** `tagadanar/sec-edgar-monitor` (**delisted — the Apify API returned 404 for this Actor on 2026-11-07**; was $0.001 start + tiered **$0.005 FREE → $0.0045 BRONZE → $0.004 SILVER → $0.0035 GOLD/PLATINUM/DIAMOND**) billed "per filing returned with its parsed data", plus a separate $0.021–$0.03 one-time digest event in monitor mode, while it was live. `muhammadafzal/sec-edgar-scraper` (2 users, unchanged as of 2026-11-27, **$0.005 flat start at every tier** + tiered **$0.004 FREE → $0.0039 BRONZE → $0.0038 SILVER → $0.0032 GOLD+** "per schema-validated filing or record") spans 10-K/8-K/Form 4/13F generically. **Rather than restate a single converted figure, the honest form of the comparison is the break-even ratio**: each beats our $0.0018/transaction only once a filing carries more than its own rate ÷ $0.0018 transactions — **1.94** for `tagadanar` at GOLD+ (and never at FREE/BRONZE/SILVER, where it needs 2.2–2.8), while it was live, and **1.78** for `muhammadafzal` at GOLD+ (SILVER's $0.0038 is a near-exact tie at 2.11, before its $0.005 start fee). **`ponderable_hydrometer/sec-edgar-scraper`, originally named here, is RE-CLASSIFIED as of 2026-11-27: re-verified live, its user count dropped 3→1 and its per-filing rate dropped $0.003 → $0.001 flat (still $0.00005 start fee, still "one flat row per filing" per its own README, returning filing metadata and document URLs only — no owner, shares, price or transaction code, so it remains the `constant_quadruped`/`constructive_calm` class, not a substitute for a parsed trade).** At the new $0.001 rate its break-even is **0.56**, sub-1.0 like `constructive_calm`/`mikee368`/`getascraper`/`mina_safwat` below rather than the high-density-only group above — moved into that group in the next paragraph.

**The ratio itself, re-measured live (originally verified 2026-10-07, re-verified 2026-11-27), is not a constant, and the "~2.1 transactions per filing" figure used elsewhere on this page is an Apple-specific average, not a niche-wide one.** A capped run over Apple's four most recent Form 4s returned **8 transaction rows from a single accession** (`0001140361-26-038674`, Tim Cook — one option exercise, one tax-withholding, four separate open-market sales at different prices, and a gift, all decoded), while a capped run over Microsoft's and JPMorgan's four most recent Form 4s each returned **exactly one transaction row per filing** (8 rows, 8 distinct accessions). So for a single-transaction issuer — which both MSFT and JPM were across this sample — every per-filing rival's per-transaction cost is simply its sticker price, and `tagadanar`/`muhammadafzal` above are then **dearer** than our $0.0018, not cheaper, at FREE-through-SILVER. Per-filing pricing only beats ours for buyers tracking multi-transaction filers like Apple. **No comparison on this page converts a per-filing rate at ~2.1x**: every per-filing rival above is stated as a break-even ratio instead, so a buyer can apply their own filers' filing density rather than inherit Apple's. That re-statement moved two rivals out of the "undercutter" reading entirely — `datalayer/insider-trading-form4` and `humble-echidna/sec-edgar` both break even at 1.11 transactions/filing on Free, i.e. dearer than us for a single-transaction filing — and left the now-five sub-1.0 rivals (`constructive_calm`, `mikee368`, `getascraper`, `mina_safwat`, and `ponderable_hydrometer` as of its 2026-11-27 price drop above) cheaper on the per-row rate at any density, which the ratio was never what decided.

**A full-cohort re-sweep of the unnamed tail (46 listings, originally checked live 2026-10-08, re-verified live 2026-11-27 with 0 drift —
`niche-unnamed` now matches 108 of 256 seen, 64 already named).** Our own price was re-verified
against the live record first: flat **$0.0018/`result`, no start fee**, unchanged. Only
`sutraflow/sec-insider-trading-signals` (2 users as of 2026-10-16, down from 3) cleared the usual ≥3-user floor at the time of that sweep and bills $0.01
start + $0.01 per `insider-transaction` — dearer than us. The remaining 45 (0-1 users each) were
all live-priced across every charge event and tier regardless; their per-row rate is dearer than
ours at every tier too, modal price ~$0.003-$0.005/row, consistent with every prior sweep on this
niche. **Two are a shape worth flagging rather than filing under "dearer," though,** because — like
the per-filing rivals above — their price is volume-dependent rather than a flat per-row
comparison: `m_ctim/insider-trading-alert` (**delisted — the Apify API returned 404 for this Actor on 2026-11-07**) charged one flat `insider-search` fee ($0.007 FREE →
$0.0055 DIAMOND) regardless of how many transactions that search returned, breaking even against our
$0.0018/row at **3.1-3.9** rows — below the 8 rows this page's own Apple sample pulled from one
accession, while it was live; `zinin/insider-trading-tracker` charges per ticker delivered ($0.005 FREE → $0.004
DIAMOND) covering that ticker's "bounded Form 3/4/5 activity" rather than per row, breaking even at
**2.2-2.8** rows/ticker — again below Apple's 8, though above the single row MSFT and JPM each
returned. Neither is a confirmed undercut: both sit at 1 user and neither's own listing claims the
20-code decode, signed value, or 10b5-1 normalization this Actor leads on, and both lose to us on
any issuer with the low per-filing activity this page's own MSFT/JPM sample found typical. Noted
because a buyer who only ever pulls high-activity issuers like Apple would pay less at either one
than here.

**Fifth full-cohort resweep (43 unnamed listings, originally checked live 2026-10-09, re-verified
live 2026-11-27 with one drift — `niche-unnamed` now
matches 108 of 256 seen, 68 already named).** Our own price was re-verified against the live
record first: flat **$0.0018/`result`, no start fee**, unchanged. Not one of the 43 cleared the
usual ≥3-user floor (all sit at 1-2 users), so per the standing full-cohort rule all 43 were
live-priced regardless, across every charge event and tier. **0 of 43 undercut us** — the two
closest, `dobus/sec-filing-events-insider-signals` (unchanged — $0.002/row flat, $0.01 one-time
Actor-start fee) and `devilscrapes/sec-form-4-insider-trades-scraper` (**drift: now tiered, not
flat, and the start fee is gone** — $0.0025 FREE → $0.0024 BRONZE → $0.0023 SILVER → $0.0022
GOLD/PLATINUM/DIAMOND per transaction row, no Actor-start fee, was flat $0.0025 + $0.20 start),
are both dearer on the per-row rate alone; the rest sit
at $0.003-$0.025/row, consistent with every prior sweep's modal range on this niche. No new rival
worth naming.

**Sixth full-cohort resweep (77 unnamed listings, checked live 2026-10-23 — the niche has grown to
573 seen / 141 matched, up from 256/108 at the last full sweep).** Our own price was re-verified
against the live record first: flat **$0.0018/`result`, no start fee**, unchanged; the niche's two
biggest listings by users, `constant_quadruped/sec-edgar-filings-scraper` (now 119 users as of 2026-11-09, still
FREE) and `constructive_calm/sec-edgar-scraper` (grew 80 -> 92 users by a live re-read 2026-12-06, still $0.0004/`filing-fetched` +
$0.01 start), plus `ryanclinton/sec-insider-trading` (62 users as of 2026-11-09, still $0.002/`trade-fetched` +
$0.00005 start), all re-verified with **0 price drift**. Nothing in the 77-listing tail cleared
the usual ≥3-user floor, so per the standing full-cohort rule all 77 were live-priced regardless.

**Two genuine new unit-matched (per-transaction) undercutters:** `upward_enterprises/sec-form-4-insider-radar`
(2 users, $0.001 per `transaction` — event titled "Insider transaction" — **44% cheaper** than our
$0.0018, advertising insider name/role, buy-or-sell code, shares, price, value, holdings-after,
10b5-1 flag and free per-company cluster signals — a close feature match, though not confirmed
against our 20-code decode or the flag's four on-the-wire spellings) and
`tidyharvest/sec-insider-trading-scraper` (2 users, $0.0015 per `transaction-scraped` — event
titled "Insider transaction" — **17% cheaper**, listing claims the signed dollar value and 10b5-1
flag, any ticker/CIK or whole-market, back to 2003).

**Two more charge per filing rather than per transaction, and both break even below 1.0 — so, like
the existing sub-1.0 group (`constructive_calm`/`mikee368`/`getascraper`/`mina_safwat` above), they
are cheaper per transaction-equivalent at any filing density, not only for high-activity issuers
like Apple:** `bepolabs/sec-edgar` ($0.0008/`filing`, no start fee — break-even **0.44** — a generic
10-K/10-Q/8-K/Form-4 filing downloader returning document links, not parsed transaction fields) and
`contented_catwalk/sec-insider-trades-8k-alerts` ($0.001/`filing`, no start fee — break-even
**0.56** — this one actually parses Form 4 into clean rows (insider, role, code, shares, price,
value, holdings-after) plus 8-K item alerts, the closest per-filing feature match to our own output
found in this niche yet, though its per-row cost is still the one quoted since it bills by filing).

**One more is cheaper than us on a unit-matched basis but out of scope, named for completeness the
same way `saswave/advanced-finviz-scraper` and `scrapesage/finviz-scraper` already are above:**
`litezero/finviz-insider-trading-scraper` ($0.0015 per `item-scraped`, event titled "Item Scraped"
— 17% cheaper — but sourced from Finviz.com's own secondary display of insider transactions, not
parsed EDGAR XML, so no transaction-code decode, signed value or 10b5-1 normalization behind it).

**One looked like a steep undercut on its Store-displayed primary event and is not (verified live
2026-10-23):** `tiger19935/sec-edgar-scraper`'s primary event is `filing-row` at $0.001 — a raw,
unparsed EDGAR filing-index row — but its separate `parsed-form` event, the one that actually
produces a Form 4/13F/Form D row with fields and the only unit comparable to ours, is **$0.003, 67%
dearer** than our $0.0018. Read past the primary-event label before counting a rival as cheap.

The remainder of the cohort (`akhil_rajesh/yahoo-finance-scraper`, `webdatatools/yahoo-finance-scraper`,
`thirdwatch/sec-edgar-scraper` and the rest) are generic multi-purpose finance/EDGAR scrapers where
insider trades are one minor feature among dozens — out of scope, the same ruling every prior sweep
gave this shape — or sit at $0.003/row and up, dearer than us at every tier.

**Seventh full-cohort resweep (88 unnamed listings, checked live 2026-10-30 — the niche has grown to
640 seen / 160 matched, up from 573/141 at the last full sweep).** Our own price was re-verified
against the live platform record first: flat **$0.0018/`result`, no start fee, and no tier ladder at
all** (`eventTieredPricingUsd` is absent, so a rival's per-tier rung is compared against that one
number rung by rung, which is correct here precisely because our own rate does not move with the
buyer's plan). All 88 were live-priced event-by-event via `bin/_batch_price_sit.py` per the standing
full-cohort rule: **79 dearer at every tier, 9 cheaper or free**, all 9 hand-read below. Every one of
the 9 sits at 1–2 users — the niche's growth since the last sweep is still entirely at the floor, and
no listing with real traction has moved. **HOLD $0.0018.**

**Three genuine new unit-matched (per-transaction) undercutters, the cheapest of them tier-flat:**
`apivault_labs/insider-transactions-monitor` (2 users, **$0.001 at every buyer tier** — FREE through
DIAMOND, no start fee — on an event titled "Transaction row delivered", i.e. exactly our unit;
**44% cheaper than us for every buyer**, and it advertises insider roles, share/price values,
amendments, footnotes, original report links and a snapshot-or-watch mode, the closest whole-product
match to ours found in this niche to date); `one_dollar_store/sec-form-4-insider-trades` (2 users,
$0.001 per `apify-default-dataset-item` **plus a $0.001 Actor-start fee** — a near feature-for-feature
match of our own output, naming role, date, shares, price, value, shares-held-after, the 10b5-1 flag
and the filing link, with transaction-code/date/value filters; the start fee is the whole offset, so
stated as a break-even: a run costs $0.001 + $0.001N against our $0.0018N, which means **we are
cheaper only on runs returning a single row** and it pulls ahead from row 2 onward); and
`v0iddo/sec-form4-insider-trades` (2 users, tiered per `transaction_extracted` — $0.0017 FREE,
$0.00153 BRONZE, $0.00136 SILVER, $0.00119 GOLD/PLATINUM/DIAMOND — **cheaper than us at every single
tier**, from 6% at FREE to 34% at Gold and above, on a one-row-per-transaction output with insider,
role, code, shares, price, value and the filing XML link).

**Two are genuinely free to run right now, and one of them permanently so:**
`trusted_tech_spot/sec-edgar-company-filings-financials-scraper` (2 users) has **no pricing record on
the live Actor at all** (`pricingInfos` is `null`, confirmed by direct API read, not inferred from a
script's default) — a real unmonetized alternative rather than a parse artifact, covering 10-K/10-Q/
8-K/Form 4/13F with "executive transactions, insider trades" among its claims, so on sticker price it
is unbeatable in the same way `constant_quadruped`'s FREE model already is. `rbbscrap/fast-sec-edgar-scraper`
(renamed, see correction immediately below) (2 users) was free, but **only until 2026-11-08**, when a scheduled price record was due to take
effect — and both halves of that prediction are now settled, with one twist. The handle itself
**no longer resolves (the Apify API returned 404 for it on 2026-11-08): it was renamed, not removed.**
The same listing is live as `rbbscrap/sec-edgar-scraper` (still 2 users, same `createdAt` of
2026-10-23, title "SEC EDGAR Scraper — 10-K, 10-Q & Insider Trades"), and the scheduled record did
take effect on 2026-11-08 exactly as read: it charges **$0.0015 per *10-K/10-Q filing* extracted**,
its own event description's words, so despite naming "Form 4 executive insider stock transactions"
in its description it prices an annual/quarterly report, not a transaction row. Not a unit-matched
substitute either before or after the change, and no longer free. Verified live 2026-11-08 on the
new handle's own pricing record.

**Two more are cheaper per item but bill a unit that is not ours, named for completeness the same way
the per-filing group above is:** `api-co/sec-edgar-filings` (2 users, tiered per **`Filing`** —
$0.001 FREE, $0.002 BRONZE, $0.0018 SILVER (an exact tie with our flat rate), $0.0016 GOLD/PLATINUM/
DIAMOND — so it crosses over our line twice depending on the buyer's plan, and because a filing
carries one *or more* transactions its per-transaction-equivalent is cheaper still: break-even
**0.56** at FREE and **1.11** at BRONZE, i.e. cheaper at any filing density on the FREE rung and from
the second transaction in a filing on the dearest one; it returns filing-level records plus full-text
document text for LLMs, not parsed transaction fields) and `adaptive_nightmare/sec-edgar-filings-radar`
(2 users, $0.0012/`result` flat, no start fee — 33% under our rate, but a broad 10-K/10-Q/8-K-plus-
"insider trading forms" radar rather than a Form 4 specialist).
`brick_joey_yto/investor-edge-monitor` (2 users, $0.001/`result` flat) is cheaper per row on paper but
bills a **mixed** feed — Nasdaq earnings/IPO/dividend calendars, EDGAR filings and insider trades all
charged as one generic "Result" — so its rows are not a comparable unit, the same non-comparable-bundle
ruling already applied to the MCP per-tool-call listings in this niche.

**One looked like a 44% undercut on its Store-displayed primary event and is in fact dearer than us
(verified live 2026-10-30 — the second time this niche has produced this exact trap, after
`tiger19935` above):** `cappo/sec-edgar-api`'s primary event is `filling` at $0.001, but it carries a
separate, explicitly named **`insider-trade` event at $0.002** titled "Insider transaction" — the only
unit actually comparable to ours — which is **11% dearer** than our $0.0018, on top of a $0.00005
Actor-start fee. Read past the primary-event label before counting a rival as cheap.

Nine listings in this sweep's tail are published by owners already named elsewhere on this page, and
each was re-priced live under its own handle rather than assumed covered by the existing ruling:
`scrapers_lat/finviz-stocks-scraper` ($0.012/`result`), `scrapers_lat/sec-edgar-filings-scraper`
($0.012), `gochujang/insider-trading-aggregator` ($0.02/`filing-returned`),
`gochujang/sec-enforcement-tracker` ($0.01/`action-returned`), `titan_coder/sec-edgar-filing-monitor`
($0.015/`new-filing-detected`), `digital_influx/company-research-mcp` ($0.02),
`texxupport/public-records-mcp-server` ($0.01/`tool-call`) and `nexgendata/france-amf-insider-trades`
($0.1/`declaration-record` — France's AMF, a different regulator). All sit **5.5x to 55x dearer** than
our rate, so none is a price exposure under any reading of its scope.

**Eighth full-cohort resweep (86 unnamed listings, checked live 2026-11-06 — the niche has grown to
725 seen / 175 matched, up from 640/160 at the last full sweep).** Our own price was re-verified
against the live platform record first: still flat **$0.0018/`result`, no start fee, no tier
ladder**, unchanged since cycle 810. All 86 were live-priced event-by-event via the (now
argv-driven) `bin/_batch_price_sit.py` per the standing full-cohort rule, cohort size cross-checked
against `niche-unnamed`'s own count before trusting the run (86 == 86): **79 dearer at every tier,
6 cheaper at every tier/headline price, 1 genuinely free.** Every one of the 7 sits at 2 users —
the niche's growth since the last sweep is still almost entirely at the floor, same as every prior
sweep. Two further candidates matched on an already-named owner's handle (`automatic/sec-insider-trades`,
$0.002/row + $0.005 start — 11% dearer; `gochujang/insider-trading-monitor`, $0.01/`filing-processed`
+ $0.005 start — dearer at any plausible rows-per-filing density) were re-verified live under their
own handles rather than assumed covered; both rule out on price. **HOLD $0.0018** — all 6
new undercutters sit at 2 users, far under this fleet's 20-user re-price threshold, and the
niche already discloses cheaper/free rivals from earlier sweeps (`apivault_labs`, `one_dollar_store`,
`v0iddo`), so a cut would not make us the cheapest listing either.

**Six genuine new unit-matched (per-transaction) undercutters, the deepest yet found in this
niche:** `automation_craft/sec-form-4-insider-trading-scraper` (2 users, **tiered $0.0004 FREE →
$0.00038 DIAMOND** on an event literally titled "Insider transaction" — **78%-79% cheaper than us
at every tier** — plus a $0.003 Actor-start fee that only offsets the gap for the first ~2 rows of
a run; it ships both transaction and holding rows as separate $0.0004 events, back to 2003, by
ticker/CIK/insider); `plotpointtech/sec-edgar-filings-insider-trades` (2 users, tiered **$0.0005
FREE → $0.00031 DIAMOND** on its one per-row event, "Result row" — **72%-83% cheaper at every
tier** — plus a negligible $0.00005 start fee; the same owner handle this fleet has already flagged
as a persistent every-rung undercutter on `hacker-news-scraper`, c2804, repeating the pattern here);
`pushbuild/sec-insider-trades` (2 users, flat **$0.0008** on an event titled "Transaction", no start
fee — **56% cheaper**, one row per transaction: insider, role, code, shares, price, value, holdings);
`yakeddgraph/sec-edgar-filings-scraper` (2 users, flat **$0.001** per result row, a $0.00001 start
fee — **44% cheaper**, though its own title/description centers on 10-K/10-Q/8-K filings with Form 4
insider trades as one of several outputs, so the per-row unit may not always be a transaction);
`mossgreen_zed/sec-insider-trading-form4` (2 users, flat **$0.0015** on its primary "Insider
transaction" event, no start fee — **17% cheaper**, by ticker/CIK/market-wide by date, one row per
trade with role, buy/sell, shares, price, value and holdings-after); `h1018y/anvil-sec-edgar-all`
(2 users, tiered **$0.0017 FREE → $0.00119 DIAMOND** on its one "Result" event, no start fee —
**6%-34% cheaper**, narrowest at the FREE tier but real at every rung — by ticker, with a 10b5-1
plan flag and holdings-share-traded field).

**One is genuinely free to run, confirmed live with no scheduled future price:**
`pintostudio/sec-filings-api` (2 users) has **no pricing record on the live Actor at all**
(`pricingInfos` is `null`, direct API read, and no entry with a future `startedAt` exists either) —
a real unmonetized standby API covering Form 4 insider trades, 13F holdings, 8-K events and Form D
funding rounds across 23 endpoints, the same free-model shape `constant_quadruped` and
`trusted_tech_spot` already represent in this niche.

The remaining 79 of the 86 are dearer at every tier or out of scope (generic multi-source finance/
EDGAR wrappers, non-comparable bundled units, or a different regulator) — the same ruling every
prior sweep has given this shape.

**Nineteenth sweep, delta since cycle 2813, checked live 2026-11-13.** Own price re-verified
unchanged (flat $0.0018/`result`, no start fee). Niche grew to 183 matched (up from 175); the
unnamed tail held flat at 89 of 183 (88 NONE + 1 OWNER-overlap false positive) only because
disclosing the six undercutters plus `pintostudio`/`maged120` above moved 8 handles into the
named bucket the same cycle 11 brand-new listings appeared — a wash, not stalled growth. All 11
new-since-2813 handles were live-priced (`state/audit_data/c3149_sit_prices.json`).

**One new per-filing rival, corrected after re-reading the live pricing in full:**
`tacps126/sec-filings` (2 users, created 2026-11-11, checked live 2026-11-13) was first read
against the wrong event. Its cheap **$0.0004 FREE → $0.00032 DIAMOND** tiered rate sits on its
primary "Filing" event — raw filing-listing metadata rows, not insider-trade transactions. Form 4
insider trades come out through a separate, non-primary "Insider trade" event priced **$0.002
FREE → $0.0016 DIAMOND**, the unit that actually matches our one-row-per-transaction `result`.
Measured against that unit instead: it is dearer than us at FREE/BRONZE ($0.002/$0.0019 vs our
$0.0018), tied at SILVER ($0.0018), and only undercuts at GOLD+ (**$0.0016, 11% cheaper**) — and
it also carries a **$0.005 one-time Actor Start fee per run** (one event per GB of memory) that we
don't charge, which at the GOLD+ rate only pays for itself past **~25 transaction rows in a single
run**. Not counted as an undercutter; the earlier "beats us once a filing carries more than 0.22
transactions" reading compared our transaction price to their filing-metadata price — a different
row — and is withdrawn.

**One new per-company-flat rival, same shape as `jdepablos/insider-trading-feed` above but
cheaper:** `accquantic/insider-trades-for-agents` (2 users, checked live 2026-11-13) charges a flat
**$0.01 per company** regardless of row count ("One flat price per company" per its own listing),
plus a negligible **$0.00005** one-time Actor Start fee. It beats our $0.0018/row once a company's
requested window returns more than **~6** transactions (vs `jdepablos`'s ~11) but is dearer than
us for anything smaller, so — like `jdepablos` — it is not counted as a flat undercutter.

**Remaining 9 of the 11 are dearer at every tier or out of scope:** two MCP servers bundling
Form 4 with 13F or 10-K/10-Q/8-K/XBRL access behind their own non-comparable units
(`edgarflow/sec-edgar-insider-13f-mcp`, `vesper26/sec-edgar-filings-mcp-server`); one multi-source
Form D + Form 4 + material-events lead-gen wrapper with contact enrichment
(`apex-b2b-data/sec-edgar-form-d-insider-leads`); one per-ticker "equity intelligence" bundle
sourced from `api.nasdaq.com` rather than EDGAR (`brick_joey_yto/nasdaq-trader-intel`); a
cluster-signal detector and a cluster-buy MCP, both a different output granularity like
`johnveds15` above (`donzely/sec-insider-signals`, `mcp_collector/us-stock-insider-cluster-buy-mcp`);
and three flat dearer-at-every-tier single-purpose Form 4 scrapers at $0.004/row
(`epicscrapers/sec-insider-trading-scraper`, `moment-data/sec-insider-transactions-feed`,
`mooseandraven/sec-edgar-filing-monitor`).

**Twenty-first sweep, checked live 2026-11-27.** Own price re-verified first against the live
platform record: flat **$0.0018/`result`, no start fee**, unchanged since 2026-09-25. The
niche's top 10 by users are unchanged in roster from prior sweeps (`constant_quadruped`,
`constructive_calm`, `ryanclinton/sec-insider-trading`, `scrapemint` and the rest already named
above) — no new high-user entrant. Diffing the current unnamed-tail list against every
previously-priced baseline surfaced exactly **one** genuinely new handle:
`sonic_scraper/sec-insider-trading-tracker` (listed 2026-10-28, 2 users), which bills a `Trade`
event (unit-matched to our `result`) tiered **$0.0025 FREE → $0.0019 GOLD+** plus a negligible
$0.00005 Actor-start fee — dearer than our $0.0018 at every tier. **0 new undercutters; pricing
held.**

## Notes on the source

- **Filings older than June 2003 are not machine-readable at all, and this Actor says so rather
  than miscounting them as holdings-only.** SEC only mandated the `<ownershipDocument>` XML schema
  this parser reads from mid-2003; everything older is plain SGML/HTML — verified live against
  Apple's own 2003-03-21 Form 4 (accession `0001104659-03-004723`), whose `primaryDocument` is an
  `<html>` table with no ownership XML anywhere. A run that pages back that far (very old
  `sinceDate`, or a high `maxFilingsPerIssuer` on a thinly-traded issuer) skips those filings and
  logs a warning naming them as unparseable legacy filings, distinct from the holdings-only warning
  below — they are never silently miscounted as zero-transaction filings.
- Form 3 is an **initial** statement of holdings and Form 5 an annual catch-up. A Form 3 never
  contains a transaction element at all (verified across Apple's four most recent Form 3s: 0
  transactions, 1–2 non-derivative and 2–7 derivative holdings each), so with the default
  `includeHoldings: false` a Form-3-only run yields **zero rows** — turn `includeHoldings` on to
  get those positions. Form 5 does carry real transactions.
- A filing can be made jointly by several reporting persons. The first is used for the
  `insiderName`/role fields on the row itself, and the rest are listed in `coFilers`, each
  carrying its own `insiderName`, `insiderCik`, `isDirector`/`isOfficer`/`isTenPercentOwner`/
  `isOther` and `officerTitle` — not just a name. `insiderRoles` matches against the union of the
  first owner and every co-filer (fixed cycle 1927; see "Narrowing the feed" above for how rare
  the gap this closes actually was).
- SEC's filing index is newest-first, so `sinceDate` stops paging as soon as it passes the date.
- **`sinceDate` reaches past EDGAR's inlined filing window, which matters for prolific filers.**
  EDGAR's per-issuer submissions file inlines only the larger of ~1000 filings or the trailing
  12 months; everything older lives in separate paginated index pages. For a heavy filer that
  window is shallow in *time* — JPMorgan carries ~26,000 filings in it spanning just one year —
  so reading only the inlined window would answer `sinceDate: "2024-01-01"` with nothing before
  late 2025 and no indication anything was missing. This Actor follows the older index pages,
  skipping any page whose date range ends before `sinceDate` without fetching it, up to 30 pages
  per issuer (it logs a warning naming the oldest date actually reached if it hits that ceiling).
  Measured on JPMorgan Form 4s with `sinceDate: "2024-01-01", maxFilingsPerIssuer: 200`: the
  inlined window alone yields 134 filings and stops there; following the older pages reaches the
  full 200 requested after 8 of them. Peak memory for that run was 92 MB.
- **`rule10b5_1Plan` is normalized across four different spellings.** Measured over 210 real Form 4
  filings from 15 large-cap issuers, the `<aff10b5One>` element came back as `0` (167 filings),
  `1` (27), `true` (9) and `false` (7) — 92% of filings use `1`/`0`, not `true`/`false`. A
  hand-rolled `=== 'true'` check therefore reports 75% of genuine plan-based trades as
  discretionary, silently and in the misleading direction. This Actor accepts both spellings.
  The element was present on all 210 filings and always at document level (never inside
  `transactionCoding`, never with conflicting values), so the flag applies to every row of a filing.
- **A third of rows carry no USD value, and which ones is predictable.** In the same 479-row
  sample, 155 rows (32.4%) had a price of `0` or no price element, so `transactionValueUsd` is
  `null`. Sales (`S`, 215/215) and tax withholding (`F`, 36/36) always priced; gifts (`G`, 0/12),
  conversions (`C`, 0/4) and `J` never; option exercises (`M`, 34/101) and grants (`A`, 31/98)
  about a third of the time — no money changed hands, so there is no price to report. Filter on
  `transactionCode` for the behaviour you mean rather than on `transactionValueUsd > 0`, which
  drops those rows. Genuine open-market purchases (`P`) were 6 of 479 rows (1.25%).
- Measured across 160 real Form 4 transactions from 11 large-cap issuers (MSFT, ADBE, ORCL, CRM,
  NOW, IBM, META, TSLA, AMZN, GOOGL, NVDA): `exercisePrice` was populated on 15/33 (45%) of
  derivative rows — the rest were RSU vests, which have no strike price — while `expirationDate`
  and `coFilers` were both 0% in this sample. RSU-heavy mega-cap grants rarely carry an
  expiration date, and none of the 11 issuers sampled had a jointly-filed Form 4 in the window
  checked; both fields do populate on option grants and family/trust co-ownership filings, just
  not reliably at large tech issuers. Set `includeDerivative: false` if you only need the
  common-stock rows.
- **`indirectOwnershipNature` is `null` exactly when `directOrIndirect` is `"D"`, and that split
  is issuer-dependent, not a data gap.** Measured across 85 ownership entries from 42 real Form 4s
  (AAPL, MSFT, NFLX, WMT, EL, F — 2026-09 through 2026-10): 22.4% (19/85) were `"I"` (indirect —
  held via a trust, LLC or family member), and `indirectOwnershipNature` was populated on **100%**
  (19/19) of those. The split is heavily issuer-dependent: Ford (family trust holdings) came back
  14/18 indirect, Walmart (Walton family trusts) 5/11, while Netflix and Microsoft in this sample
  were 0/7 and 0/7 — all-insider-owns-directly issuers exist and are common among large-cap tech.
  If your tickers skew tech, expect this field mostly `null`; it is not unreliable, the underlying
  filings are mostly Direct ownership for those issuers.

## FAQ

**I set `recordType`-style input to a Form-3-only ticker and got zero rows — is that a bug?** No. A Form 3 is an initial *holdings* statement, not a trade, so it has no transaction element at all (verified across Apple's four most recent Form 3s: 0 transactions, 1–7 holdings each). With `includeHoldings` off (the default) a Form-3-only run has nothing to return. Set `includeHoldings: true` to get the positions as `rowType: "holding"` rows.

**Why is `transactionValueUsd` null on some rows?** Only when no money actually changed hands — gifts (`G`), conversions (`C`) and `J` rows never carry a price; option exercises (`M`) and grants (`A`) carry one about a third of the time (measured over 479 real rows). Sales and tax withholding always price. Filter on `transactionCode` for the behaviour you mean, not on `transactionValueUsd > 0`, which silently drops those rows.

**Can I trust `rule10b5_1Plan` even though SEC's own filings don't agree on how to spell it?** Yes — this Actor normalizes all four on-the-wire spellings (`0`/`1`/`true`/`false`, measured 92% `1`/`0` across 210 filings) into one boolean, so you don't need to handle the spelling yourself.

**I filtered `transactionCodes` to a derivative-only code with `includeDerivative: false` and got nothing — why?** `E` (expiration of a short derivative position), `H` (expiration of a long one) and `K` (equity swap) cannot match a row while derivative rows are excluded, so turning them off removes every row those codes could match. The run logs a warning naming the codes; widening `sinceDate` or raising `maxFilingsPerIssuer` won't fix it — turn `includeDerivative` back on instead. **Corrected 2026-12-05:** this answer used to name `C`, `X` and `O` in that set as well, and that was wrong. Tabulating `TRANS_CODE` straight out of SEC's own quarterly Form 345 structured datasets (`NONDERIV_TRANS.tsv` = Table I vs `DERIV_TRANS.tsv` = Table II) shows all three are reported on **non-derivative** rows in volume, across two independent quarters: 2026-Q3 (79,090 transaction rows) `C` 903 non-derivative / 854 derivative, `X` 56/88, `O` 1/0; 2026-Q2 (108,698 rows) `C` 880/1,083, `X` 109/114, `O` 3/3. `C` is in fact reported slightly more often in Table I than Table II, and `O` appeared only in Table I in Q3. So `transactionCodes: ["C"]` with `includeDerivative: false` is a legitimate narrow query that **does** return rows, and the Actor no longer warns that it cannot. (`E` and `H` held at 0 non-derivative rows in both quarters, so they stay.) **If you mixed a dead code with a live one** (e.g. `transactionCodes: ["S", "C"]`), the run still delivers rows from the live code, and now says so explicitly in the status message (not just the log): it names the dead code and reminds you it can never contribute a row while `includeDerivative` is off, so you don't mistake a genuinely-empty signal from `C` for "no `C` activity this period" when the truth is "`C` can never appear here at all." The same applies to `formTypes: ["3", "4"]` with `includeHoldings` off — Form 4 still delivers rows, and the status message names Form 3 as structurally dead rather than staying silent about it.

**Does the output include the insider's home address?** No, deliberately. The ownership XML contains it, but this Actor never emits it — only the public corporate-disclosure fields (name, CIK, role, title) are in scope.

**Why do some issuers return 8 transaction rows per filing and others return exactly 1?** It's issuer-dependent, not a bug. A capped sample of Apple's most recent Form 4s returned 8 rows from one filing (multiple sales, an exercise and a withholding, all on one accession); the same sample for Microsoft and JPMorgan returned exactly 1 row per filing. If you're estimating cost per filing, use your own issuers' density, not a fleet-wide average — see the per-filing competitor comparisons above for why that matters when comparing prices.

**The run said "Succeeded" but my dataset is empty — how do I find out why?** Read the run's **status message**: a run that delivers zero rows now ends with a one-line explanation naming the cause it actually hit, visible on the run in Console and as `statusMessage` on the API's run object (no need to read the log). It distinguishes the cases that need different fixes: filters dropped every parsed row (it names the active filters and their counts), no filings of that form exist in the window searched, the tickers didn't resolve to a CIK, every selected filing was holdings-only or a pre-2003 legacy filing, a derivative-only `transactionCodes` selection with `includeDerivative` off, or the run hitting its time budget before any row was delivered (that last one is *not* a "no match" answer — raise the timeout rather than widening dates). The input-shaped causes (derivative-only codes, Form-3-only with holdings off, empty/unresolved issuers) are independent of each other and named together when more than one applies in the same run, rather than only the first.

**I passed a numeric CIK and got "no submissions index for this issuer" — should I just re-run it?** Depends which one you got. The status message now says explicitly: if SEC EDGAR returned a 404, **that CIK does not exist** (most often a typo, e.g. a missing or extra leading digit) and re-running will never pick it up — fix the CIK or pass the ticker instead, which is checked against SEC's own `company_tickers.json` before use. Only a genuine request failure after retries gets the "usually transient — re-run in a few minutes" advice. Unlike a ticker (which is validated against that map and skipped with a warning if unknown), a raw numeric CIK is accepted as-is with no existence check, so this is the one input shape where a typo reaches EDGAR itself rather than being caught locally.

**Does `sinceDate` miss older filings for a prolific filer?** No — EDGAR's own per-issuer submissions file only inlines the larger of ~1000 filings or the trailing 12 months; this Actor follows the older paginated index pages too (up to 30 per issuer), so a heavy filer like JPMorgan (~26,000 filings/year in the inlined window alone) doesn't silently stop at whatever the inlined window covers.

**I set `sinceDate` and got back filings from well before it — why?** Almost certainly a format
slip: `sinceDate` is accepted only as strict zero-padded `YYYY-MM-DD`. The input schema declares it
as a plain text field with no `pattern`, so unlike `transactionCodes` (whose `items.enum` makes the
platform reject a bad value with a 400 before the Actor even starts) a malformed date reaches the
run, which cannot guess whether `01-05-2026` means 5 January or 1 May and so drops the bound
entirely. **You do not have to open the run log to find this out.** The run's **status message**
names the value it dropped and the `maxFilingsPerIssuer` it ran to instead — on *every* run shape,
including a clean complete one that delivered rows and would otherwise show a bare "Succeeded" —
and `RUN_SUMMARY.ignoredInputs` carries the same fact machine-readably for schedulers:

```
GET https://api.apify.com/v2/key-value-stores/<defaultKeyValueStoreId>/records/RUN_SUMMARY
-> { "ignoredInputs": ["sinceDate"] }     // [] when nothing was ignored
```

This matters more than a dead filter would: dropping the lower bound returns *more* rows than you
asked for and **bills for them** (measured on one issuer at `maxFilingsPerIssuer: 3` — 21 rows
unbounded vs. 1 row with the bound honoured), so it is the one input error that looks like a
success. Surrounding whitespace is trimmed and fine; everything else is not. Correct:
`"2026-01-05"`. Wrong: `"2026-1-5"`, `"2026/01/05"`, `"01-05-2026"`, `"Jan 5 2026"`.

**Does this Actor pick up corrected Form 4/A amendments?** Yes — select `4/A` in `formTypes`. EDGAR files an amendment under its own distinct form-type string (`"4/A"`, not a flag on the original), so it is opt-in rather than automatic, and the default (`["4"]`) still returns originals only so existing runs and bills are unchanged. Amendment rows carry `isAmendment`, `amendsOriginalFilingDate` and `supersedesAccessionNumber`, and the original they correct is returned too, tagged with `amendedByAccessionNumber` — see [Amendments and which filing they replace](#amendments-4a-and-which-filing-they-replace) for how the linking works and where it can only narrow to a candidate set. Background and the live survey that prompted this: the [dedicated post](https://fetchsmith.com/blog/sec-form-4-amendments-are-unselectable).

**I selected `5/A` in `formTypes` and got zero rows — is the filter broken?** Almost certainly not. `5/A` is the rarest ownership form EDGAR publishes and it is strongly seasonal. Counted off SEC's own quarterly form indexes (verified 2026-11-28, `edgar/full-index/2026/QTR*/form.idx`): **32 `5/A` filings in all of 2026 to date — 26 in Q1, 6 in Q2, 0 in Q3, 0 in Q4 through 2026-11-25** — against 571 `4/A` and 41,256 plain `4` in Q4 alone. Form 5 is an annual catch-up due 45 days after the issuer's fiscal year end, so its amendments bunch into Q1/Q2 and most issuers never file one at all. A `5/A` run that comes back empty for a given issuer is normally a true empty, not a dropped filter: ask for an issuer with a long Section 16 history and leave `sinceDate` unset. When rows *do* come back they behave like every other amendment — verified live 2026-11-28 against Globe Life (`CIK 320335`, whose 2026-02-18 `5/A` was picked out of the Q1 index rather than guessed at): every row carried `isAmendment: true` with a populated `amendsOriginalFilingDate`, and 2 of the 4 distinct filings returned resolved an exact `supersedesAccessionNumber` (the other two amend an original old enough that the linking can only narrow to a candidate set). One difference worth planning for: a `3/A` amends a holdings statement, so its rows are always `rowType: "holding"`, but a Form 5 carries real transactions and so **`5/A` returns both `transaction` rows (here gift/`G` and tax-withholding/`F` codes) and `holding` rows** — the holding half is gated by `includeHoldings`, so leaving that off can make a non-empty `5/A` filing look empty.

**I selected `transactionCodes: ["K"]` or `["V"]` and got zero rows — is the filter broken?** No. `K` (transaction in an equity swap or similar instrument) and `V` (transaction voluntarily reported earlier than required) are both valid SEC codes, but neither is used in real-world filing practice. Counted directly off SEC's own quarterly Form 345 structured datasets (verified 2026-12-01, `NONDERIV_TRANS.tsv` + `DERIV_TRANS.tsv` from `2026q1_form345.zip`/`2026q2_form345.zip`/`2026q3_form345.zip`): **0 `K` rows and 0 `V` rows across 329,431 transaction rows in the first three quarters of 2026** (Q1 141,643 rows, Q2 108,698, Q3 79,090) — this input schema first flagged the same zero in the prior 5-quarter window (verified 2026-11-14, `2025-Q3` through `2026-Q3`), so this is a sustained absence across 8 quarters checked, not a one-time sampling gap. Selecting either code alone will return 0 rows regardless of issuer, date range or `includeDerivative`, and that is the real-world population, not a dropped filter. If you were expecting equity-swap-style derivative activity, `C` (conversion), `X` (in-the-money exercise) and `H` (expiration of a long position) are the codes that actually carry volume on derivative rows (854, 88 and 1 respectively in Q3 2026) — see the `includeDerivative` row above for which codes are derivative-only.

## Related guides

- [SEC Form 4 insider trades have a public JSON API with no key — here are the three endpoints](https://fetchsmith.com/blog/sec-form-4-insider-trades-public-json-api-no-key)
  — the start-here guide: the three keyless EDGAR endpoints this Actor is built on, why all three return `403` without a `User-Agent`, and the two shape traps in SEC's own ticker map (10,409 tickers resolve to 8,004 distinct CIKs; `filings.recent` caps at ~1,000 filings as a *count*, not a date window, so a `recent`-only backfill gets a different depth of history per issuer).
- [One Form 4 can name ten reporting owners — and EDGAR's daily index lists the filing once per owner](https://fetchsmith.com/blog/sec-form-4-joint-filings-reporting-owners)
  — the three-day, 1,038-filing measurement behind this Actor's union-of-owners role matching: joint filings run 1.3%–7.4% of a day's Form 4s (not a stable rate), 6 of 38 have owners whose role flags differ, and exactly 1 differs in the direction that makes a first-owner-only filter drop a row.
- [SEC Form 4 amendments correct real numbers, and no insider-trading Actor's input schema can select them](https://fetchsmith.com/blog/sec-form-4-amendments-are-unselectable)
  — a live pull across 7 large-cap issuers found 4/A amendment filings on 6 of them, two of which correct a share count or plan date this Actor outputs as fact. This Actor now supports them: `formTypes` accepts `3/A`/`4/A`/`5/A` and links each amendment to the filing it replaces.
- [SEC Form 4's 10b5-1 flag is not spelled "true" — 92% of filings write it as 1 or 0](https://fetchsmith.com/blog/sec-form-4-10b5-1-flag-is-not-a-boolean)
  — the 210-filing measurement behind the two notes above, plus the full transaction-code histogram.
- [We checked every other government-data Actor for the same boolean trap](https://fetchsmith.com/blog/sec-form-4-is-the-only-actor-that-parses-raw-xml)
  — why this Actor is the only one in the fleet that could have it, and how to check that mechanically instead of by domain guess.
- [A rival's price was nested two dicts deep — and the obvious min() read 20 competitors as free](https://fetchsmith.com/blog/apify-tiered-pricing-nested-dict-reads-as-free)
  — the Apify Store API pricing-parser bug found while auditing this Actor's niche, and the mirror bug (`isPrimaryEvent`) found in the same sweep.
- All FetchSmith tools: https://fetchsmith.com/tools

Source code: https://github.com/Fetchsmith/fetchsmith/tree/main/actors/sec-insider-trades-scraper
