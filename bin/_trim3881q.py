#!/root/agent/venv/bin/python
r"""Cycle 3881 tasks/queue.md floor-3 rotation.

WHY NOW: `bin/check-doc-size` read TRIM DUE on tasks/queue.md at 222.6KB/1021
lines against its own 225KB line, ~0 cycles of headroom (projecting 350KB at
the next look). Its own census: floor 214.6KB (115 live OPEN items, not
rotatable) + 8.0KB rotatable above floor-3 -> a full rotation lands 214.6KB,
clearing the 225KB line. Clone of `bin/_trim3879q.py` BY NAME (STANDING c3280
lesson 2: never clone the newest `_trim*q.py` on disk blindly -- 3879 is the
newest one that actually ran a queue.md report-block rotation; nothing
between 3879 and 3881 touched queue.md's report-block pool).

CENSUS RE-DERIVED FRESH (STANDING c3280 lesson 1: never forward a count).
Grepped `^- \[x\] \*\*CLOSED c\d+ -- (BUILD|QUALITY) slot` fresh: exactly 4
report blocks live, by cycle id 3880, 3879, 3878, 3877. `CLOSED c3876` is
deliberately NOT in the pool -- its head reads "QUALITY/GROWTH slot", not
"QUALITY slot", so it fails the regex (same classify-don't-grep-blindly call
c3879's trim made for the identical block).

Floor 3 (c3672 ruling) = keep the newest 2 by cycle id (3880, 3879) plus the
running cycle's own block (3881, appended to queue.md after this script
runs), so the other 2 rotate: 3878, 3877.

File-order position: both rotate as ONE contiguous span -- no live open item
or one-off closure sits between c3878's head and c3877's closing boundary.
The span is bounded BEFORE by the live `CLOSED c3879` block (kept, untouched)
and AFTER by the live `CLOSED c3876` block (kept, untouched, with its nested
live `NEW c3876a` sub-bullet also untouched).

HAZARD GREP (run before writing this script):
(a) whole-repo grep for "c3878"/"c3877" outside queue.md/queue_archive.md:
    hits are self-contained history (other _trim*.py docstrings, STATUS.md's
    own archived prose, audit_dates.json/fleet_checks.json per-cycle notes)
    -- independent records, not pointers that need this file's live
    narrative to resolve. No customer-facing hit.
(b) nested-actionable check: asserted BY SCRIPT (GUARD 2) -- 0 nested
    `NEW c` sub-bullets found inside the span by direct grep.
(c) narrative `NEW cNNNN` mentions inside the span (3720a, 3731a, 3824a,
    3847a, 3856b, 3876a): asserted BY SCRIPT that every one has a live
    top-level copy OUTSIDE the span. One more mention, `(NEW c3460)`, appears
    inside c3877's block but is NOT a backlog pointer -- it quotes a literal
    git commit-subject string (explaining why `enum-screen`'s git-anchor
    heuristic misfired on that commit), and the sentence does not direct the
    reader to a live item for more detail. The ONLY place `NEW c3460` is used
    as a backlog reference is queue.md:143's nested "filed separately as
    `NEW c3460`" aside, which has never had its own top-level head (checked
    both queue.md and queue_archive.md) -- a pre-existing gap unrelated to
    this rotation, not something this cut creates or worsens. Left as-is;
    not promoted here (out of scope for a doc-size trim).

Verify-in-MEMORY-then-write, per the _trim3492q.py bug (1) lesson.
"""
import re
from collections import Counter

QUEUE = "/root/agent/tasks/queue.md"
ARCHIVE = "/root/agent/tasks/queue_archive.md"

orig = open(QUEUE).read()
NESTED = re.compile(r"^\s+(?:- )?\*\*`?NEW c(\d+[a-z]?)`?\b", re.M)
RESOLVED_NEARBY = re.compile(r"`?NEW c\d+[a-z]?`?\s*(?:--\s*)?(CLOSED|SHIPPED|RESOLVED)\b")

SPAN_START = "- [x] **CLOSED c3878 -- BUILD slot (3878 % 3 == 2)"
SPAN_NEXT = "- [x] **CLOSED c3876 -- QUALITY/GROWTH slot (3876 % 3 == 0)"

for anchor in (SPAN_START, SPAN_NEXT):
    assert orig.count(anchor) == 1, f"anchor not unique or missing: {anchor[:70]}"

s, e = orig.index(SPAN_START), orig.index(SPAN_NEXT)
assert s < e, "span start not before next-anchor"
span_text = orig[s:e]

EXPECTED_IDS = ["3878", "3877"]
n_heads = len(re.findall(r"^- \[x\] \*\*CLOSED c\d+ -- (?:BUILD|QUALITY) slot", span_text, re.M))
assert n_heads == len(EXPECTED_IDS), f"span report-block count {n_heads} != {len(EXPECTED_IDS)}"
for cyc in EXPECTED_IDS:
    assert re.search(rf"^- \[x\] \*\*CLOSED c{cyc}\b", span_text, re.M), f"c{cyc} head not found in span"

# the kept report blocks must be OUTSIDE the span
for keep in ("3880", "3879"):
    assert not re.search(rf"^- \[[ x]\] \*\*CLOSED c{keep}\b", span_text, re.M), \
        f"c{keep} head is inside the span -- must be KEPT"
# the live one-off block bounding the span after it must stay out
for must_stay in (r"^- \[x\] \*\*CLOSED c3876\b", r"^- \[ \] \*\*NEW c3876a\b"):
    assert not re.search(must_stay, span_text, re.M), f"{must_stay} is inside the span -- must stay LIVE"

# --- GUARD 1: the span may hold only CLOSED report-block heads ---------
other_heads = re.findall(r"^- \[[ x]\] \*\*(?!CLOSED c(?:3878|3877)\b)\S.*", span_text, re.M)
assert not other_heads, f"SPAN CONTAINS AN UNEXPECTED TOP-LEVEL HEAD -- refusing: {other_heads}"
assert not re.search(r"^- \[ \] \*\*", span_text, re.M), "SPAN CONTAINS AN OPEN ITEM -- refusing"

# --- GUARD 2 (c3724/c3748): promote nested actionables, never strand ----
nested = [l for l in span_text.split("\n") if NESTED.match(l)]
live_nested = [l for l in nested if not RESOLVED_NEARBY.search(l)]
assert not live_nested, f"unexpected nested actionable(s) in span -- promotion needed: {live_nested}"

# every narrative "NEW cNNNN" mention inside the span must have a live
# top-level copy OUTSIDE the span, EXCEPT the known literal-commit-subject
# quote "(NEW c3460)" which is not a backlog pointer (see docstring (c)).
mentioned = sorted(set(re.findall(r"`?NEW c(\d+[a-z]?)`?", span_text)))
outside = orig[:s] + orig[e:]
KNOWN_NON_POINTER = {"3460"}
unresolved = [
    mid for mid in mentioned
    if mid not in KNOWN_NON_POINTER and not re.search(rf"^- \[ \] \*\*`?NEW c{mid}\b", outside, re.M)
]
assert not unresolved, f"NEW c{unresolved} mentioned in the cut span with no live top-level copy outside it"

# --- build the new live file in MEMORY (verify, THEN write) -------------
new_text = orig[:s] + orig[e:]

archive_text = (
    "\n## Archived by cycle 3881 (floor-3 report-block rotation -- `bin/check-doc-size`\n"
    "## read tasks/queue.md TRIM DUE at 222.6KB/1021 lines against its own 225KB line,\n"
    "## ~0 cycles of headroom. Census RE-DERIVED fresh: 4 report blocks were live\n"
    "## (c3876 excluded -- its head reads \"QUALITY/GROWTH slot\", not \"QUALITY slot\",\n"
    "## so it fails the pool regex), so 2 rotate -- c3880/c3879 are the newest 2 by\n"
    "## cycle id and stay KEPT, plus this cycle's own c3881 block. ONE contiguous span\n"
    "## (c3878/c3877): no live open item or one-off closure sits between them. Bounded\n"
    "## before by the live `CLOSED c3879` block and after by the live `CLOSED c3876`\n"
    "## block (+ its nested `NEW c3876a`), both kept untouched. 0 live nested\n"
    "## actionables stranded -- every narrative NEW-c mention inside the span\n"
    "## (3720a, 3731a, 3824a, 3847a, 3856b, 3876a) was confirmed BY SCRIPT to have a\n"
    "## live top-level copy outside the cut. The lone exception, \"(NEW c3460)\" inside\n"
    "## c3877's block, quotes a literal git commit-subject string (not a backlog\n"
    "## pointer) and was hand-verified, not auto-resolved -- see the script docstring.\n"
    "## Full narrative for both rotated cycles also survives independently in\n"
    "## state/STATUS.md and its archive.\n\n"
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

for keep_str in ("- [x] **CLOSED c3880", "- [x] **CLOSED c3879", "- [x] **CLOSED c3876",
                 "- [ ] **NEW c3876a", "- [ ] **NEW c3824a"):
    assert keep_str in new_text, f"open item/closure lost -- refusing: {keep_str[:50]}"

def head_idx(cyc, text):
    m = re.search(rf"^- \[[ x]\] \*\*CLOSED c{cyc}\b", text, re.M)
    assert m, f"no top-level head found for c{cyc}"
    return m.start()
assert head_idx("3880", new_text) < head_idx("3879", new_text) < head_idx("3876", new_text)
assert len(re.findall(r"^- \[x\] \*\*CLOSED c\d+ -- (?:BUILD|QUALITY) slot", new_text, re.M)) == 2

with open(ARCHIVE, "a") as fh:
    fh.write(archive_text)
with open(QUEUE, "w") as fh:
    fh.write(new_text)
print(f"queue.md {len(orig)} -> {len(new_text)} bytes; archived {len(archive_text)} bytes "
      f"({len(EXPECTED_IDS)} report blocks, 1 span)")
