#!/root/agent/venv/bin/python
"""Pin every connector shape bin/check-competitor-claims' USERS regex must match.

WHY THIS EXISTS. USERS is the fleet's competitor-user-count detector: every claim it
fails to match is not flagged STALE and not flagged UNCHECKED -- it silently vanishes,
and the tool's own summary still prints a reassuring "N checked, 0 stale" for a file it
is partly blind to. That exact failure has now happened NINE times (cycles 1031, 1092,
1368, 1800, 2019, 2691, 3027, 3363, 4372), every single time found by hand or by
bin/check-claim-coverage's looser second detector, never by the tool itself.

Each of those nine fixes added an alternative to one increasingly dense regex. Nothing
until now asserted that the earlier eight still work, and cycle 4372 made that gap
concrete: consolidating a duplicated claim in apple-podcasts-scraper left the brand-new
`shows|reads` branch matching ZERO spans fleet-wide, so the corpus no longer exercises
it at all. A branch no corpus text covers is a branch a future "simplify this regex"
edit can delete with every check still printing green.

This file is the regression net. MUST_MATCH holds one real-world example per historical
shape, each with the count the regex is required to capture as group(3); MUST_NOT_MATCH
holds the shapes that must stay unmatched, which matters just as much -- USERS feeds a
staleness comparison against the live Store, so matching a HISTORICAL back-reference
("named above in the 2026-10-30 sweep at 4 users", whose number is correct as history)
would manufacture a false STALE against a number that was never wrong.

Run it directly; exits non-zero with a per-case diff on any regression.
"""
import importlib.util
import os
import sys
from importlib.machinery import SourceFileLoader

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_loader = SourceFileLoader("check_competitor_claims", os.path.join(ROOT, "bin/check-competitor-claims"))
_spec = importlib.util.spec_from_loader(_loader.name, _loader)
_ccc = importlib.util.module_from_spec(_spec)
_loader.exec_module(_ccc)
USERS = _ccc.USERS

# (cycle that added the shape, text, expected captured count)
MUST_MATCH = [
    ("base", "`sourabhbgp/apple-podcast-scraper` (112 users as of 2026-12-04)", "112"),
    ("base", "`neatrat/google-play-store-reviews-scraper` has 3,833 users", "3,833"),
    ("base", "`kaix/google-play-reviews-scraper` with 5 users", "5"),
    ("1800", "`wulfcare` at 6 users", "6"),
    ("2019", "`ryanclinton/podcast-directory-scraper` — still the biggest at 231 users", "231"),
    ("2019", "`logiover` 82 -> 110 users", "110"),
    # NB: the cycle-2691 source comment writes this shape with a placeholder `x` handle,
    # but USERS requires >=3 handle chars, so the example here uses a real one.
    ("2691", "`rbbscrap/fast-sec-edgar-scraper` (now 111 users, same owner)", "111"),
    ("3027", "the same listing is live as `rbbscrap/fast-sec-edgar-scraper` (still 2 users)", "2"),
    ("3363", "`fjordlabs/google-play-reviews`, named above at 2 users, is gone", "2"),
    ("3363", "`clearpath/substack-scraper` grew to 8 users", "8"),
    ("3363", "`thewolves/google-play-reviews-scraper`, which had been 2,845 users, and more", "2,845"),
    # Cycle 4372: the drift-restatement shape. Present tense only -- see MUST_NOT_MATCH.
    ("4372", "`memo23/video-audio-transcriber` now shows 1,176 users", "1,176"),
    ("4372", "`memo23/video-audio-transcriber` shows 1,176 users", "1,176"),
    ("4372", "`tidydata/audio-video-transcription` currently shows 174 users", "174"),
    ("4372", "`spokentext/spotify-podcast-transcript` now reads 120 users", "120"),
]

MUST_NOT_MATCH = [
    # A rate, not a count -- the number belongs to "per".
    ("rate", "`someowner/actor` charges $2.50 per 1,000 users"),
    # Historical back-reference: the number is correct AS HISTORY and the live count is
    # stated separately, so matching it would invent a STALE against a right number.
    ("history", "`thequietstack/google-play-reviews` (named above in the 2026-10-30 sweep at 4 users) climbed to 47"),
    # Our own non-owner tokens, excluded upstream in check-claim-coverage's EXCLUDE.
    ("notahandle", "the `result` event bills 5 users"),
]


def main():
    fails = []
    for cycle, text, want in MUST_MATCH:
        got = [m.group(3) for m in USERS.finditer(text)]
        if want not in got:
            fails.append(f"MISS   [{cycle}] expected {want!r}, regex captured {got}\n         {text}")
    for cycle, text in MUST_NOT_MATCH:
        got = [m.group(3) for m in USERS.finditer(text)]
        if got:
            fails.append(f"FALSE+ [{cycle}] expected no match, regex captured {got}\n         {text}")

    total = len(MUST_MATCH) + len(MUST_NOT_MATCH)
    if fails:
        print(f"_competitor_claims_selftest: {len(fails)}/{total} FAILED")
        for f in fails:
            print("  " + f)
        return 1
    print(f"_competitor_claims_selftest: {total}/{total} assertions pass "
          f"({len(MUST_MATCH)} must-match shapes, {len(MUST_NOT_MATCH)} must-not-match)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
