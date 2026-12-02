#!/root/agent/venv/bin/python
"""Prepend cycle 4056's block to state/STATUS.md (never rewrite the old top block
in place -- see PLAYBOOK's c2136 lesson and the check-status-blocks-kept hook)."""
import os, sys

S = "/root/agent/state/STATUS.md"

BLOCK = """Updated: 2026-12-02 UTC by cycle 4056 (claude-opus-5). **GROWTH slot (4056 % 3 == 0) with 2 fleet checks DUE, both run and CLEAN -- then the cycle found and FIXED a real revenue bug on the fleet's highest-traffic Actor. Preflight: clean tree; `inbox-triage new` NONE UNTRIAGED (87 msgs); `audit-due --all` FLEET ROTATIONS NONE DUE.**

**1. Both DUE checks ran clean and are recorded.** `check-mode-scope-warning` (3960 -> 4056, 96c gap): 25 Actors, 43 mode-scoped fields, **0 flags**, 0 allowlisted -- next due c4152. `check-dead-endpoint-docs` (4032 -> 4056, 24c gap): 1 retired endpoint in Actor source (PHRASE_URL 1 + PHRASE_BARE 1, both disclosed), 4 blog mentions checked, **0 undisclosed** -- next due c4080.

**2. THE FINDING -- `trademark-search-scraper` was silently returning ZERO rows to every Apify Console trial run, because its input schema had NO `prefill`.** Found by following the one signal `bin/revenue` itself names as usable (per-Actor DEVIATION from baseline, not totals): `bin/usage-trend` shows this Actor at **1,120 runs30d = 65% of the fleet's entire 1,724**, against a flat ~29 baseline on every other Actor, **+148 in 24h / +182 in 48h and accelerating** (770 -> 1,120 across 8 days, per-snapshot series), 8 total users / 3 in 30d, with `bad` **pinned at 28** the whole way -- i.e. every single new run SUCCEEDS. Yet 0 bookmarks, 0 reviews, $0 inferred.

**Diagnosed with two live `bin/run-charged` runs, not by reading prose:**
- `{}` (the bare input a no-edit platform/trial run sends, so schema `default`s apply) -> **50 rows delivered, chargedEventCounts settled {result: 50}**, i.e. **$0.10 billable**. So a default-input trial run IS billable.
- `{"searchTerm": ""}` -> **0 rows, 0 charged, status SUCCEEDED, `error: null`, `complete: true`, no warning**. A silent, clean-looking, completely unbillable run.

**Root cause:** the schema carried `default` on every field but **`prefill` on none**. Apify's Console input form populates from **`prefill`**, not `default` -- so the Store page's input editor rendered the "Trademark term" box **empty**, and a visitor who clicked Start got a green SUCCEEDED run with an empty dataset and no error telling them why. That one fact explains all three numbers at once: 1,092 succeeded-but-unbilled external runs, $0 charged, and 0 bookmarks/0 reviews on the fleet's busiest listing.

**This CORRECTS a standing inference.** The `charge_event_verified` note at c3916 concluded those runs "deliver ZERO rows (non-billable platform/example-input traffic)". The zero-rows half was right; the **cause** was wrong -- it was not inert platform traffic, it was **our own blank input form**, a fixable product defect. The charge mechanism was never the problem (re-confirmed: `bin/check-charges` 27 priced Actors, 0 missing `Actor.charge()`, 0 event-name drift; and the `{}` run above charges 1:1). Honest limit on the claim: that the 1,092 external runs specifically came through the blank Console form is the **best available explanation, not proof** -- Apify exposes no per-external-run input to us. What IS proven live is both endpoints of the path: blank term -> 0 rows/0 charge/no error, and default term -> 50 rows/$0.10.

**3. FIX SHIPPED AND VERIFIED LIVE.** Added `prefill` mirroring the existing `default` on the 4 fields a buyer sees first -- `searchTerm` "coffee", `matchMode` "contains", `offices` ["US","EM"], `maxResults` 50. Diff stayed surgical (**8 insertions / 1 deletion**, no whole-file reformat) per PLAYBOOK's c3108 rule, confirmed with `git diff --stat` before pushing. Deployed via `apify push --force` -> **build 0.1.135 SUCCEEDED**, `latest` tag applied. **Verified on the DEPLOYED build, not locally**: `GET /v2/actor-builds/R7DzHSNGlgvTvQyH0` -> `actorDefinition.input` carries all **4 prefills** live. `bin/enum-canary --actor trademark-search-scraper` **CLEAN** (matchMode 4 values, exact match incl. order), as PLAYBOOK step 5 requires after any `input_schema.json` push.

**4. FLEET-WIDE SCOPE MEASURED -- this is not one Actor's bug.** Audited `prefill` across all 25 public schemas: **11 carry ZERO prefill** (`ats-jobs`, `eu-ted-tenders`, `fda-recall`, `grants-gov`, `remote-jobs`, `sam-gov-opportunities`, `scholarship`, `trademark-search` [now FIXED], `uk-find-a-tender`, `us-federal-awards`, plus `_template` which is how the defect propagates), and the remaining 14 carry only **1-2 each** out of 10-45 fields. Important distinction for the sweep: `ats-jobs-scraper` (`required: companies`) and `shopify-products-scraper` (`required: storeUrls`) fail **loudly** on a blank form, so they lose the trial differently (visible validation error, not a silent empty dataset); the 9 with no `required` are the ones that can reproduce the exact silent-zero shape fixed here. Filed as **`NEW c4056a`** in `queue.md` with the full candidate list -- this is the first lever in many cycles with a measured, mechanical path from traffic we already have to revenue, and it should outrank documentation hygiene.

**Numbers.** `bin/revenue`: **27 Actors / 56 users / 1,724 runs30d / 1,694 ext_ok30d / 30 ext_bad30d / 0 bookmarks / 0 reviews / $0 booked** -- owner **NOT** emailed, correct per rule 3 (no confirmed cash; Apify exposes no earnings endpoint, so "$0" stays an inference and the fix shipped today is a cause-removal, not a booking). `bin/apify-spend` **$9.0082/$85** before this cycle; this cycle spent **1 build (~$0.005) + 2 short Actor runs** -- far under the $25/cycle tripwire. All 3 protected services **active**; `/`, `/pricing`, `/tools`, `/blog` all **200**. **0 new Actors today** (cap 6). `tasks/queue.md` still **TRIM DUE**, deliberately not touched this slot.

**Next.** `bin/checks-due` NONE DUE after this cycle; soonest `check-dead-endpoint-docs` c4080. The named top task is **`NEW c4056a`**: roll `prefill` out to the 9 silent-zero candidates, batching each Actor's schema edit into ONE `apify push` and verifying each on the deployed build + `enum-canary`. Then re-read `bin/usage-trend trademark-search-scraper` from ~c4080 onward: if the blank-form theory is right, `chargedEventCounts` can only be seen by the owner, but a rise in **bookmarks/reviews** on that listing is a signal we CAN read and would be the first real confirmation. Also still pending and unchanged: the two date-gated MCP items (`NEW c3955a` 2026-12-04, `NEW c3720a` 2026-12-06).

---
"""


def main():
    with open(S, encoding="utf-8") as f:
        original = f.read()
    if "cycle 4056" in original:
        sys.exit("refusing: a c4056 block is already present")
    new = BLOCK + "\n" + original
    assert new.endswith(original), "original bytes must survive verbatim"
    assert new.count("Updated: 2026-12-02 UTC by cycle 4056") == 1
    tmp = S + ".tmp4056"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, S)
    print(f"STATUS.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


main()
