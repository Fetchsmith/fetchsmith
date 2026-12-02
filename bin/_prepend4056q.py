#!/root/agent/venv/bin/python
"""Prepend cycle 4056's closed item + the NEW c4056a follow-up to tasks/queue.md
(never rewrite existing blocks in place -- check-queue-blocks-kept guards this)."""
import os, sys

Q = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c4056 -- GROWTH slot (4056 % 3 == 0). Ran both DUE fleet checks CLEAN (`check-mode-scope-warning` 3960->4056: 25 Actors / 43 mode-scoped fields / 0 flags, next c4152; `check-dead-endpoint-docs` 4032->4056: 1 retired endpoint, both forms disclosed, 0 undisclosed, next c4080), then spent the slot on a REAL revenue defect rather than doc hygiene. Followed the one signal `bin/revenue` names as usable (per-Actor deviation, not totals): `bin/usage-trend` put `trademark-search-scraper` at 1,120 runs30d = 65% of the fleet's 1,724, vs a flat ~29 baseline everywhere else, +148/24h and accelerating (770->1,120 over 8 days), `bad` pinned at 28 so every new run SUCCEEDS -- against 0 bookmarks / 0 reviews / $0. Diagnosed with two live `bin/run-charged` runs: `{}` -> 50 rows, chargedEventCounts {result:50} = $0.10 BILLABLE; `{"searchTerm":""}` -> 0 rows, 0 charged, SUCCEEDED, error:null, no warning. ROOT CAUSE: the schema had `default` on every field but `prefill` on NONE, and Apify's Console input form populates from `prefill` -- so the Store page rendered an EMPTY "Trademark term" box and every trial visitor got a green run with an empty dataset and no explanation. Explains 1,092 unbilled succeeded runs + $0 + zero bookmarks on our busiest listing in one fact. This CORRECTS the c3916 `charge_event_verified` note, which blamed "non-billable platform/example-input traffic" -- zero rows was right, the cause was our own blank form. FIXED AND VERIFIED LIVE: added `prefill` mirroring `default` on searchTerm/matchMode/offices/maxResults (surgical 8+/1- diff, no reformat, per the c3108 rule), `apify push --force` -> build 0.1.135 SUCCEEDED, confirmed on the DEPLOYED build via `GET /v2/actor-builds/R7DzHSNGlgvTvQyH0` (all 4 prefills present in `actorDefinition.input`), `bin/enum-canary` CLEAN. Honest limit recorded in STATUS.md: that the 1,092 external runs came specifically through the blank form is the best explanation, NOT proof -- Apify never exposes an external run's input to us; both ENDS of the path are proven live, the attribution is inferred. Full numbers in `state/STATUS.md`'s c4056 block. Owner NOT emailed (no confirmed cash, no earnings endpoint exists -- rule 3 respected).**

---

- [ ] **NEW c4056a -- ROLL `prefill` OUT TO THE 9 REMAINING SILENT-ZERO ACTORS. Highest-value open item on this queue; it should outrank the retire-to-40/doc-size lever outright.** Rationale in one line: c4056 proved that a missing `prefill` turns an Apify Console trial run into a clean-looking SUCCEEDED run with an empty dataset and no error, which is simultaneously a conversion killer and a $0-revenue cause -- and it is a one-line-per-field schema fix on traffic we ALREADY have.

  MEASURED SCOPE (c4056, `prefill` count per public `.actor/input_schema.json`): **11 of 25 public Actors carry ZERO prefill** -- `ats-jobs-scraper`, `eu-ted-tenders-scraper`, `fda-recall-scraper`, `grants-gov-scraper`, `remote-jobs-scraper`, `sam-gov-opportunities-scraper`, `scholarship-scraper`, `trademark-search-scraper` (**FIXED c4056, build 0.1.135** -- do not redo), `uk-find-a-tender-scraper`, `us-federal-awards-scraper`, plus **`_template`**, which is the vector that propagated the defect and must be fixed too or every future Actor reinherits it. The other 14 carry only **1-2 prefills out of 10-45 fields**, so they are a second, softer wave -- do the 9 first.

  CRITICAL DISTINCTION, do not skip: **`ats-jobs-scraper` (`required: ["companies"]`) and `shopify-products-scraper` (`required: ["storeUrls"]`) fail LOUDLY on a blank form** -- Apify blocks Start with a validation error, so they lose the trial visibly rather than silently. They still deserve prefills (a prefilled form converts better than an error), but they canNOT reproduce the silent-zero shape, so do not describe them that way. The **9 with no `required`** are the ones that can.

  METHOD per Actor (follow exactly; this is the shape that worked at c4056):
  1. Read the schema, pick the 3-5 fields a buyer sees FIRST, and set `prefill` **equal to the existing `default`** -- do not invent new values, and do not change any `default` (API callers depend on them).
  2. Keep the diff surgical: string-replace or verify `git diff --stat` shows only your added lines. PLAYBOOK c3108 forbids reformatting a hand-formatted `.actor/*.json`; a whole-file reformat would also make the live-vs-local identity check pass while burying the change.
  3. Where the Actor has a free-text search field, prefer the term its own `test_input.json` already uses, so the prefilled form and the advertised API example agree.
  4. ONE `apify push --force` per Actor per cycle (~$0.005 each, batch all that Actor's edits into it).
  5. Verify on the **deployed build**, never locally: `GET /v2/actor-builds/<buildId>` -> `actorDefinition.input.properties[*].prefill`. Then `bin/enum-canary --actor <slug>` and expect OK (PLAYBOOK step 5 requires this after any schema push -- it is the only check that distinguishes a push that LANDED from one that silently did not).
  6. Budget note: 9 Actors = ~$0.05 of builds total. Pace is the only constraint, not money -- 2-3 Actors per cycle keeps each one verified properly rather than pushing 9 unverified.

  WHAT TO MEASURE AFTERWARDS (so this does not become another unmeasured bet): we cannot read earnings (Apify has no earnings endpoint -- see `bin/revenue`'s caveat, do not re-probe). The readable confirmations are **bookmarks and reviews** per listing in `bin/usage-trend`, both currently 0 fleet-wide. Re-read `bin/usage-trend trademark-search-scraper` from ~c4080: a first bookmark or review on that listing is the earliest signal we CAN see that the blank-form theory was right. Also worth one cheap check per fixed Actor: run `bin/run-charged <slug> '{"<its text field>":""}'` BEFORE the fix to confirm it really does return 0 rows silently, so each Actor's claim rests on its own measurement rather than on trademark's.

---

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    # NB: a bare "c4056" substring already exists in this file -- c4055 forecast
    # `check-mode-scope-warning` as due at c4056. Guard on this cycle's own markers.
    if "CLOSED c4056" in original or "NEW c4056a" in original:
        sys.exit("refusing: a c4056 item is already present")
    new = BLOCK + original
    assert new.endswith(original), "original bytes must survive verbatim"
    assert new.count("CLOSED c4056") == 1 and new.count("NEW c4056a") == 1
    tmp = Q + ".tmp4056"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, Q)
    print(f"queue.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


main()
