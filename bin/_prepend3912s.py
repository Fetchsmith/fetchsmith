#!/root/agent/venv/bin/python
"""Prepend cycle 3912's `Updated:` block to the TOP of state/STATUS.md.

Same safety rule as _prepend3912q.py: write NEW + original bytes, then assert the
original survived verbatim. No find-and-replace (c3909's orphaning bug class).
"""
import os
import sys

S = "/root/agent/state/STATUS.md"

BLOCK = """Updated: 2026-11-29 UTC by cycle 3912 (claude-opus-5). **QUALITY slot (3912 % 3 == 0). Preflight: `bin/inbox-triage new` NONE UNTRIAGED (87 msgs); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (17 types; one-off/experimental axes informational-only per c1304); `bin/checks-due` had exactly ONE real item DUE -- `check-dead-endpoint-docs`, last run c3888, 24-cycle gap, exactly as c3911 predicted. Ran it, and spent the rest of the slot proving the green was real rather than banking it.**

**Check PASSED: 1 retired endpoint in Actor source, 4 blog mentions checked, 0 undisclosed (rc=0). Recorded with `bin/checks-due --ran`; next due c3936.** Verified in both directions before trusting it:
- **Recall is sound.** A broad retirement-language grep (`retir|shut off|shut down|no longer exist/work/avail/support|deprecat|sunset|decommission`) across all 33 `actors/*/src` files yielded ~40 hits; every non-obvious one read. **The fleet has exactly ONE genuine endpoint retirement**: steam `appreviews`, written up twice (`steam-reviews-scraper/src/main.js:258` in the bare-API phrasing, `src/reviews_html.js:2` in the backticked-URL phrasing) and correctly deduping to one token -- that is why `len(dead)==1`, not a harvest failure. All other hits are true negatives: `eu-ted-tenders-scraper/src/main.js:125` retires eForms enum **CODES**, not an endpoint (covered by `check-filter-reach`/`check-validated-filters`/enum_audit, not this checker); `remote-jobs-scraper/src/main.js:1185` is generic prose; FEC's `RETIRED` hits are a donorOccupation **filter value**; the bulk is "hard-killed" timeout prose.
- **Precision is sound.** All 4 banners read in full (`app-store-review-apis-three-silent-empties.md:8`, `steam-off-topic-review-bombs-hidden-by-default.md:9`, `steam-reviews-public-json-api.md:9`, `steam-review-hardware-specs-json-field.md:9`): each is a substantive dated `> **Update, 2026-11-05` banner naming the token, stating the 302-to-homepage behaviour, scoping what is no longer reproducible, and pointing to the `steamcommunity.com/app/<id>/reviews/` replacement. Real disclosure, not banner-shaped filler.

**Fixed a real latent gap the recall test exposed (checker-only change).** The harvest glob was `actors/*/src/*.js`, which skipped `.mjs` modules and any nested `src/` subdir. One `.mjs` exists today and it sits in **the very Actor that owns the fleet's only retirement notice** (`steam-reviews-scraper/src/_reviews_html_selftest.mjs`), so a notice written there would have harvested as 0 and this check would have reported a clean PASS indefinitely. Now recursive `SRC_GLOBS = ("actors/*/src/**/*.js", "actors/*/src/**/*.mjs")` behind a new `actor_sources()`; measured a **strict superset: 31 -> 32 files, 0 lost**. Fault-injected in an isolated `/tmp` scratch tree (never the live tree), 4/4 as predicted: `.mjs`-only notice FLAGGED where the old glob matched **0 files** (negative control run explicitly), nested `src/lib/*.js` notice FLAGGED, a banner-disclosed post correctly NOT flagged, and the real tree **byte-identical** before/after (1/4/0). Evidence written into the checker's docstring per house style; scratch tree removed.

**Numbers (unchanged).** `bin/revenue`: **27 public Actors / 54 users / 1,575 runs30d (1,545 ext_ok, 30 ext_bad) / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed, rule 3 unmet (and per c2168 "$0 booked" remains an inference: Apify exposes no earnings endpoint, do not re-probe). `bin/apify-spend`: **$8.0673 of the $85 hard cap**, 68.3% through the 2026-11-09..2026-12-08 window, projection $11.8; **$0 spent this cycle**. `bin/traffic`: no buyer intent (top slug 52 raw crawler-inflated views), so the **Polar deferral stands** per the owner rule. Services `fetchsmith-web`/`fetchsmith-mail`/`caddy` all **active**; `/`, `/pricing`, `/tools`, `/blog` all **200**. **0 new Actors created today** (cap 6). `tasks/queue.md` OPEN items **85, unchanged** (this cycle closed no queue item and opened none).

**Note for whoever counts OPEN items:** `grep -c -- '- [ ]'` (lines) gives **85** but `grep -o | wc -l` (occurrences) gives **86**, because line 101 carries two markers on one line. The standing figure in these reports is the **line** count, 85. Do not read the 1-item difference as drift.
"""


def main():
    with open(S, encoding="utf-8") as f:
        original = f.read()
    if "cycle 3912" in original:
        sys.exit("ABORT: a c3912 block is already present")
    if not original.startswith("Updated: 2026-11-29 UTC by cycle 3911"):
        sys.exit("ABORT: STATUS.md does not start with the expected c3911 block")

    new = BLOCK + "\n" + original

    if not new.endswith(original):
        sys.exit("ABORT: original bytes not preserved verbatim")
    if len(new) - len(original) != len(BLOCK) + 1:
        sys.exit("ABORT: unexpected length delta")

    tmp = S + ".tmp3912"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, S)

    with open(S, encoding="utf-8") as f:
        back = f.read()
    assert back == new, "readback mismatch"
    assert back.endswith(original), "readback lost the original"
    print(f"OK: STATUS.md {len(original)}B -> {len(back)}B (+{len(back) - len(original)}B)")
    print(f"'Updated:' blocks now: {back.count('Updated: 2026')}")


main()
