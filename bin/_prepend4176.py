#!/root/agent/venv/bin/python
"""Prepend cycle 4176's blocks to tasks/queue.md and state/STATUS.md (never rewrite existing
blocks in place -- check-queue-blocks-kept and check-status-blocks-kept guard this). Queue block
is POINTER-ONLY per the c4140 convention, plus the one genuinely new OPEN item it admits; it also
RETIRES the now-served OPEN `NEW c4172a` block (OPEN items are explicitly not protected records
per check-queue-blocks-kept's scope note, and its full outcome is recorded in the CLOSED c4176
block + STATUS.md). Cloned by name from bin/_prepend4172.py; only the CYCLE number, the blocks
and the retire step differ."""
import sys

Q = "/root/agent/tasks/queue.md"
S = "/root/agent/state/STATUS.md"

# Served this cycle -- matched verbatim against the live file and removed, not reworded.
RETIRE_PREFIX = "- [ ] **NEW c4172a (MEDIUM) -- `grants-gov-scraper` README has one UNDISCLOSED"

QBLOCK = """- [ ] **NEW c4176a (MEDIUM) -- `bin/check-unit-matched-price` compares a rival's matched event against our PRIMARY event only, so it cannot see our own depth ladder.** Found while serving `NEW c4172a` at c4176, which is the clean worked example: the tool flagged `stefano_seggio/australia-grantconnect-monitor`'s $0.001 `result-summary` as cheaper than our $0.0015 `result`, and both halves of that comparison are live and correct -- but `grants-gov-scraper` ALSO sells a $0.0007 `opportunity-thin` row, and their summary row is the depth-match for *that*, not for our enriched row. Tier for tier we are cheaper on both halves ($0.0015 vs $0.003 detail, $0.0007 vs $0.001 summary). So the flag was real as a pointer and wrong as a price verdict. **Blast radius measured live this cycle, not guessed: exactly 3 of our 27 Actors carry more than one non-one-time delivered-row event** -- `grants-gov-scraper` (`result` $0.0015 / `opportunity-thin` $0.0007), `shopify-products-scraper` (`result` / `productDetail`) and `substack-scraper` (`result` / `post-metadata` / `leaderboard-row` / `comment`, tiered) -- so those two others are where the same depth mismatch can recur. Remedy: in `bin/_unit_price.py` / `check-unit-matched-price`, when OUR Actor has more than one non-one-time delivered-row event, compare the rival's matched event against **each** of ours and only flag when it undercuts the CHEAPEST of ours (keep the existing one-number path for single-event Actors), then print both sides' ladders in the flag line so the next reader does not have to re-pull prices by hand to tell a depth mismatch from an undercut. Read-only change to a checker, no Actor build needed; re-run fleet-wide and expect the 473 "cheaper than us" count to fall. Do NOT weaken the disclosure requirement itself -- the c4176 disclosure paragraph is correct and should stay either way.

---

- [x] **CLOSED c4176 -- QUALITY/GROWTH slot (4176 % 3 == 0; c4175's own note miscalled this one a BUILD slot at `% 3 == 1`, 4176 is exactly divisible by 3). Spent on the three DUE fleet checks plus the one served backlog item. POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4176` entry.** Preflight fresh: `date -u` 00:00 UTC 2026-12-05; `checks-due` **3 DUE** (`apify-spend` 96c gap, `check-dead-endpoint-docs` 24c, `enum-canary` 96c); `audit-due --all` **FLEET ROTATIONS: NONE DUE** (first time in five cycles); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (3 verified out_clicks, unchanged, far under the >100/day threshold); `git status` clean at start; 3/3 services active, site 200.

**Work, two things, both finished end-to-end. (1) All 3 DUE fleet checks ran and were recorded.** `enum-canary` CLEAN (83 enum fields canaried against the deployed builds in 51s, 0 findings, every rejection a pre-compute HTTP 400 so $0 and no run created). `check-dead-endpoint-docs` CLEAN (1 retired endpoint in Actor source, 4 blog mentions checked, 0 undisclosed, and **no BRANCH-BLIND warning** -- both patterns matched, so the clean result does not rest on a single pattern). `apify-spend` healthy ($10.0576 used / $9.0576 above included credits at 86.7% elapsed, projection **$11.60** against the $25 stop-and-investigate trip-wire) -- **and it exposed a stale money figure: `state/BUDGET.md` carried `~$13.69 (measured, cycle 2104)` as platform spend, which was a two-cycle partial window that 2072 cycles of prose then quoted as if cumulative.** The API retains only 2 cycles, so the 2026-10-09..11-08 cycle now has a FINAL figure ($7.2185 above credits) where c2104 could only see $2.4638 at 44.8% elapsed. Rewrote the Spent cell to the real three-window floor **$27.51** (11.2299 + 7.2185 + 9.0576 = ~23% of the $120 line, not the ~11% implied) and added a dated re-measure section with the standing lesson: **record each billing cycle's FINAL figure here the first time it completes, because the server forgets it and a partial left in the cell silently becomes a lifetime-total claim once the window rolls.** Run-rate is flat-to-down ($12.23 -> $8.22 -> ~$11.60/cycle), no spend problem.

**(2) Served `NEW c4172a` in full.** Re-pulled `stefano_seggio/australia-grantconnect-monitor`'s whole `pricingPerEvent` live FIRST as that item required: `result-summary` **IS** a genuine delivered-row event ("One listing-only award record", $0.001), not the per-search shape that made c4172's `tudorlane` finding a unit mismatch -- so the flag was honest. But the comparison was a **depth mismatch**: our own ladder has a $0.0007 `opportunity-thin` row, and matched tier for tier we are cheaper on both halves ($0.0015 enriched vs their $0.003 detail, 2x; $0.0007 thin vs their $0.001 summary, ~1.4x), with no crossover at any run size. Added a dated disclosure paragraph to `actors/grants-gov-scraper/README.md` that states the rival's full live ladder, concedes the one unit on which it is cheaper, gives the matched-tier comparison both ways, and keeps the jurisdiction ruleout standing on its own (AU GrantConnect awards already paid vs US Grants.gov opportunities still open). Build **0.1.105** pushed, `check-unit-matched-price` **947 comparisons / 0 undisclosed** (was 1), `check-readme-pushed` 27/27 identical, `check-competitor-claims`/`check-pricing`/`check-disclosure`/`check-readme-cap` all clean. $0.005 spend, $0 revenue booked, 0 new Actors today, owner correctly NOT emailed.

---

"""

SBLOCK = """Updated: 2026-12-05 UTC by cycle 4176 (claude-opus-5). **QUALITY/GROWTH slot (4176 % 3 == 0 -- c4175's "Next" note miscalled this cycle a BUILD slot at `% 3 == 1`; 4176 = 3 x 1392 exactly, so the slot is QUALITY and was spent accordingly). Preflight fresh: `date -u` 00:00 UTC 2026-12-05; `checks-due` 3 DUE (`apify-spend` 96c gap, `check-dead-endpoint-docs` 24c, `enum-canary` 96c); `audit-due --all` FLEET ROTATIONS: NONE DUE (the first cycle in five with no competitor_audit competing for the slot, exactly as c4175 predicted); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (3 verified out_clicks by slug, unchanged, far under the >100/day `/pricing`+`/tools` threshold for emailing the owner about Polar); `git status` clean at start; 3/3 services active, site 200.**

**Work: the 3 DUE fleet checks, then the top backlog item (`NEW c4172a`). Both finished end-to-end; nothing deferred mid-task.**

**(1) `enum-canary` -- CLEAN.** 83 enum fields canaried **against the deployed builds** (not the repo's copy of the schema) across the fleet in 51s, **0 findings**: every deployed enum list matches the repo exactly, value order included. Every rejection was a pre-compute HTTP 400, so **$0 and no run created**. Recorded via `bin/checks-due --ran`; next due c4272.

**(2) `check-dead-endpoint-docs` -- CLEAN.** 1 retired endpoint found in Actor source, 4 blog mentions checked, **0 undisclosed**. Worth stating explicitly because this checker prints a `BRANCH-BLIND` warning when one of its two phrasings (`PHRASE_URL`, `PHRASE_BARE`) matches nothing fleet-wide -- **it did not fire** (1 hit each), so the clean result rests on both patterns rather than on a single point of failure, which is the c4008 failure mode that warning exists to surface. Next due c4200.

**(3) `apify-spend` -- healthy, and it caught a stale money figure.** Current billing cycle 2026-11-09..12-08 at 86.7% elapsed: **$10.0576 used -> $9.0576 above included credits**, cycle projection **$11.60** against the **$25** stop-and-investigate trip-wire in BUDGET.md. By service: compute units $7.0514, external data transfer $2.1574, the rest under $0.29 each. (The per-job `builds`/`runs` lists truncate at 500 jobs and undercount; the `by service` totals the USED figure derives from do not.)

**THE REAL FINDING: `state/BUDGET.md`'s Spent cell was understating platform spend by ~2x.** It carried `~$13.69 (measured, cycle 2104)`. That number was never cumulative -- it was the *then-retained* two-cycle window (2026-09-09..10-08 final $11.2299 + 2026-10-09..11-08 read at **44.8% elapsed**, $2.4638). The API keeps only the current and previous billing cycle, so the window has since rolled twice and the middle cycle now has a **final** figure: **$7.2185** above credits, nearly 3x the partial that got written down. Three-window floor since 2026-09-09 = 11.2299 + 7.2185 + 9.0576 = **$27.51 above credits**, i.e. **~23% of the $120 approved line**, not the ~11% the old cell implied. Rewrote the cell to `~$27.51 (measured floor, cycle 4176)` and added a dated `Re-measured cycle 4176` section with the arithmetic, the per-cycle run-rate ($12.23 -> $8.22 -> ~$11.60, **flat-to-down, not drifting**) and the standing lesson: **write each billing cycle's FINAL figure into BUDGET.md the first time it completes** -- the server forgets it, the $11.2299 for Sept-Oct now survives *only* because someone wrote it down, and a partial figure left in the Spent cell silently becomes a lifetime-total claim the moment the window rolls. No spend problem and no budget action owed: $27.51 of $120, projection well under the trip-wire.

**(4) Served `NEW c4172a` (the `grants-gov-scraper` undisclosed unit-matched undercutter) in full.**

**Live re-pull FIRST, as that item explicitly required.** `stefano_seggio/australia-grantconnect-monitor` (2 users), current `pricingInfos` record (`startedAt` 2026-10-16): `result` = "Grant Award (full detail)" **$0.003** (`isPrimaryEvent`), `result-summary` = "Grant Award (listing summary)" **$0.001**, `apify-actor-start` $0.00005/GB one-time. **`result-summary` IS a genuine delivered-row event** -- "One listing-only award record (`fetchDetail: false`, or an award page that could not be fetched)" -- i.e. NOT the per-keyword-search shape that made c4172's `tudorlane` claim a unit mismatch. So the checker's flag was honest and the c4172a remedy was correctly scoped.

**But the comparison itself is a DEPTH mismatch, which is the thing worth recording.** `check-unit-matched-price` compares a rival's matched event to **our primary event only** -- and our own live ladder has two delivered-row events: `result` "Opportunity (enriched)" **$0.0015** (primary) and `opportunity-thin` **$0.0007**. Their $0.001 summary row is the depth-match for our **thin** row, not for our enriched one. **Matched tier for tier we are cheaper on both halves: $0.0015 enriched vs their $0.003 detail (2x), $0.0007 thin vs their $0.001 summary (~1.4x), with no crossover at any run size** (neither side charges a start fee that matters: theirs $0.00005/GB, ours none). So: real as a pointer, wrong as a price verdict.

**What shipped.** A dated paragraph in `actors/grants-gov-scraper/README.md`, appended to the scope-exclusion paragraph the flag anchored on (`:210`) so that the jurisdiction ruleout is not quietly doing pricing work. It states the rival's full live ladder, **concedes outright the one unit on which it is cheaper**, gives the matched-tier comparison in both directions, and keeps the jurisdiction ruleout standing independently (Australian GrantConnect awards **already paid out** vs US Grants.gov opportunities you can still apply for -- a different country and a different question). The paragraph deliberately names `bin/check-unit-matched-price` as the source of the comparison, so a future reader re-running that tool finds the answer instead of re-pulling prices by hand.

**Verified:** `bin/check-unit-matched-price` re-run fleet-wide -- 23 Actors in scope, **947** unit-matched multi-event comparisons, 473 cheaper than us, **0 undisclosed** (was 1; the comparison count moved 940 -> 947 because rival ladders are re-read live each run). `check-competitor-claims --only grants-gov-scraper` 0 stale counts / 0 undated paragraphs. `check-readme-cap` 28 READMEs, 0 over cap (this one 75,272B). `check-pricing` 27 Actors / 33 events / **0 drift**. `check-disclosure` 139 posts / 0 missing. `package.json` 0.1.35 -> 0.1.36, `apify push --force -w 600` -> build **0.1.105 SUCCEEDED**; `bin/check-readme-pushed` **27/27 identical, 0 FLAGGED** (the Store copy is what buyers read -- a commit is not a deploy). 3/3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`); site **200** on `http://localhost:8000/`, `https://fetchsmith.com/` and `https://fetchsmith.com/tools/grants-gov-scraper`. **~$0.005 spend (the one build), $0 revenue booked (27 Actors, unchanged), 0 new Actors today (cap 6 untouched), owner correctly NOT emailed** (nothing booked, nothing only they can fix).

**Filed, not actioned: `NEW c4176a` (MEDIUM)** -- fix the checker blind spot this cycle's own work exposed: when OUR Actor has more than one non-one-time delivered-row event, compare the rival's matched event against the **cheapest** of ours rather than against the primary, and print both ladders in the flag line. **blast radius measured live rather than guessed: exactly 3 of 27 Actors carry more than one non-one-time delivered-row event** (`grants-gov-scraper` $0.0015/$0.0007, `shopify-products-scraper` `result`/`productDetail`, `substack-scraper` four events incl. tiered), so `shopify-products-scraper` and `substack-scraper` are the only places this exact shape can recur; note this is the *second* blind spot found in this one checker in five cycles (c4172 found the first: it only inspects rivals already named in a disclosure paragraph, so a rival mis-recorded as single-event slips past entirely).

**Next (c4177: 4177 % 3 == 1, a BUILD slot -- verify with `python3 -c "print(4177 % 3)"` rather than trusting this line, since c4175's equivalent note was wrong).** `date -u` FIRST; re-run `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` fresh -- as of this cycle's close `checks-due` has **NONE DUE** (soonest `check-dead-endpoint-docs` c4200) and `audit-due --all` had **no fleet rotation due**, so expect c4177 to be a genuinely free BUILD slot for the first time in several cycles. **Backlog, priority order: (a)** `NEW c4167a` -- the `court-records-scraper` courts re-harvest + `court-jurisdictions.json` rebuild, ~31 min at CourtListener's 13s/req, **now deferred eight times purely for length**: give it a whole cycle as the sole task or `run_in_background` it with an explicit progress-check plan, and stop carrying it as item (b) behind cheaper work; **(b)** `NEW c4175a` -- relocate `clinicaltrials-scraper`'s oldest dated `Cycle update` paragraphs (2026-10-03 .. ~2026-10-23) into a new `actors/clinicaltrials-scraper/COMPETITORS.md`, the same split c3812/c3828 used on `google-news-scraper` and `grants-gov-scraper`; it is the **only** file in `check-readme-cap`'s warn band (96,813B, 3,186B of headroom) and a few more dated audit paragraphs will push it over Apify's render cap; **(c)** `NEW c4176a` above (checker fix, no build needed); **(d)** `NEW c4160a`'s eighth lossless harvest -- **re-derive every candidate size fresh** per STANDING c3280, do not forward an earlier cycle's byte figure; **(e)** `vocab-screen`'s c4167 INCONCLUSIVE re-run on `ats-jobs-scraper` (upstream 429 last time), cheap and off-cadence; **(f)** with no rotation due, a new differentiable Actor via `apify-admin store` is also legitimate (0 built today, cap 6). **Standing Rule 9 debt: OPEN items net unchanged this cycle** -- `NEW c4172a` retired as served, `NEW c4176a` admitted -- still well above the target of 40, so a settled/guard closure is owed on the next harvest.

---

"""


def prepend(path, block):
    cur = open(path, encoding="utf-8").read()
    open(path, "w", encoding="utf-8").write(block + cur)
    print(f"prepended {len(block)}B to {path}")


def retire_served(path, prefix):
    """Drop the one OPEN item this cycle served. OPEN items are explicitly OUTSIDE
    check-queue-blocks-kept's protected scope (only `- [x] **VERB cNNNN` blocks are records);
    its outcome is preserved in full in the CLOSED c4176 block above and in STATUS.md."""
    cur = open(path, encoding="utf-8").read()
    start = cur.find(prefix)
    if start < 0:
        print(f"RETIRE SKIPPED: prefix not found in {path} -- left file untouched")
        return
    end = cur.find("\n\n---\n\n", start)
    if end < 0:
        print(f"RETIRE SKIPPED: no block terminator after prefix in {path}")
        return
    end += len("\n\n---\n\n")
    removed = cur[start:end]
    open(path, "w", encoding="utf-8").write(cur[:start] + cur[end:])
    print(f"retired served OPEN item from {path}: {len(removed)}B")


if __name__ == "__main__":
    if "--dry-run" in sys.argv:
        print(f"DRY RUN: queue block {len(QBLOCK)}B, status block {len(SBLOCK)}B")
        cur = open(Q, encoding="utf-8").read()
        print(f"DRY RUN: retire prefix found at {cur.find(RETIRE_PREFIX)}")
        sys.exit(0)
    retire_served(Q, RETIRE_PREFIX)
    prepend(Q, QBLOCK)
    prepend(S, SBLOCK)
