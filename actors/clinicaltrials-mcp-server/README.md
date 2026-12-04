# ClinicalTrials.gov MCP Server

An **MCP server** (Apify Standby mode) that lets an AI agent search **ClinicalTrials.gov**,
the official US NIH/NLM clinical trial registry, directly from a tool call — no scraping, no
dataset to download, no separate Actor run to poll. Point your MCP client at this Actor's
Standby URL and call `search_clinical_trials` like any other tool.

**$0.005 per answered call, flat. No Actor-start fee. No result, no charge.**

## Tool: `search_clinical_trials`

| Argument | Type | Notes |
| --- | --- | --- |
| `condition` | string, optional\* | Medical condition, e.g. `"asthma"` |
| `intervention` | string, optional\* | Drug, device or procedure, e.g. `"semaglutide"` |
| `maxResults` | number, optional | Default 10, max 1000 |

\* **At least one of `condition` or `intervention` is required.** With neither, the registry API
returns an arbitrary slice of all ~550k studies, which reads like a real answer to an agent but
isn't one — so the tool refuses the call instead, and that refusal is not charged.

Returns a JSON array of studies, each with `nctId`, `title`, `status` (the registry's
`overallStatus`, e.g. `RECRUITING`, `COMPLETED`, `NOT_YET_RECRUITING`) and a canonical
`url`.

### Example tool-call request

```json
{"name": "search_clinical_trials",
 "arguments": {"intervention": "semaglutide", "maxResults": 2}}
```

### Example output

```json
[
  {
    "nctId": "NCT00813020",
    "title": "A Clinical Trial Investigating the Comparison of Three Different Concentrations of NN9535 in Healthy Male Subjects",
    "status": "COMPLETED",
    "url": "https://clinicaltrials.gov/study/NCT00813020"
  },
  {
    "nctId": "NCT05567796",
    "title": "A Research Study to See How Well CagriSema Helps People With Excess Body Weight Lose Weight",
    "status": "ACTIVE_NOT_RECRUITING",
    "url": "https://clinicaltrials.gov/study/NCT05567796"
  }
]
```

Live output, captured 2026-11-05 against the published Standby URL.

## What it is for

- **Patient/trial triage mid-conversation** — an agent asked "are there recruiting trials for
  this condition?" answers in one tool call instead of running a batch scrape and waiting.
- **Pharma and biotech competitive questions** — "what trials involve this drug?" without
  standing up a pipeline.
- **Grounding a medical answer in a citable registry record** — every row carries its `nctId`
  and canonical ClinicalTrials.gov URL, so the agent can cite rather than assert.
- **Cheap breadth checks before committing to a bulk pull** — probe a condition for $0.005,
  then switch to the batch Actor below if the answer is worth 39 fields.

## Pricing and how we compare

Pay-per-event, a flat **$0.005** per call that returned at least one study. No start fee, no
platform run to babysit, no per-study multiplier — a call returning 500 studies costs the same
as one returning 1.

**This is the only MCP server on the Apify Store dedicated to ClinicalTrials.gov** (checked
2026-11-05, re-verified live 2026-11-12 and 2026-11-19, across the `clinical trial`, `mcp server`,
`medical mcp` and `pubmed` queries — the other ClinicalTrials.gov listings are all batch
scrapers, a different product shape). **Correction, re-verified live 2026-12-03: that claim no
longer holds.** A sixth sweep term (`clinical trials mcp`) surfaced `red.cars/clinical-trials-mcp`
("Clinical Trials Intelligence MCP") — live since 2026-05-08, standby enabled with a reachable
`standbyUrl`, and genuinely single-source (its 5 priced tools — `search_trials`,
`screen_eligibility_criteria`, `get_trial_enrollment_trends`, `compare_enrollment_benchmarks`,
`analyze_site_feasibility` — all call ClinicalTrials.gov API v2 only, not a multi-source bundle
like the five below). It existed before every prior sweep and was simply not ranked into the
first 100 results of any of the four terms used then — absence from a term list is not proof of
absence, only of that sweep's ranking luck. It is 1 lifetime user, 0 in the last 90 days.
Its closest analog to our single tool, `search_trials`, is **$0.05/call vs our $0.005 — 10x
dearer, no crossover at any tier**, so "only" becomes "the only one with no price advantage
at any tier" once this one is counted honestly. Two further Store listings this cycle (`andrew_avina/clinicaltrials-intelligence-mcp`,
`amygraphics/clinical-trials-monitor`) advertise a dedicated ClinicalTrials.gov MCP in their
title, but neither has a live standby URL on the platform — no deployed MCP server to call,
and both sit at 1 lifetime user with no runs in 90+ days. Their catalog prices read *cheaper*
per unit than ours ($0.003/result-item and $0.001/clinical-trial-record respectively, vs our
$0.005/call) — but a price nobody can actually pay, on a server nobody can actually reach, is
not a competing offer. A title is not a running service, so neither counts as a real rival.
Trial search does exist as *one tool inside* a broader compliance
or multi-source bundle, and that is the honest comparison to make. Prices read live from each
Actor's own `pricingInfos` record, not from Store marketing copy, re-verified 2026-11-19:

| Actor | Users (u30d) | Closest event | Price/call | vs. ours |
| --- | --- | --- | --- | --- |
| **fetchsmith/clinicaltrials-mcp-server** | — | `tool-call` | **$0.005** | — |
| `red.cars/healthcare-compliance-mcp` | 2 (1) | `search_clinical_trials` | $0.05 + $0.00005 start fee | **10x** dearer, plus a start fee we don't charge |
| `red.cars/pharma-pipeline-intelligence-mcp` | 8 (1) | `search_drug_pipeline` | $0.05 | **10x** dearer |
| `themineworks/academic-research-mcp` | 33 → 38 → 39 (29 → 33 → 33) users as of 2026-11-05 → 2026-11-12 → 2026-11-19 | `search_pubmed` | $0.0625 + $0.005 start fee (tiered FREE-DIAMOND $0.0625→$0.04375, unchanged since 2026-11-11) | **12.5x** dearer at its FREE tier, plus a start fee we don't charge |
| `mrbridge/clinical-pharma-mcp` | 1 (0), new 2026-10-05 | `tool-read` | $0.005 + $0.00005 start fee at FREE, tiered down to **$0.003** + $0.00003 start at GOLD+ | ties at FREE (marginally dearer, by the start fee); **genuinely cheaper than us at GOLD and above** |
| `church_of_loujess/pharma-fda-clinical-trials-mcp` | 1 (0), new 2026-11-02 | `mcp-tool-call` | $0.05 at FREE, tiered down to $0.024 at GOLD+ | **10x** dearer at FREE, **4.8x** dearer at GOLD+ — no crossover |
| `red.cars/clinical-trials-mcp` | 1 (0), live since 2026-05-08, found 2026-12-03 | `search_trials` | $0.05/call, flat | **10x** dearer, no crossover |

Five of these six are genuinely broader than this Actor. `healthcare-compliance-mcp` exposes 9 tools
over FDA MAUDE adverse events, 510(k) clearances and recalls — including a
`search_clinical_trials` of its own at $0.05 and a `get_trial_details` at $0.03;
`pharma-pipeline-intelligence-mcp` exposes 8 (competitive landscape, adverse-event signals,
patent exclusivity); `academic-research-mcp` exposes 6 across
OpenAlex/Crossref/arXiv/OpenCitations/PubMed; `clinical-pharma-mcp` exposes 13 across
ClinicalTrials.gov, openFDA and PubChem; `pharma-fda-clinical-trials-mcp` exposes 5 across
ClinicalTrials.gov, OpenFDA and PubMed. If you want a device-compliance workflow or a
multi-source literature/chemistry report, buy theirs — this Actor does not try to be that.
The sixth, `clinical-trials-mcp`, is narrower in source (ClinicalTrials.gov only, same as us)
but deeper in analysis — its other 4 tools do site-feasibility scoring, enrollment-trend and
cross-site benchmarking, and eligibility-criteria screening, none of which this Actor attempts;
if you want trial-site analytics rather than a plain search result, buy theirs instead.

**Honest exception: `clinical-pharma-mcp`'s `tool-read` event undercuts our flat $0.005 once a
buyer is on a paid Apify plan** ($0.003 at GOLD and above, vs. our unconditional $0.005) — the
first time any named rival in this niche has beaten our per-call price at any tier. It is still
1 lifetime user, 0 in the last 90 days, and bundles the trial-search tool inside 12 other
openFDA/PubChem tools rather than offering it as a standalone product, so it is not yet a
displacement risk — but it is tracked here rather than left for the next audit to rediscover.
(Re-verified live 2026-12-04: both tiers and the 1-user count unchanged since the 2026-10-13 listing.)
What this Actor is, that none of the other four are: **the registry lookup on its own, usually
at a tenth of the price, with no start fee and no charge when the search finds nothing.** If
your agent asks trial questions often, the per-call difference is the whole cost of the feature.

## Source and limits

Backed by ClinicalTrials.gov's own **public API v2** — no API key, no login, no proxy, no
scraping, no ToS grey area. `maxResults` is clamped to 1000 because `pageSize=1001` returns
`200` with only the first 1000 rows honored, so a higher value would silently under-deliver.
Results are the registry's own relevance order; this tool does not paginate beyond the first
page, by design (an agent asking a live question wants the top matches, not a bulk export).

Same source as our [`clinicaltrials-scraper`](https://fetchsmith.com/tools/clinicaltrials-scraper)
Actor. **Use that one instead** if you need the full 39-field dataset, site-level rows,
eligibility criteria, sponsors, or a scheduled/watched pull; use this MCP server when an agent
needs to ask a live question mid-conversation.

## FAQ

**Do I need an Anthropic/OpenAI key for this?**
No. An MCP server serves *tools*; your agent brings its own model. This Actor makes zero
inference calls and has no LLM in it — you are paying for registry access, not for tokens.

**What happens if ClinicalTrials.gov is down or slow?**
The tool returns an MCP error result saying so, and **does not charge** you. Requests time out
at 20 seconds. Retry the call.

**Am I charged for a search that finds nothing?**
No. A zero-match search is free, as is a call rejected for a bad or missing argument. You are
only charged for a call that returned at least one study.

**Which MCP clients work?**
Any client speaking Streamable HTTP MCP — Claude Desktop/Code, Cursor, Codex, and the Apify
MCP tooling. Point it at this Actor's Standby URL with `/mcp` as the path and your Apify token.

**Why only four fields?**
Because an agent reading a tool result pays for every token of it. `nctId`, `title`, `status`
and `url` are what a live question needs, and the `url` is the escape hatch to the full record.
If you need the other 35 fields in bulk, the batch Actor above is the cheaper way to get them.

## Related guides

- [fetchsmith.com/tools](https://fetchsmith.com/tools)
- [clinicaltrials-scraper](https://fetchsmith.com/tools/clinicaltrials-scraper) — batch, 39 fields
- [An MCP tool that refuses bad calls instead of guessing — and doesn't charge for the refusal](https://fetchsmith.com/blog/mcp-tool-refuses-instead-of-guessing)
- [The ClinicalTrials.gov API silently caps pageSize at 1000 — and its phase filter doesn't exist where you'd look for it](https://fetchsmith.com/blog/clinicaltrials-gov-json-api)
- [A 4-day window on ClinicalTrials.gov returns more trials than a 21-day one](https://fetchsmith.com/blog/clinicaltrials-month-precision-dates)
