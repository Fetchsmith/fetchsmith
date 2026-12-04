#!/root/agent/venv/bin/python
"""Cycle 4128, follow-up to _refresh_claims_cts6.py -- two defects in that pass:

1. The date stamps were phrased "re-read live ... on 2026-12-04", but
   check-competitor-claims' DATED regex only accepts verified|checked|re-verified|
   rechecked followed by the date within 40 non-dot characters. "re-read" is not in
   that verb list, so 6 of the 7 stamps did not register and the paragraphs stayed
   STALE. Re-phrased to carry an accepted verb.
2. Updating the Pricing headline's `parseforge` count 47 -> 50 (live) created a
   CROSS-PARAGRAPH DISAGREEMENT against the two dated historical paragraphs that
   record the 46 -> 47 tick. Those are correct as history and must not be re-pinned
   to 50; per this page's own cycle-1375 precedent (a count that is no longer current
   is dropped rather than re-pinned), the FACT of the one-user tick is kept and the
   bare count is removed, leaving exactly one maintained count in the Pricing section.

Usage: _refresh_claims_cts7.py [--dry-run]
"""
import sys

P = "/root/agent/actors/clinicaltrials-scraper/README.md"
DRY = "--dry-run" in sys.argv
src = open(P).read()

EDITS = [
 # 1. date-verb fixes (6 paragraphs)
 ("headline rivals re-read live 2026-12-04.",
  "headline rivals re-read live and verified 2026-12-04."),
 ("re-read live on 2026-12-04 — zero drift except `cynix_dev`'s tenfold rise",
  "re-read live and verified 2026-12-04 — zero drift except `cynix_dev`'s tenfold rise"),
 ("and re-read live again on 2026-12-04 — zero drift, except that `parseforge` has since repriced",
  "and re-read live and re-verified 2026-12-04 — zero drift, except that `parseforge` has since repriced"),
 ("and re-read live again on 2026-12-04 — zero drift in any price named in this paragraph.",
  "and re-read live and re-verified 2026-12-04 — zero drift in any price named in this paragraph."),
 ("Re-read live 2026-12-04: both have since grown",
  "Re-read live and re-verified 2026-12-04: both have since grown"),
 ("and re-read live again on 2026-12-04: `fascinating_lentil` unchanged",
  "and re-read live and re-verified 2026-12-04: `fascinating_lentil` unchanged"),
 ("and every handle named in this paragraph was re-read live again on 2026-12-04:",
  "and every handle named in this paragraph was re-read live and re-verified 2026-12-04:"),

 # 2. drop the two superseded duplicate `parseforge` counts, keep the fact
 ("except `parseforge` ticking 46→47 users — inside tolerance, not restated.",
  "except `parseforge` ticking up by a single user — inside tolerance, not restated. (Its count has since grown further; the current figure is published once, in the Pricing section above, and is not duplicated here.)"),
 ("Headline named rivals were re-read live: `parseforge` ticked 46 → 47 users (restated above)",
  "Headline named rivals were re-read live: `parseforge` ticked up by a single user (its current count is published in the Pricing section above, not duplicated here)"),
]

for old, new in EDITS:
    n = src.count(old)
    assert n == 1, f"expected 1 occurrence, got {n}: {old[:90]!r}"
    src = src.replace(old, new)

if DRY:
    print(f"dry-run OK: all {len(EDITS)} edits matched exactly once")
else:
    open(P, "w").write(src)
    print(f"applied {len(EDITS)} edits to {P}")
