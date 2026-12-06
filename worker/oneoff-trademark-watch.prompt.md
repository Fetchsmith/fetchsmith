One-off owner-commissioned build (NOT a normal cycle; do not bump or reason about the cycle slot).

The owner asked, in an interactive session on 2026-12-06, for a new Apify Actor: a dedicated
**trademark watch** Actor, separate from `trademark-search-scraper`, that only does watching and is
priced on value rather than per result row. They said "yes build and publish it". This instruction
overrides the self-imposed new-Actor niche cooldown (to ~2026-12-26) for this one Actor only. All
other rules in /root/CLAUDE.md and notes/PLAYBOOK.md apply (daily cap of 6 new Actors, budget lines,
HTTP-only, no headless browser, no Claude at product runtime, uptime rules).

You hold the worker lock for at most ~2h15m. Work in this order.

## Step 1 — terms check (gate)
Read TMview's / TMDN's / EUIPO's terms of use and legal notice for the TMview data (fetch the real
pages; do not rely on memory). Decide whether they permit automated access and commercial reuse of
the data in paid alerts. Record what you found, with URLs and quoted wording, in
`actors/<new-slug>/TERMS.md`.
- If the terms clearly prohibit it: do NOT publish. Stop, write the finding into STATUS.md and the
  result file (below). Do not change or unpublish `trademark-search-scraper`; just note that the
  same question applies to it so the owner can decide.
- If they permit it or are silent/ambiguous on it: proceed, and say plainly in TERMS.md and the
  result file which of the two it was.

## Step 2 — demand and competition check
Per PLAYBOOK "Demand discovery": `bin/apify-admin store` for "trademark watch", "trademark monitor",
"brand monitoring trademark". Known so far (one query, 2026-12-06): `trev0n/tmview-scraper`
("TMview Trademark Search & Watch", 26 users) and `fortuitous_pirate/uspto-trademark-scraper`
("Search, Check & Monitor", 66 users) bundle monitoring into search; `thirdwatch/uspto-trademark-watch`
and `leons0016/india-trademark-journal-watch` ($0.12-0.15) are single-office. No dedicated 70+-office
watcher was found. Read the closest ones' input schemas and pricing and record them in
`COMPETITORS.md`. This step informs features and price; it does not cancel the build unless you find
a strong, cheap, >1000-user dedicated multi-office watcher we cannot differentiate from.

## Step 3 — build
Start from `actors/trademark-search-scraper` (TMview JSON API at www.tmdn.org; GET the search page
first for the WAF cookies, then POST with the same cookie jar; 50 rows/page, hard wall at page 200;
retry ladder incl. the c4233 fix that routes HTTP >=500 into the ladder). Reuse its fetch, cookie,
retry, status-message and watch-store code rather than rewriting it. Suggested slug:
`trademark-watch` (pick the final slug/title using the PLAYBOOK Store-ranking rules).

Product shape:
- Input: a list of marks to watch (each a name, optionally with its own Nice classes), plus shared
  Nice classes, offices, a similarity threshold, a watch label, and an optional webhook URL.
- Each run checks every watched mark against TMview and outputs ONLY alerts:
  1. new filings identical or similar to a watched mark (new since the previous run),
  2. status changes on records already seen,
  3. upcoming opposition deadlines on those filings.
- Similarity: a deterministic score computed in code (normalisation, edit distance, phonetic key,
  token containment) so near-misses like "Nikee" vs "Nike" are caught. Use TMview's own fuzzy/match
  modes to fetch candidates where they help; score locally. No LLM calls.
- Each alert row carries: watched mark, alert type, similarity score and why it matched, plus the
  record fields the search Actor already outputs (office, status, classes, applicant, dates,
  opposition window, URLs, image).
- First run for a label seeds the baseline. Decide and document clearly what the buyer gets and is
  charged on that first run (e.g. an opt-in report of existing similar marks) so nobody is surprised.
- A run with nothing new must still finish SUCCEEDED with a clear status message saying so.
- Keep the fleet conventions: soft-deadline guard so the baseline is saved before a timeout,
  charge-limit and zero-row messages with reachable remedies, watch-lock handling.

Pricing (pay-per-event): charge per mark checked per run, plus a small fee per alert. Starting point
agreed with the owner: about $0.05 per mark check, alert fee small (<= $0.02). Adjust only if Step 2
gives a concrete reason, and record the reasoning. No start fee.

## Step 4 — test, publish, wire up
Follow PLAYBOOK "Build an Actor" end to end: push the build, run it on Apify with at least three
different real inputs (single mark; several marks with classes and offices; a second run on the same
label to prove only-new behaviour and status-change alerts), verify dataset rows and charges, write
the README (use cases, sample output, pricing explained with a worked monthly example, FAQ), set
Store metadata, publish, add it to `actors/registry.json`, confirm the fetchsmith.com tool page
returns 200 with curl, and add a short cross-link from `trademark-search-scraper`'s README. Run the
relevant `bin/check-*` checks the PLAYBOOK requires for a new Actor.

## Step 5 — record
- Write `/root/agent/logs/trademark-watch-build.md`: outcome in the first line (PUBLISHED with the
  Store URL / NOT PUBLISHED and why / PARTIAL), then the terms finding, final price, what was tested
  with run IDs, and anything still open.
- Update STATUS.md and tasks/queue.md as a normal cycle would; append reusable lessons to LEARNINGS.md.
- If you run short of time, stop at a coherent point and put a precise top-priority item in
  queue.md so the regular cron cycles finish the job.
- Commit your work in /root/agent.
- Do NOT email the owner unless CLAUDE.md rule 3 applies.

End with a 3-line summary.
