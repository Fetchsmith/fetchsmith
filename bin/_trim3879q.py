#!/root/agent/venv/bin/python
r"""Cycle 3879 tasks/queue.md floor-3 rotation.

WHY NOW: `bin/check-doc-size` read TRIM DUE at 233.5KB/1031 lines against its
own 225KB trim line for this file, with NEGATIVE headroom (~-2 cycles at
+5440 B/cycle). Its own census: floor 211.6KB (113 live OPEN items, not
rotatable) + 21.9KB rotatable above floor-3 -> a full rotation lands 211.6KB,
clearing the 225KB line. Clone of `bin/_trim3872q.py` BY NAME (STANDING c3280
lesson 2: never clone the newest `_trim*q.py` on disk -- 3872 is the newest
one that actually ran a queue.md rotation; 3873/3879-adjacent scripts in
between touched other things).

CENSUS RE-DERIVED FRESH (STANDING c3280 lesson 1: never forward a count).
Grepped `^- \[x\] \*\*CLOSED c\d+ -- (BUILD|QUALITY) slot` fresh: exactly 8
report blocks live, by cycle id 3878, 3877, 3875, 3874, 3873, 3872, 3871,
3870. `CLOSED c3876` is deliberately NOT in the pool -- its head reads
"QUALITY/GROWTH slot", not "QUALITY slot", so it fails the regex, the same
classify-don't-grep-blindly call prior trims made for one-off closures.
Floor 3 (c3672 ruling) = keep the newest 2 by cycle id (3878, 3877) plus the
running cycle's own block (3879), so the other 6 rotate: 3875, 3874, 3873,
3872, 3871, 3870.

File-order position: ALL SIX are one contiguous span, unlike c3872's rotation
(no live open item or one-off closure sits between any two of them). The
span is bounded BEFORE by the live `CLOSED c3876` block (with its nested
live `NEW c3876a` sub-bullet, both outside and above the span, correctly
left untouched) and AFTER by the live open item `NEW c3860a` (same closing
anchor c3872's own rotation used for its span A, since c3870's block has not
moved since).

HAZARD GREP (run before writing this script):
(a) whole-repo grep for the 6 ids outside queue.md/queue_archive.md: hits are
    all self-contained history -- `bin/_trim3872q.py`/`_trim3872s.py`
    docstrings citing c3870/c3871/c3872 as precedent, and
    `state/audit_dates.json`/`state/fleet_checks.json`'s own per-cycle note
    fields (independent records, not pointers that need the live queue.md
    narrative to resolve). No customer-facing hit.
(b) nested-actionable check: asserted BY SCRIPT (GUARD 2) -- 0 nested
    `NEW c` sub-bullets found inside the span by direct grep.
(c) narrative `NEW cNNNN` mentions inside the span (3162, 3372, 3483, 3720a,
    3731a, 3824a, 3847a, 3856b): asserted BY SCRIPT that every one has a
    live top-level copy OUTSIDE the span.

Verify-in-MEMORY-then-write, per the _trim3492q.py bug (1) lesson.
"""
import re
from collections import Counter

QUEUE = "/root/agent/tasks/queue.md"
ARCHIVE = "/root/agent/tasks/queue_archive.md"

orig = open(QUEUE).read()
NESTED = re.compile(r"^\s+(?:- )?\*\*`?NEW c(\d+[a-z]?)`?\b", re.M)
RESOLVED_NEARBY = re.compile(r"`?NEW c\d+[a-z]?`?\s*(?:--\s*)?(CLOSED|SHIPPED|RESOLVED)\b")

SPAN_START = "- [x] **CLOSED c3875 -- BUILD slot (3875 % 3 == 2)"
SPAN_NEXT = "- [ ] **NEW c3860a (MEDIUM -- make the all-time-count restamp"

for anchor in (SPAN_START, SPAN_NEXT):
    assert orig.count(anchor) == 1, f"anchor not unique or missing: {anchor[:70]}"

s, e = orig.index(SPAN_START), orig.index(SPAN_NEXT)
assert s < e, "span start not before next-anchor"
span_text = orig[s:e]

EXPECTED_IDS = ["3875", "3874", "3873", "3872", "3871", "3870"]
n_heads = len(re.findall(r"^- \[x\] \*\*CLOSED c\d+ -- (?:BUILD|QUALITY) slot", span_text, re.M))
assert n_heads == len(EXPECTED_IDS), f"span report-block count {n_heads} != {len(EXPECTED_IDS)}"
for cyc in EXPECTED_IDS:
    assert re.search(rf"^- \[x\] \*\*CLOSED c{cyc}\b", span_text, re.M), f"c{cyc} head not found in span"

# the kept report blocks must be OUTSIDE the span
for keep in ("3879", "3878", "3877"):
    assert not re.search(rf"^- \[[ x]\] \*\*CLOSED c{keep}\b", span_text, re.M), \
        f"c{keep} head is inside the span -- must be KEPT"
# the live one-off block and open items bounding the span must stay out
for must_stay in (r"^- \[x\] \*\*CLOSED c3876\b", r"^- \[ \] \*\*NEW c3876a\b",
                  r"^- \[ \] \*\*NEW c3860a\b"):
    assert not re.search(must_stay, span_text, re.M), f"{must_stay} is inside the span -- must stay LIVE"

# --- GUARD 1: the span may hold only CLOSED report-block heads ---------
other_heads = re.findall(r"^- \[[ x]\] \*\*(?!CLOSED c(?:3875|3874|3873|3872|3871|3870)\b)\S.*", span_text, re.M)
assert not other_heads, f"SPAN CONTAINS AN UNEXPECTED TOP-LEVEL HEAD -- refusing: {other_heads}"
assert not re.search(r"^- \[ \] \*\*", span_text, re.M), "SPAN CONTAINS AN OPEN ITEM -- refusing"

# --- GUARD 2 (c3724/c3748): promote nested actionables, never strand ----
nested = [l for l in span_text.split("\n") if NESTED.match(l)]
live_nested = [l for l in nested if not RESOLVED_NEARBY.search(l)]
assert not live_nested, f"unexpected nested actionable(s) in span -- promotion needed: {live_nested}"

# every narrative "NEW cNNNN" mention inside the span must have a live
# top-level copy OUTSIDE the span.
mentioned = sorted(set(re.findall(r"`?NEW c(\d+[a-z]?)`?", span_text)))
outside = orig[:s] + orig[e:]
unresolved = [mid for mid in mentioned if not re.search(rf"^- \[ \] \*\*`?NEW c{mid}\b", outside, re.M)]
assert not unresolved, f"NEW c{unresolved} mentioned in the cut span with no live top-level copy outside it"

# --- build the new live file in MEMORY (verify, THEN write) -------------
new_text = orig[:s] + orig[e:]

archive_text = (
    "\n## Archived by cycle 3879 (floor-3 report-block rotation -- `bin/check-doc-size`\n"
    "## read tasks/queue.md TRIM DUE at 233.5KB/1031 lines against its own 225KB line,\n"
    "## with negative headroom. Census RE-DERIVED fresh: 8 report blocks were live\n"
    "## (c3876 excluded -- its head reads \"QUALITY/GROWTH slot\", not \"QUALITY slot\",\n"
    "## so it fails the pool regex), so 6 rotate -- c3878/c3877 are the newest 2 by\n"
    "## cycle id and stay KEPT, plus this cycle's own c3879 block. ONE contiguous span\n"
    "## (c3875/c3874/c3873/c3872/c3871/c3870): unlike c3872's rotation, no live open\n"
    "## item or one-off closure sits between any two of these six. Bounded before by\n"
    "## the live `CLOSED c3876` block (+ its nested `NEW c3876a`) and after by the live\n"
    "## open item `NEW c3860a`, both kept untouched. 0 live nested actionables\n"
    "## stranded -- every narrative NEW-c mention inside the span (3162, 3372, 3483,\n"
    "## 3720a, 3731a, 3824a, 3847a, 3856b) was confirmed BY SCRIPT to have a live\n"
    "## top-level copy outside the cut. Full narrative for every rotated cycle also\n"
    "## survives independently in state/STATUS.md and its archive.\n\n"
    + span_text.rstrip("\n") + "\n"
)

def nb(s):
    return [l for l in s.split("\n") if l.strip()]

removed = Counter(nb(span_text))
assert Counter(nb(new_text)) + removed == Counter(nb(orig)), "LOSSLESS CHECK FAILED -- nothing written"
assert span_text.rstrip("\n") in archive_text, "span missing from archive text"
for cyc in EXPECTED_IDS:
    assert f"**CLOSED c{cyc} " in archive_text, f"c{cyc} head missing from archive text"
    assert not re.search(rf"^- \[[ x]\] \*\*CLOSED c{cyc}\b", new_text, re.M), f"c{cyc} head still live -- cut did not land"

for keep_str in ("- [x] **CLOSED c3878", "- [x] **CLOSED c3877", "- [x] **CLOSED c3876",
                 "- [ ] **NEW c3876a", "- [ ] **NEW c3860a", "- [ ] **NEW c3847a",
                 "- [ ] **NEW c3824a", "- [ ] **NEW c3372"):
    assert keep_str in new_text, f"open item/closure lost -- refusing: {keep_str[:50]}"

def head_idx(cyc, text):
    m = re.search(rf"^- \[[ x]\] \*\*CLOSED c{cyc}\b", text, re.M)
    assert m, f"no top-level head found for c{cyc}"
    return m.start()
assert head_idx("3878", new_text) < head_idx("3877", new_text) < head_idx("3876", new_text)
assert len(re.findall(r"^- \[x\] \*\*CLOSED c\d+ -- (?:BUILD|QUALITY) slot", new_text, re.M)) == 2

with open(ARCHIVE, "a") as fh:
    fh.write(archive_text)
with open(QUEUE, "w") as fh:
    fh.write(new_text)
print(f"queue.md {len(orig)} -> {len(new_text)} bytes; archived {len(archive_text)} bytes "
      f"({len(EXPECTED_IDS)} report blocks, 1 span)")
