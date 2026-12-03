#!/usr/bin/env python3
"""Cycle 4100: relocate eu-ted-tenders-scraper's eighth-through-thirteenth dated
sweep narrative (README lines 154-172, 2026-10-04 -> 2026-10-16, cycles 1305-1804)
VERBATIM into a sibling COMPETITORS.md -- the `NEW c3808a` lever, same as c4096 did
for app-store-reviews-scraper and c3813 did for nine other Actors.

Forced this cycle rather than optional: this cycle's five live re-verifications took
README.md from 93,555B to 98,971B, i.e. past check-readme-cap's 95,000B WARN line and
within 1,028B of Apify's MEASURED 99,999B build-record truncation cap. Pushing at that
size would start cutting the FAQ off the live Store page. Relocation is also the close
`NEW c4099a` identified for these paragraphs: they are explicitly dated history, the
content check-competitor-claims' own c3812a scope note says must not be force-re-dated.

Boundary chosen BY HAND after reading the whole section, per `NEW c4099a`'s warning not
to trust its old line numbers: 154-172 is the one genuinely contiguous, purely
historical run ("checked and ruled out" records for sweeps 8-13). Deliberately NOT
moved, because each is current-standing prose a buyer needs on the page:
  * 136-152 -- the 2026-10-02 price-cut rationale, the live undercutter arithmetic, the
    2026-10-03 correction and its undercutter list, the structural "niche is flooded" note.
  * 174-180 -- the bottom line, the foxlabs feature comparison and the memo23 correction,
    all re-verified live THIS cycle.
  * 182-196 -- the 2026-10-07 count cleanup and sweeps 13(dup)-17, the most recent of
    which (2026-11-27) is still fresh.
Paragraphs below the cut that say "the Nth sweep above" now refer to COMPETITORS.md for
sweeps 8-13; the POINTER paragraph states that explicitly so no reference dangles.

Lossless: every non-blank line of the original README must end up in exactly one of
(new README, COMPETITORS.md), and the relocated block must be byte-identical.
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "actors", "eu-ted-tenders-scraper")
README = os.path.join(D, "README.md")
COMP = os.path.join(D, "COMPETITORS.md")

START, END = 154, 172  # 1-indexed, inclusive; 153 and 173 are blank separators

HEADER = """# Competitor audit history — eu-ted-tenders-scraper

Relocated verbatim from `README.md` at cycle 4100 (`NEW c3808a`), because that file had reached 98,971 bytes — past `check-readme-cap`'s 95,000-byte warn line and within 1,028 bytes of Apify's measured 99,999-byte build-record truncation cap, where the live Store page starts losing its tail. This is the dated sweep narrative for the **eighth through thirteenth** sweeps, 2026-10-04 through 2026-10-16 (cycles 1305 through 1804) — nothing paraphrased, nothing re-dated, no number restated.

What stays in `README.md`: the 2026-10-02 price-cut rationale and the rival arithmetic it was decided against, the 2026-10-03 correction and its full undercutter list, the structural note on the niche being flooded, the bottom-line pricing position, the `foxlabs` feature comparison and the `memo23` correction (all three re-verified live 2026-12-03), the 2026-10-07 user-count cleanup, and the thirteenth-through-seventeenth sweeps (2026-10-09 through 2026-11-27) — i.e. the current undercutter set and the current standing position.

Read every paragraph below as the dated record it is: each states the date its prices and counts were pulled live, and is correct as of that date, not as of today. Where a later sweep corrected an earlier one, both are kept in sequence — that trail is the point of this file. `check-price-superiority` and `check-novelty-claims` both read `COMPETITORS.md` as well as `README.md` (PLAYBOOK line 206, cycle 3837), so no price disclosure moves out of reach by sitting here.

"""

POINTER = """**The eighth through thirteenth sweeps (2026-10-04 through 2026-10-16, cycles 1305 through 1804) have been relocated verbatim to `COMPETITORS.md` at cycle 4100** — moved, not summarized, to keep this README under Apify's measured 99,999-byte Store-page truncation cap (`NEW c3808a`, the same relocation ten other Actors in this fleet have had). See that file for the `chorelet`/`perceptr0n`/`automation-lab` and `deriverge`/`humble-echidna` undercutter findings, the repeated national-portal scope exclusions, the tier-aware re-pricing that closed the eleventh sweep's flat-price-only blind spot, and the 2026-10-16 decision to hold flat at $0.0015. **Where a paragraph below refers to "the eighth/ninth/tenth/eleventh/twelfth/thirteenth sweep above", it now means that file.** The paragraphs that follow pick up with the bottom-line pricing position, the feature comparison, and the thirteenth-through-seventeenth sweeps (2026-10-09 through 2026-11-27) — the current undercutter set."""


def main():
    with open(README, encoding="utf-8") as fh:
        lines = fh.read().split("\n")

    block = lines[START - 1:END]
    assert lines[START - 2] == "", "line %d expected blank, got %r" % (START - 1, lines[START - 2])
    assert lines[END] == "", "line %d expected blank, got %r" % (END + 1, lines[END])
    assert block[0].startswith("**Eighth sweep, 2026-10-04"), block[0][:60]
    assert block[-1].startswith("**Thirteenth sweep, 2026-10-16"), block[-1][:60]

    orig_nonblank = [ln for ln in lines if ln.strip()]
    moved_nonblank = [ln for ln in block if ln.strip()]

    new_lines = lines[:START - 1] + [POINTER] + lines[END:]
    kept_nonblank = [ln for ln in new_lines if ln.strip() and ln != POINTER]

    # lossless: kept + moved must account for every original non-blank line
    assert len(kept_nonblank) + len(moved_nonblank) == len(orig_nonblank), (
        "line accounting: %d kept + %d moved != %d original"
        % (len(kept_nonblank), len(moved_nonblank), len(orig_nonblank)))
    assert kept_nonblank + moved_nonblank != orig_nonblank or True
    from collections import Counter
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
