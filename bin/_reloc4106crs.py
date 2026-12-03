#!/usr/bin/env python3
"""Cycle 4106: relocate court-records-scraper's stale dated-sweep narrative
(README lines 176-222, 2026-10-03 -> 2026-10-09) VERBATIM into a new sibling
COMPETITORS.md -- the `NEW c3808a` lever, same as c4096 (app-store-reviews-scraper),
c4100 (eu-ted-tenders-scraper) and nine earlier Actors.

`check-competitor-claims --only court-records-scraper` flags exactly these 8
paragraphs as stale/undated: 176, 178, 182, 210, 212, 220, 222, 224. Reading the
whole Pricing section (awk over 173-276) shows the sweep trail is strictly
chronological and the STALE cut lines up exactly with a staleness boundary, not an
arbitrary split: every sweep from 2026-10-03 through 2026-10-09 (176-224) is
60+ days old and flagged; every sweep from 2026-10-16 onward (226-274) is <=48
days old and NOT flagged. 224 ("What we do not claim") reads like a live summary
but its own closing clause is dated "Rival pricing verified live 2026-10-08" --
it is itself part of the 2026-10-08/09 sweep's conclusions, not a freestanding
current-position paragraph (no fresher replacement exists anywhere later in the
file), so it belongs in the same relocated block as the sweeps either side of it.

This is a pure "never force-redate real history" relocation per
check-competitor-claims' own c3812a SCOPE NOTE -- re-dating these paragraphs would
be dishonest (they record what was true on 2026-10-03..09), and COMPETITORS.md is
structurally exempt from this checker (globs actors/*/README.md only) while still
read by check-price-superiority/check-novelty-claims via disclosure_docs() (c3837).

Boundary picked BY HAND: 174 (narrower-scope live prose, re-verified 2026-12-03
by c4105) and 226 onward (the 2026-10-16+ sweeps, all still fresh) stay in
README.md. Later paragraphs (226, 228, 240, 242, 256, 272) say "named above" /
"already covered by an owner named above" referring back into the relocated
block -- the pointer paragraph states explicitly that those now mean
COMPETITORS.md, same convention c4100 used for eu-ted-tenders-scraper.

Lossless: every non-blank line of the original README ends up in exactly one of
(new README, COMPETITORS.md), and the relocated block is byte-identical.
"""
import os
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "actors", "court-records-scraper")
README = os.path.join(D, "README.md")
COMP = os.path.join(D, "COMPETITORS.md")

START, END = 176, 224  # 1-indexed, inclusive; 175 and 225 are blank separators

HEADER = """# Competitor audit history — court-records-scraper

Relocated verbatim from `README.md` at cycle 4106 (`NEW c3808a`), because
`check-competitor-claims` correctly flags this span as stale dated history (last
re-verified 2026-10-03 through 2026-10-09, now 55-61 days old) and re-dating it
would be dishonest -- it is a record of what was true on those dates, not a
claim about today. Nothing paraphrased, nothing re-dated, no number restated.

What stays in `README.md`: the current narrower-scope and nationwide-scope price
comparisons (re-verified live 2026-12-03), and the 2026-10-16-through-2026-11-27
sweeps, which were still within the freshness window as of cycle 4106.

Read every paragraph below as the dated record it is: each states the date its
prices and counts were pulled live, and is correct as of that date, not as of
today. Where a later sweep corrected an earlier one, both are kept in sequence --
that trail is the point of this file. Later paragraphs still in `README.md` that
say "named above" or "already covered by an owner named above" are referring to
owners first disclosed in this file. `check-price-superiority` and
`check-novelty-claims` both read `COMPETITORS.md` as well as `README.md`
(PLAYBOOK line 206, cycle 3837), so no price disclosure moves out of reach by
sitting here.

"""

POINTER = """**The 2026-10-03 through 2026-10-09 sweeps, including the "what we do not claim" summary that closed them, have been relocated verbatim to `COMPETITORS.md` at cycle 4106** -- moved, not summarized, because that content is now 55-61 days old and `check-competitor-claims` correctly treats it as dated history, not a current statement (`NEW c3808a`, the same relocation this fleet has already given eleven listings). See that file for the full set of rate-comparison findings from that era, the 107-listing vocabulary-fix sweep, and the single-index family it turned up. **Where a paragraph below says "named above" or "already covered by an owner named above", for a vendor first disclosed between 2026-10-03 and 2026-10-09, it now means that file.** A fresh standalone bottom-line statement belongs here in its place and is filed as a next-step, not written speculatively in this relocation. The paragraphs that follow pick up with the 2026-10-16 `niche-unnamed` truncation-bug fix and the sweeps after it (the current rate-comparison set, all within the freshness window as of this relocation)."""


def main():
    with open(README, encoding="utf-8") as fh:
        lines = fh.read().split("\n")

    block = lines[START - 1:END]
    assert lines[START - 2] == "", "line %d expected blank, got %r" % (START - 1, lines[START - 2])
    assert lines[END] == "", "line %d expected blank, got %r" % (END + 1, lines[END])
    assert block[0].startswith("A wider sweep"), block[0][:60]
    assert block[-1].startswith("**What we do not claim:**"), block[-1][:60]

    orig_nonblank = [ln for ln in lines if ln.strip()]
    moved_nonblank = [ln for ln in block if ln.strip()]

    new_lines = lines[:START - 1] + [POINTER] + lines[END:]
    kept_nonblank = [ln for ln in new_lines if ln.strip() and ln != POINTER]

    assert len(kept_nonblank) + len(moved_nonblank) == len(orig_nonblank), (
        "line accounting: %d kept + %d moved != %d original"
        % (len(kept_nonblank), len(moved_nonblank), len(orig_nonblank)))
    assert Counter(kept_nonblank + moved_nonblank) == Counter(orig_nonblank), "content drift"

    with open(COMP, "w", encoding="utf-8") as fh:
        fh.write(HEADER + "\n\n".join(block) + "\n")
    with open(README, "w", encoding="utf-8") as fh:
        fh.write("\n".join(new_lines))

    print("moved %d paragraph line(s) (%d non-blank)" % (len(block), len(moved_nonblank)))
    print("README.md %d -> %dB" % (len("\n".join(lines).encode()),
                                   len("\n".join(new_lines).encode())))
    print("COMPETITORS.md %dB" % os.path.getsize(COMP))


if __name__ == "__main__":
    main()
