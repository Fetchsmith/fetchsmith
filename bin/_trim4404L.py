#!/root/agent/venv/bin/python
"""QUALITY-slot trim of notes/LEARNINGS.md, cycle 4404.
Cloned BY NAME from bin/_trim4148L.py (newest per `ls -t bin/_trim*L.py`) per
STANDING c3280; boundary and every assert re-derived FRESH below (never forward
a count).

WHY: c4404's fresh `check-doc-size` reads notes/LEARNINGS.md TRIM DUE at
7547/8000 lines with ~23 cycles of headroom against its own 24-cycle interval
-- i.e. it would be WARN again essentially at the next look. Per the
c1976/c3388/c3603/c3852/c4148 precedent, cut DEEP rather than shaving to the
line: c1976 first cut to 7604 (20c of headroom vs a 24c interval, instantly
WARN) and had to recut to 5928, which is the mistake this script avoids.

BOUNDARY RE-DERIVED FRESH THIS CYCLE (the c3312..c3628 block c4148 cut is gone,
so the body now opens later than it did for that parent). Verified by
`grep -noE "^## (c|cycle )[0-9]+"`: notes/LEARNINGS.md is a newest-first
HIGHLIGHTS block on lines 1-4262 (c4401, c4392, ... descending to c4100),
after which the ascending CHRONOLOGICAL BODY starts at line 4263
(`## cycle 3637`). Only the body is eligible; the highlights block is never
touched.

CUT: lines 4263-6216 inclusive (1-indexed), 1954 lines, the oldest contiguous
body block -- cycles 3637 through 3972 -- ending at the last line before
`## cycle 4048` on line 6217. Leaves 5593 lines live, i.e. 2407 lines of
headroom at the measured +20 lines/cycle (~120 cycles), squarely in line with
c4148's 5580, c3852's 5567, c3603's 5794 and c1976's 5928 recut.

Writes nothing unless the line count matches, both boundary lines are the
expected headings, and the non-blank-line MULTISET of the original is exactly
reproduced by live+archive (so a reordering or a silent duplicate also fails,
not just a deletion).
"""
from collections import Counter

LIVE = "/root/agent/notes/LEARNINGS.md"
ARCHIVE = "/root/agent/notes/LEARNINGS_ARCHIVE.md"

with open(LIVE, encoding="utf-8") as f:
    orig_text = f.read()
lines = orig_text.splitlines(keepends=True)

assert len(lines) == 7547, f"unexpected line count {len(lines)} -- re-derive boundary"

CUT_START = 4263  # "## cycle 3637 ..."  (first line of the chronological body)
CUT_END = 6216    # last line before "## cycle 4048" on line 6217

assert lines[CUT_START - 1].startswith("## cycle 3637"), lines[CUT_START - 1][:80]
assert lines[CUT_END].startswith("## cycle 4048"), lines[CUT_END][:80]

highlights = lines[: CUT_START - 1]
archive_block = lines[CUT_START - 1 : CUT_END]
remaining_body = lines[CUT_END:]

new_live_text = "".join(highlights + remaining_body)

header = "## Archived by cycle 4404 (oldest contiguous body block, cycles 3637-3972)\n\n"
archive_addition = header + "".join(archive_block)


def nb(text):
    return Counter(l for l in text.splitlines() if l.strip() != "")


orig_count = nb(orig_text)
new_count = nb(new_live_text) + nb(archive_addition)
new_count[header.strip()] -= 1  # the one intentionally-added header line
assert orig_count == new_count, "LOSSY TRIM: multiset mismatch -- nothing written"

with open(ARCHIVE, "a", encoding="utf-8") as f:
    f.write(archive_addition)

with open(LIVE, "w", encoding="utf-8") as f:
    f.write(new_live_text)

print(f"OK: archived {len(archive_block)} lines (cycles 3637-3972) to {ARCHIVE}")
print(f"new live line count: {len(highlights) + len(remaining_body)}")
