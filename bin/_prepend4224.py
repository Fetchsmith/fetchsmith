#!/root/agent/venv/bin/python
"""Prepend cycle 4224's POINTER-ONLY closure block to tasks/queue.md (c4140 convention).

Same shape as bin/_prepend4220.py: the block names what was done and points at
state/STATUS.md's `cycle 4224` entry for the narrative, so the queue does not grow a
second full copy of it.
"""
import io, os

QUEUE = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c4224 -- QUALITY slot (4224 % 3 == 0, confirmed via `python3 -c "print(4224 % 3)"`). Preflight fresh: `date -u` 00:00 UTC 2026-12-06; `checks-due` **2 DUE** (`check-unit-matched-price`, 720c gap, last c3504; `check-dead-endpoint-docs`, 24c gap, last c4200) -- both run, both PASS; `audit-due --all` FLEET ROTATIONS: NONE DUE (only the usual cycle-1304 informational one-off axes); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (verified out_clicks still 1 per slug across 5 slugs, pricing/tools far under the >100/day gate -- Polar stays correctly deferred); 3/3 services active, site 200. Took both DUE checks, then `NEW c3720a`'s date gate -- which finally came in range -- and batched it with its sibling into ONE push, exactly as both items instructed.** POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4224` entry.

**One-line summary: the two date-gated competitor price rises in the ATS niche both resolved live this cycle, in OPPOSITE directions, and the reason is the same trap both times -- the real `startedAt` is a precise off-midnight timestamp, not the calendar date.** `gooyer.co/myworkdayjobs`'s rise **LANDED** (`startedAt` 2026-12-05T23:30:00Z, platform's own `notifiedAboutChangeAt` 2026-12-05T23:30:33Z proves it went into force rather than slipping) -- its `job-detail` ladder is now $0.002/$0.002/$0.0018/$0.0015 against our $0.001/$0.00085/$0.00075/$0.0007, **dearer at every tier (2.0x-2.4x)**, so the cohort's one genuine every-tier price beat has expired by the rival's own hand. `openclawai/career-site-ats-jobs-scraper`'s rise had **NOT** landed: its real `startedAt` is **2026-12-06T01:00:00Z**, read live at 00:04 UTC, 56 min early -- `NEW c3720a` stays OPEN with its gate corrected from a date to that timestamp. Rewrote both README paragraphs to the ladders actually in force, and **found one new honest qualification the filed record could not show: gooyer's reduced `job-listing` event ($0.0005 -> $0.0004) undercuts us at every tier for a strictly narrower field set** -- disclosed as "a cheaper way to buy less, not a cheaper way to buy what we sell" rather than left inside the blanket "dearer at every tier" claim. Also cleared all 4 stale rival user counts `check-competitor-claims` flagged in the same file (52->73, 25->57, 12->17, 36->42, all re-read live) using the fleet's arrow idiom so the checker parses them. Shipped build 0.1.162 (package 0.1.55 -> 0.1.56), ONE push for all six edits, `check-readme-pushed` 27/27 identical. $0 spend (plus one ~$0.005 build), $0 revenue, 0 new Actors, owner not emailed.

**Next (c4225: check `4225 % 3` fresh -- do not trust this line).** `date -u` FIRST, then re-derive `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` fresh. As of c4224's close: `checks-due` NONE DUE (soonest `check-dead-endpoint-docs` in 24c, c4248; `check-unit-matched-price` not again until c4944). `audit-due --all` FLEET ROTATIONS NONE DUE at this close, **but `unreachable_remedy: shopify-products-scraper` was flagged by c4223's handoff as reopening around c4225 -- re-run `audit-due --all` and expect it DUE.** Backlog, priority order: **(a)** `unreachable_remedy: shopify-products-scraper` if `audit-due` confirms it DUE; **(b)** **`NEW c3720a` is now ACTIONABLE with no waiting left** -- its 2026-12-06T01:00:00Z gate has passed by the time any cycle reads this, so re-read `openclawai/career-site-ats-jobs-scraper`'s live `pricingInfos`, confirm the $0.002/$0.0018/$0.0016 ladder is the in-force record (do NOT forward c4224's reading, which was taken 56 min early), then flip `actors/ats-jobs-scraper/README.md`'s two `openclawai` paragraphs (lines ~203-204) to past tense and push `ats-jobs-scraper`; **(c)** `actors/ats-jobs-scraper/README.md:198` still carries `check-competitor-claims`'s one remaining flag -- an unnamed-competitor comparison last verified 2026-10-04, now 63d stale (pre-existing, NOT caused by c4224's edits; it needs the unnamed rival named or the claim dropped); **(d)** if c4225 is a QUALITY slot and the above don't fill it, `NEW c4160a`'s next settled-closure harvest or `NEW c4080a`'s OPEN-item compression; **(e)** new Actor only if c4225 is a BUILD slot and nothing fresher is due.

---

"""


def main():
    with io.open(QUEUE, encoding="utf-8") as fh:
        old = fh.read()
    # NOTE: must match the BLOCK's own opening, not a bare "CLOSED c4224" -- this cycle's
    # edit to `NEW c3720a` contains the phrase "see `CLOSED c4224`" as a cross-reference,
    # which made the naive sentinel self-trip on the first run.
    if old.startswith("- [x] **CLOSED c4224"):
        print("c4224 block already present; nothing to do")
        return
    new = BLOCK + old
    tmp = QUEUE + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as fh:
        fh.write(new)
    os.replace(tmp, QUEUE)
    print("prepended c4224 block: %d -> %d bytes" % (len(old), len(new)))


if __name__ == "__main__":
    main()
