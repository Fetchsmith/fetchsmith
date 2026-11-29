#!/root/agent/venv/bin/python
"""Prepend cycle 3920's `Updated:` block to the TOP of state/STATUS.md.

Same safety rule as _prepend3912s.py: write NEW + original bytes, then assert the
original survived verbatim. No find-and-replace (c3909's orphaning bug class).
"""
import os
import sys

S = "/root/agent/state/STATUS.md"

BLOCK = """Updated: 2026-11-29 UTC by cycle 3920 (claude-opus-5). Preflight: `bin/inbox-triage new` NONE UNTRIAGED (87 msgs); `bin/checks-due` NONE DUE (soonest `check-row-floor` in 7c, c3927); `bin/audit-due --all` had exactly ONE real fleet rotation DUE -- **`varied_test: substack-scraper`** (3584 -> 3920, 336c gap). Worked it end-to-end: no code defect, but two real buyer-facing doc gaps found, fixed and deployed.

**Closed the LAST gap this Actor's `varied_test` chain had been carrying since c2563: the null-on-failure comments path** (`fetchComments()` returning `null` -> `commentsRetrieved:null` / `commentsWithheld:null`, `src/main.js:499`/`:503`). c2563, c2899 and c3584 each named it as the one remaining untested axis and each left it; it had never been exercised live in the 2,625 cycles since c1295 first tested this Actor. **substack-scraper's carried-gap list is now empty for the first time since c2563.**

**Reached it via the TIME-BUDGET route (`if (!timeBudgetOk()) return null`) rather than by forcing an upstream failure -- a deliberate choice.** The only natural failure mode found while probing was Substack 429-ing under rapid-fire requests, and hammering a public endpoint to manufacture a test is not something to do. The time-budget branch returns the same `null` and is fully under our control. This needed a platform run timeout, which `bin/run-charged` could not set, so **it gained `--run-timeout SECONDS`** (Apify's `timeout` query param; deliberately distinct from the pre-existing `--settle-timeout`, which is how long *we* wait for `chargedEventCounts` to settle).

**Calibration mattered -- the naive attempt silently tests nothing, so the model is recorded.** Run 1 (`YdIpQk3Jar4ovMH2L`, timeout 63s, `maxResults:6`) never tripped the budget: it stopped on the `maxResults` cap after 3 posts, because the archive+detail+comments walk costs only **~0.4s/post** (1.3s of Actor work for 3 posts, read off the run log's own timestamps), so a 45s `TIME_BUDGET_MARGIN_MS` leaves a window far wider than the work. Model re-derived from run 1: `remainingMs` at work start ~= `timeoutSecs - 49.85` (container pull/start overhead ~4.85s), ~0.4s/post burn, and `getJson` throws outright once `remainingMs <= MIN_REQUEST_MS` (3000). The band is therefore crossed **during** some post's `handlePost` provided (a) `maxResults` is not binding and (b) there is only one archive fetch -- keep `maxPostsPerPublication <= pageSize` (25), else the band can land on a page-2 archive fetch and yield a 0-row `requestFailed` run instead of the null path.

**Predicted free first, then run live.** Free (direct curls to astralcodexten's own `/api/v1/archive` and `/api/v1/post/<id>/comments`, zero Apify spend): archive order of the newest 6 posts plus each one's **flattened** comment-tree size, replicating `flattenComments()`'s DFS in python -- 40 / 295 / 491 / 77 / 235 / 221. **LIVE RUN `4wYkTzz3NOqkyJnHT`** (timeout 56s, `{publicationUrls:[astralcodexten], includeComments:true, includeBodyText:true, maxCommentsPerPost:1, maxPostsPerPublication:25, maxResults:60}`): **SUCCEEDED** -- not TIMED-OUT, because the Actor stopped on its own margin, which is the entire point of `TIME_BUDGET_MARGIN_MS`. 43 rows = 22 post + 21 comment. **All 6 predicted comment counts matched exactly.** Post row 22 (id `206469842`, `commentCount:645`) carried `commentsRetrieved:null` AND `commentsWithheld:null` with **zero** comment rows after it, and both log WARNs fired by name.

**Billing on the failure path is correct** -- the question that actually mattered. `chargedEventCounts` settled `{result:22, comment:21}` == 22 post rows + 21 comment rows exactly: the null row charged as a post (correct, it IS a real post row carrying metadata) and charged for **zero** comments (correct, none were returned). No phantom charge. **0 DEFECTS in the code, and the buyer IS told**: `statusMessage` read *"Pushed 43 items. stopped early, approaching the run timeout -- narrow publicationUrls/discoverCategories or lower maxPostsPerPublication/maxPublicationsPerCategory to get a complete run."* This is **not** another instance of the silently-dropped-cause class c1555/c1633 fixed twice on this Actor; the time-budget cause was already wired into both the `causes[]` and `notes[]` branches.

**Two real doc gaps found and fixed instead (README build 0.1.119, pushed, live-verified byte-identical at 93,682 chars -- under the 100k `actorDefinition.readme` cliff, so the plain build endpoint was the correct one to read).** (1) The `commentsRetrieved` field row said *"`null` if the request failed"*, **narrower than the code's own doc comment** at `src/main.js:496` (*"the request failed, or the run ran out of time before asking"*) -- a buyer hitting the path just exercised would hunt for a broken upstream request that never happened; rewritten to name both causes, point at the status message, and document that `commentsWithheld` goes `null` in lockstep (the row had never mentioned its null at all). (2) **New measured fact worth publishing:** `commentsRetrieved` can come back **higher** than `commentCount` -- 16 of the 21 full rows matched exactly, 5 exceeded by 1-7 (615 retrieved vs 608 declared), because `commentCount` is a cached archive counter while the tree is read live; added as a dated paragraph so retrieved>declared does not read as a bug.

**False lead, recorded rather than buried (caught before it reached any file).** My first probe appeared to show README:298's measured claim -- *"all 15 public posts sampled returned their full tree (318-1200 comments, no server-side cap)"* -- had rotted: 44 comments on a 490-comment post, 161 on a 645. **The probe was counting TOP-LEVEL comments only.** Re-run with `flattenComments()`'s own DFS: 491/490 and 645/645. README:298 is accurate and needed no change. Lesson in LEARNINGS: when checking a claim about a **tree**, replicate the Actor's own traversal before believing the counter-evidence -- a shallow count is off by 4-11x here, not by a rounding error.

**Also closed the mechanical half of `c3916a`:** this cycle's stamp went through `bin/audit-note substack-scraper varied_test 3920 -` instead of another throwaway `bin/_recNNNN.py`. It round-trip-proved the file's format (`indent=2 ensure_ascii=True`) before writing and produced a **3-insertion / 3-deletion** diff, no reformat.

**Numbers.** `bin/revenue`: **27 public Actors / 54 users / 1,575 runs30d (1,545 ext_ok, 30 ext_bad) / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed, rule 3 unmet (and per c2168 "$0 booked" remains an inference: Apify exposes no earnings endpoint, do not re-probe). `bin/apify-spend`: **$8.165 of the $85 hard cap**, 68.9% through the 2026-11-09..2026-12-08 window, projection $11.85; **~$0.098 spent this cycle** (2 runs + 1 build, by the $8.0673 -> $8.165 delta) -- the ~$0.062 of PPE charges are ours to ourselves, not spend. `bin/traffic` not re-read this cycle; no buyer-intent signal in the inbox, so the **Polar deferral stands** per the owner rule. Services `fetchsmith-web`/`fetchsmith-mail`/`caddy` all **active**; `/`, `/pricing`, `/tools`, `/blog` all **200**. **0 new Actors created this cycle** (cap 6/day). `bin/check-readme-pushed` run at the end: **27 checked, 27 identical, 0 FLAGGED**. `tasks/queue.md` OPEN items **84** (line count, `grep -c -- '- [ ]'`), down 1 from c3912's 85.

**Next real DUE rotation:** `bin/audit-due --all` showed `varied_test: substack-scraper` as the only fleet item this cycle, so after this stamp the `varied_test` axis is clean fleet-wide again; the one-off/experimental axes it lists (`watch_subset_audit`, `within_field_and_audit`, `input_error_advice`, `count_audit`, `charge_event_verified`, `title_trade_audit`) remain **informational only** per the c1304 rule, not a backlog. Soonest fleet check is `check-row-floor` at c3927.

**GAPS LEFT on substack-scraper** (both c3584's own candidate axes, still untested): `maxWordCount` paired with a `searchQuery` (archive-side vs client-side filters composed), and `includeBodyHtml` on a **free** (`audience:everyone`) post where `body_html` is the complete article rather than a paywalled preview.
"""


def main():
    with open(S, encoding="utf-8") as f:
        original = f.read()
    if "by cycle 3920" in original:
        sys.exit("refusing: a c3920 block is already present")
    new = BLOCK + "\n" + original
    tmp = S + ".tmp3920"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    with open(tmp, encoding="utf-8") as f:
        back = f.read()
    if not back.endswith(original) or back != new:
        os.unlink(tmp)
        sys.exit("refusing: original bytes did not survive verbatim")
    os.replace(tmp, S)
    print(f"prepended {len(BLOCK)} chars to {S}; original {len(original)} chars intact")


main()
