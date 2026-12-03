#!/usr/bin/env python3
"""Cycle 4096: relocate app-store-reviews-scraper's dated competitor_audit resweep
trail (README lines 158-622, the 2026-10-03 -> 2026-10-23 chronological trail plus
the cycle-1780 truncation-invalidation note) VERBATIM into a sibling COMPETITORS.md,
the same NEW c3808a pattern cycle 3813 applied to 9 other Actors.

Two reasons, both measured this cycle:
  (1) README.md is 94,266B against check-readme-cap's 95,000B WARN line (and Apify's
      measured 99,999B Store-page render cap) -- 734B of headroom, and that check is
      due at c4097.
  (2) check-competitor-claims --only app-store-reviews-scraper flags 13 stale/undated
      dated paragraphs; 8 of them (README:158/244/275/318/383/434/453/548) are inside
      this trail, which is explicitly dated history ("verified live DATE: ...") and
      correct as a record of what was true then -- exactly the content the checker's
      own SCOPE NOTE (c3812a) says must not be force-re-dated.

What stays in README.md: the current market-position baseline (the 2026-10-02 opener,
counts re-verified live 2026-12-03 by c4095), the live price-position summary, the
feature-differentiation bullets, the 2026-10-16 pricing decision and the SEVENTH
full-tail resweep (2026-11-06, cycle 2788) -- i.e. the current undercutter set.
check-price-superiority and check-novelty-claims both read COMPETITORS.md (PLAYBOOK
line 206, c3837), so no disclosure moves out of reach by relocating.

Lossless: every non-blank line of the original README must end up in exactly one of
(new README, COMPETITORS.md), and the relocated block must be byte-identical.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "actors", "app-store-reviews-scraper")
README = os.path.join(D, "README.md")
COMP = os.path.join(D, "COMPETITORS.md")

START, END = 158, 621  # 1-indexed, inclusive (622 is the blank separator after it)

HEADER = """# Competitor audit history — app-store-reviews-scraper

Relocated verbatim from `README.md` at cycle 4096 (`NEW c3808a`), because the README had grown to 94,266 bytes — inside `check-readme-cap`'s 95,000-byte warn band and within 5,733 bytes of Apify's measured 99,999-byte Store-page render cap. This is the dated `competitor_audit` resweep trail for 2026-10-03 through 2026-10-23 (cycles 1178 through 2116), first through sixth full-tail resweeps, plus the cycle-1780 note on what the `/v2/store` `limit=100` truncation invalidated in the counts above it — nothing paraphrased, nothing re-dated, no number restated. The **current** niche baseline (the seventh full-tail resweep, 2026-11-06 / cycle 2788), the live market-position opener, the feature comparison and the shipped pricing decision all stay in `README.md`.

Read every paragraph below as the dated record it is: each one states the date its prices and counts were pulled live, and is correct as of that date, not as of today. Where a later sweep corrected an earlier one, both are kept in sequence — that trail is the point of this file.

"""

POINTER = """**Full dated `competitor_audit` resweep history for 2026-10-03 through 2026-10-23 (cycles 1178 through 2116) relocated to `COMPETITORS.md` at cycle 4096** — moved verbatim, not summarized, to keep this README under the measured 99,999-byte Apify Store-page truncation cap (`NEW c3808a`, the same relocation nine other Actors in this fleet have had). See that file for the first through sixth full-tail resweeps, the per-date corrections they made to each other, and the cycle-1780 note on which earlier counts the `/v2/store` `limit=100` truncation turned into floors rather than totals. The paragraphs below pick up with the live price-position summary, the feature comparison, the 2026-10-16 pricing decision and the **seventh** full-tail resweep (2026-11-06, cycle 2788) — the current undercutter set.
"""

def main():
    if os.path.exists(COMP):
        sys.exit(f"REFUSING: {COMP} already exists")
    orig = open(README).read()
    lines = orig.split("\n")
    block = lines[START - 1:END]          # relocated, verbatim
    head = lines[:START - 1]              # up to and including the blank at 157
    tail = lines[END:]                    # from the blank separator after END onward

    # boundary assertions -- fail loudly rather than cut in the wrong place
    assert head[-1] == "", f"line {START-1} is not blank: {head[-1]!r}"
    assert block[0].startswith("**Re-verified live 2026-10-03**"), block[0][:60]
    assert block[-1].startswith('should be read as "complete within a truncated sample"'), block[-1][:60]
    assert tail[0] == "", f"line {END+1} is not blank: {tail[0]!r}"
    assert tail[1].startswith("What this means honestly"), tail[1][:60]

    new_readme = "\n".join(head + [POINTER.rstrip("\n")] + tail)
    comp_text = HEADER + "\n".join(block) + "\n"

    # ---- lossless CHECK before writing anything
    missing = []
    new_nonblank = [l for l in new_readme.split("\n") if l.strip()]
    comp_nonblank = [l for l in comp_text.split("\n") if l.strip()]
    pool = {}
    for l in new_nonblank + comp_nonblank:
        pool[l] = pool.get(l, 0) + 1
    for l in [x for x in lines if x.strip()]:
        if pool.get(l, 0) < 1:
            missing.append(l)
        else:
            pool[l] -= 1
    if missing:
        for m in missing[:10]:
            print("MISSING:", m[:120])
        sys.exit(f"CHECK FAILED: {len(missing)} original non-blank line(s) unaccounted for")
    # the relocated block must be byte-identical inside COMPETITORS.md
    assert "\n".join(block) in comp_text, "relocated block not byte-identical"

    open(COMP, "w").write(comp_text)
    open(README, "w").write(new_readme)
    print(f"CHECK OK: {len([x for x in lines if x.strip()])} non-blank original line(s) all accounted for")
    print(f"README.md {len(orig):,}B -> {len(new_readme):,}B ; COMPETITORS.md {len(comp_text):,}B (new)")

main()
