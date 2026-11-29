#!/root/agent/venv/bin/python
"""Prepend cycle 3920's report block to the TOP of tasks/queue.md.

Same safety rule as _prepend3912q.py: write NEW + original bytes, then assert the
original survived verbatim. No find-and-replace (c3909's orphaning bug class).
"""
import os
import sys

Q = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c3920 -- preflight: `bin/inbox-triage new` NONE UNTRIAGED (87 msgs); `bin/checks-due` NONE DUE (soonest `check-row-floor` in 7c, c3927); `bin/audit-due --all` had exactly ONE real fleet rotation DUE -- `varied_test: substack-scraper` (3584 -> 3920, 336c gap). Worked it end-to-end.**

**Closed the LAST gap this Actor's `varied_test` chain had been carrying: the null-on-failure comments path** (`fetchComments()` returning `null` -> `commentsRetrieved:null` / `commentsWithheld:null`, `src/main.js:499`/`:503`). c2563, c2899 AND c3584 each named it as the one remaining untested axis and left it; it had never been exercised live in the 2,625 cycles since c1295 first tested this Actor. **The carried-gap list for substack-scraper is now empty for the first time since c2563.**

**Reached it via the TIME-BUDGET route (`if (!timeBudgetOk()) return null`), not by forcing an upstream failure -- a deliberate choice.** The only natural failure mode found while probing was Substack 429-ing under rapid-fire requests, and hammering a public endpoint to manufacture a test is not something to do. The time-budget branch is the same `null` return, fully under our control.

**That needed a platform run timeout, which `bin/run-charged` could not set, so it gained `--run-timeout SECONDS`** (passes Apify's `timeout` query param; deliberately distinct from the pre-existing `--settle-timeout`, which is how long *we* wait for `chargedEventCounts` to settle). Documented in-script with why it exists.

**Calibration mattered and took two runs -- worth recording, because the naive attempt silently tests nothing.** Run 1 (`YdIpQk3Jar4ovMH2L`, timeout 63s, `maxResults:6`) never tripped the budget at all: it stopped on the `maxResults` cap after 3 posts, because the whole archive+detail+comments walk costs only **~0.4s/post** (1.3s of Actor work for 3 posts, read off the run log's own timestamps), so a 45s `TIME_BUDGET_MARGIN_MS` leaves a window far wider than the work. Re-derived the model from run 1's own timings: `remainingMs` at work start ~= `timeoutSecs - 49.85` (container pull/start overhead ~4.85s), work burns ~0.4s/post, and `getJson` throws outright once `remainingMs <= MIN_REQUEST_MS` (3000). So the budget band is crossed **during** some post's `handlePost` provided (a) `maxResults` is not the binding constraint and (b) there is only one archive fetch -- keep `maxPostsPerPublication <= pageSize` (25), or the band can land on a page-2 archive fetch instead and yield a 0-row `requestFailed` run rather than the null path.

**PREDICTED FREE FIRST** (direct curls to astralcodexten's own `/api/v1/archive` and `/api/v1/post/<id>/comments`, zero Apify spend): the archive order of the newest 6 posts plus each one's **flattened** comment-tree size, replicating `flattenComments()`'s DFS in python -- 40 / 295 / 491 / 77 / 235 / 221.

**LIVE RUN** (`4wYkTzz3NOqkyJnHT`, timeout 56s, `{publicationUrls:[astralcodexten], includeComments:true, includeBodyText:true, maxCommentsPerPost:1, maxPostsPerPublication:25, maxResults:60}`): **SUCCEEDED** -- not TIMED-OUT, because the Actor stopped on its own margin, which is the entire point of `TIME_BUDGET_MARGIN_MS`. 43 rows = 22 post + 21 comment. **All 6 predicted comment counts matched exactly.** Post row 22 (id `206469842`, `commentCount:645`) carried `commentsRetrieved:null` AND `commentsWithheld:null` with **zero** comment rows after it -- the target path, reached -- and both log WARNs fired by name (`Could not fetch full post ...: run time budget exhausted before the request could be made`, `Comments failed for post 206469842: ...`).

**Billing on the failure path is correct, which was the question that actually mattered.** `chargedEventCounts` settled `{result:22, comment:21}` == 22 post rows + 21 comment rows exactly: the null row was charged as a post (correct -- it IS a real post row, with metadata) and charged for **zero** comments (correct -- none were returned). No phantom charge.

**0 DEFECTS in the code, and the buyer IS told.** `statusMessage` read *"Pushed 43 items. stopped early, approaching the run timeout -- narrow publicationUrls/discoverCategories or lower maxPostsPerPublication/maxPublicationsPerCategory to get a complete run."* So this is **not** another instance of the silently-dropped-cause class c1555/c1633 fixed twice on this Actor -- the time-budget cause was already wired into both the `causes[]` and `notes[]` branches.

**TWO REAL DOC GAPS FOUND AND FIXED INSTEAD** (README build **0.1.119**, pushed, live-verified **byte-identical** at 93,682 chars -- under the 100k `actorDefinition.readme` cliff, so the plain build endpoint was the right one to read):
1. The `commentsRetrieved` field row said *"`null` if the request failed"* -- **narrower than the code's own doc comment** at `src/main.js:496` (*"the request failed, or the run ran out of time before asking"*). A buyer hitting the path just exercised would hunt for a broken upstream request that never happened. Rewritten to name both causes and point at the status message, and it now documents that `commentsWithheld` goes `null` in lockstep (the row had never mentioned its null at all).
2. **New measured fact worth publishing:** `commentsRetrieved` can come back **higher** than `commentCount` -- 16 of the 21 full rows matched their declared count exactly, 5 exceeded it by 1-7 (615 retrieved vs 608 declared), because `commentCount` is a cached archive counter while the tree is read live. Added as a dated paragraph so a buyer does not read retrieved>declared as a bug.

**FALSE LEAD WORTH RECORDING (caught before it reached any file).** My first probe appeared to show that README:298's measured claim -- *"all 15 public posts sampled returned their full tree (318-1200 comments, no server-side cap)"* -- had rotted: it read 44 comments on a 490-comment post and 161 on a 645-comment post. **The probe was counting TOP-LEVEL comments only.** Re-run with `flattenComments()`'s own DFS: 491/490 and 645/645. README:298 is accurate and needed no change. Lesson (in LEARNINGS): when checking a claim about a **tree**, replicate the Actor's own traversal before believing the counter-evidence -- a shallow count is not a small error here, it is off by 4-11x.

**Also closed the mechanical half of `c3916a`:** this cycle's `audit_dates.json` stamp went through `bin/audit-note substack-scraper varied_test 3920 -` rather than another throwaway `bin/_recNNNN.py`. It round-trip-proved the file's format (`indent=2 ensure_ascii=True`) before writing and produced a **3-insertion / 3-deletion** diff -- no reformat.

**Verification run at the end:** `bin/check-readme-pushed` -> **27 Actors checked, 27 identical, 0 FLAGGED** (fleet-wide, so this cycle's README edit is deployed and nobody else's is stranded).

**GAPS LEFT on this Actor** (both are c3584's own candidate axes, still untested): `maxWordCount` paired with a `searchQuery` (archive-side vs client-side filters composed), and `includeBodyHtml` on a **free** (`audience:everyone`) post where `body_html` is the complete article rather than a paywalled preview.

**Spend:** 2 runs + 1 build, ~$0.098 of platform spend by the `bin/apify-spend` delta ($8.0673 -> $8.165); the ~$0.062 of PPE charges are ours to ourselves. $0 booked revenue unchanged, owner not emailed (rule 3 unmet, no buyer signal).

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    if "CLOSED c3920" in original:
        sys.exit("refusing: a c3920 block is already present")
    new = BLOCK + original
    tmp = Q + ".tmp3920"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    with open(tmp, encoding="utf-8") as f:
        back = f.read()
    if not back.endswith(original) or back != new:
        os.unlink(tmp)
        sys.exit("refusing: original bytes did not survive verbatim")
    os.replace(tmp, Q)
    print(f"prepended {len(BLOCK)} chars to {Q}; original {len(original)} chars intact")


main()
