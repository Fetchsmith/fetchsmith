#!/usr/bin/env python3
"""Cycle 4140, QUALITY/GROWTH slot (4140 % 3 == 0): COMPRESS the `NEW c4132a`
price-drift-checker block in tasks/queue.md in place. Cloned BY NAME from
bin/_compress4124q.py (newest per `ls -la bin/_compress*.py`, NOT the stale
`_compress4080qb.py` pointer that `NEW c4080a` still names -- that item's own
warning that every named pointer here goes stale is now right four times).

WHY THIS CYCLE, AND WHY THIS BLOCK. `check-doc-size` on a fresh read: queue.md
247,394B, i.e. 14,750B under the 256KB Read cap at +5,440 B/cycle = ~2.7
cycles. That is `NEW c4120c`'s own escalation trigger ("sooner if
check-doc-size projects the 256KB Read cap inside 3 cycles"), so this stops
being a MEDIUM QUALITY-slot nicety and becomes the cycle's main work: if the
file crosses the cap, no future cycle can Read it at all.

Fresh census of all 65 live OPEN items by bytes (never forwarded -- STANDING
c3280 lesson 1) puts **`NEW c4132a` at 16,374B, line 21** -- more than DOUBLE
the next item (c3348 8,584B, EXCLUDED as the live FOLD-IN REGISTER,
COMPRESS-only/never-archive per c3705b) and ~3x every candidate `NEW c4080a`
names (c3372 3,794B, c3162 3,735B, c3936a 3,247B, c2895 2,881B -- all of
which that item's stale list still ranks first, and all of which have already
had a pass). c4132a is not on that list because it did not exist when the
list was written: it has accreted a full progress narrative every cycle for
five cycles (c4132/c4134/c4135/c4136/c4138/c4139), each one explicitly
"kept per the never-delete convention", in a SINGLE 16KB line.

WHY IT IS SAFE -- the detail is already duplicated, verbatim and in more
depth, in the script's OWN docstring. `bin/check-published-price-drift` has
24,960 chars of docstring carrying `STATUS AT CYCLE 4132/4134/4135/4136/4138/
4139` blocks (lines 58/70/94/125/175/196) plus the numbered `KNOWN DEFECTS`
register naming the handle that exposes each defect (line 218ff). The queue
block itself says so: "Full detail: the script's own `STATUS AT CYCLE 4139`
and `KNOWN DEFECTS (5)` docstring blocks." The transferable method lesson is
ALSO already relocated -- notes/LEARNINGS.md:7422, "Cycle 4136 -- measure a
proposed fix against the corpus before you code it". So this pass archives
narrative that exists in two other places and keeps only what exists NOWHERE
else.

WHAT IS KEPT LIVE: (a) current measured state (75/151 checked, 7 historical,
69 UNPARSED, 2 drifts on the baseline README); (b) the 3 remaining defects in
priority order with the handle that exposes each, incl. that fixing (2)
closes both (2) and defect (5)'s `leadgenguy` half; (c) that (6) needs the
whole-file `disclosure_docs`/`disclosed_anywhere` treatment, not a per-window
fix; (d) the TIERED_RATE unit-noun/multi-hop trap (c4134's reverted
regression); (e) the definition of done; (f) the do-NOT-widen-tolerance rule;
(g) the UNCLASSIFIED-tool obligation plus the `state/fleet_checks.json`
escaped-JSON writer trap and its `NEW c3916a` (2) pointer -- this one lives
nowhere else and is the easiest thing to lose; (h) the standing warning that
this item's OWN proposed fixes have now been refuted three times, so read the
docstring rather than trusting a proposal written here.

STRANDING CHECK (standing c4076 rule): the span files no `NEW`/`CLOSED`
follow-up id of its own needing a head elsewhere -- `c4128a` is its already
closed predecessor and appears ONLY inside this span, and `c3916a` is a
pointer OUT to a live OPEN item (untouched). `grep -c c4132a` = 8: this
header plus 7 hits that are all CLOSED cycle-report blocks (c4135..c4139) and
the `Next (c4140)` steer -- history, not live dependants, so nothing needs
repointing.

BREAK-EVEN (c3894a): this pass admits NO new OPEN item, so none of the freed
floor is given back and no Rule 9 retirement is incurred. The pre-existing
Rule 9 debt from c4080 is untouched and still UNPAID.

VERIFICATION: identical CHECK 0-5 to the c4080/c4086/c4087/c4124 passes, with
CHECK 5's must-keep corpus RE-POINTED at this block's own live obligations
(an inherited corpus passes vacuously and guards nothing).
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 21             # 1-indexed start line of the NEW c4132a block
IDENT = 'c4132a'
CYCLE = 4140

REPLACEMENT = """- [ ] **NEW c4132a (HIGH, STILL OPEN -- definition of done NOT yet met. COMPRESSED c4140, was 16,374B of six-cycle progress narrative (c4132/c4134/c4135/c4136/c4138/c4139); full text verbatim in `tasks/queue_archive.md` under the c4140 header.)** Finish `bin/check-published-price-drift` (published-vs-live price drift, both directions). **READ THE SCRIPT'S OWN DOCSTRING FIRST, NOT THIS ITEM:** `STATUS AT CYCLE 4132/4134/4135/4136/4138/4139` plus the numbered `KNOWN DEFECTS` register (each defect named with the handle that exposes it) are the authoritative record, in more depth than this item ever carried. **State as of c4139 on the baseline README (`clinicaltrials-scraper`): 75/151 handle mentions checked, 7 historical, 69 honestly-UNPARSED, 2 candidate drifts, zero known false positives.** Defects (1)/(3)/(4)/(5-`emailemail67`)/(7) are FIXED; two real stale-price drifts have been caught and pushed along the way (`apt_marble` at c4132, `scrapers_lat` at c4136, both in the understates-our-own-advantage direction c4128 said nothing could see).
      **Still open, in priority order. (2) `leadgenguy`'s multi-hop two-hop arrow ladder** ("$0.004 (FREE/BRONZE) -> $0.0036 (SILVER) -> $0.0032 (GOLD+)") -- the highest-value fix left, because it is the ONLY thing separating both defect (2)'s open sub-case AND defect (5)'s `leadgenguy` half from CHECKED, so it is worth more than its single-defect label suggests. **Do NOT drop `TIERED_RATE`'s adjacent-unit-noun requirement without solving multi-hop first** -- that exact combination produced c4134's reverted regression (`ahmed_jasarevic`'s SILVER->GOLD+ hop read as if it were FREE->top, 8 new false positives for one fix). **(6) `velvety_bedbug`** -- its correction sits in a LATER SENTENCE of the same paragraph, entirely outside the handle's own window, so NO per-window mechanism (guard, position-compare, recognizer) can reach it; it needs the whole-paragraph/whole-file treatment `bin/check-price-superiority` already does for undercut disclosure (copy its `disclosure_docs`/`disclosed_anywhere` approach). **(8) `trusted_tech_spot`** -- a genuine SCOPE DECISION, not a bug: a figure published inside a dated sweep paragraph ("no pricing record at all -- never monetized, $0 per row today", 2026-10-30) is an as-of-date observation, not a present-tense claim, and this shape is common in sweep paragraphs; settle it before trusting the counts.
      **Definition of done (UNCHANGED since c4132): re-run `--only clinicaltrials-scraper` and get 0 drifts at coverage materially above the original 71/151** (coverage is no longer the binding constraint -- the 2 remaining drifts are); only then consider a second README, and only after a second clean README consider `state/fleet_checks.json`. **Do NOT widen tolerance to silence a flag -- 2% is already wider than any real reprice c4128 or c4132 saw.**
      **Standing method warning, earned three times (c4136, c4139, and c4134's revert): the fix THIS ITEM proposes has been refuted on measurement every time it was tried** -- c4136's "anchor the rate search to ~60 chars after the handle" was impossible (correct matches at 133/115/70 interleave with false ones at 120/79/54), and c4139's "prefer the LAST rate in a window with a forward-entry marker" was wrong twice over (the confirming sentence sits in the NEXT window, and its last rate is OUR own price). Measure a proposed cut against the corpus before coding it -- written up at `notes/LEARNINGS.md`, "Cycle 4136 -- measure a proposed fix against the corpus before you code it".
      **Owed when this item closes, and recorded nowhere else:** `bin/checks-due` reports `check-published-price-drift` as the ONE UNCLASSIFIED tool in `bin/` and warns that an unclassified tool is how `check-competitor-claims` rotted. It must NOT get a cadence entry while it still prints false-ish lines, so classify it on close -- and until then it belongs in a `not_cadence` group WITH the reason, not in limbo. Do that edit with care: `state/fleet_checks.json` has the same escaped-JSON hand-rolled-writer trap as `audit_dates.json` (see `NEW c3916a` (2)).
"""

# CHECK 5 corpus: this block's OWN live obligations, re-pointed (not inherited)
# -- each must survive the compression verbatim.
MUST_KEEP = [
    'bin/check-published-price-drift',
    'KNOWN DEFECTS',
    'STATUS AT CYCLE 4132/4134/4135/4136/4138/4139',
    '75/151',
    'leadgenguy',
    '$0.004 (FREE/BRONZE) -> $0.0036 (SILVER) -> $0.0032 (GOLD+)',
    'TIERED_RATE',
    'ahmed_jasarevic',
    'velvety_bedbug',
    'check-price-superiority',
    'disclosure_docs',
    'disclosed_anywhere',
    'trusted_tech_spot',
    'never monetized, $0 per row today',
    'only clinicaltrials-scraper',
    '71/151',
    'Do NOT widen tolerance',
    'UNCLASSIFIED',
    'not_cadence',
    'state/fleet_checks.json',
    'NEW c3916a',
    'notes/LEARNINGS.md',
]


def load():
    orig = Q.read_text()
    lines = orig.split('\n')
    spans_by_start = {}
    for i, l in enumerate(lines):
        if not l.startswith('- [ ] '):
            continue
        j = i + 1
        while j < len(lines) and not (lines[j].startswith('- [') or lines[j].startswith('## ')):
            j += 1
        spans_by_start[i + 1] = (i, j)
    return orig, lines, spans_by_start


orig, lines, spans_by_start = load()

# CHECK 0
if START not in spans_by_start:
    sys.exit(f'ABORT CHECK 0: line {START} is not the start of an OPEN item')
i, j = spans_by_start[START]
m = re.search(r'\bc(\d{3,4}[a-z]?)\b', lines[i])
got = 'c' + m.group(1) if m else None
if got != IDENT:
    sys.exit(f'ABORT CHECK 0: line {START} id is {got!r}, expected {IDENT!r}')
# CHECK 0b: pin the intended block by a phrase unique to it, not by id alone.
if 'definition of done' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c4132a checker item')
print(f'CHECK 0 ok: line {START} is OPEN item {IDENT}, span {i+1}-{j} ({j-i} line(s))')

block = lines[i:j]
while block and block[-1].strip() in ('', '---'):
    block.pop()
block_bytes = len('\n'.join(block).encode('utf-8'))

# CHECK 4
if not REPLACEMENT.startswith('- [ ] **'):
    sys.exit('ABORT CHECK 4: replacement is not an OPEN item header')
rm = re.search(r'\bc(\d{3,4}[a-z]?)\b', REPLACEMENT.split('\n')[0])
if not rm or 'c' + rm.group(1) != IDENT:
    sys.exit(f'ABORT CHECK 4: replacement header first id is {rm and rm.group(0)!r}, expected {IDENT!r}')

# CHECK 5
dropped = [p for p in MUST_KEEP if p not in REPLACEMENT]
if dropped:
    sys.exit(f'ABORT CHECK 5: {len(dropped)} must-keep live phrase(s) dropped, first: {dropped[0]!r}')

prior_archive = A.read_text()
addition = (f'\n## Compressed by cycle {CYCLE}\n\n'
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the '
            f'`bin/check-published-price-drift` published-vs-live price-drift '
            f'checker) as it stood at cycle {CYCLE} ({block_bytes}B), compressed '
            f'in place in `tasks/queue.md`. It was a single line carrying six '
            f'cycles of per-defect progress narrative (c4132/c4134/c4135/c4136/'
            f'c4138/c4139), each kept per the never-delete convention. Every '
            f'technical detail in it is also in the script\'s own docstring '
            f'(`STATUS AT CYCLE ...` blocks + the numbered `KNOWN DEFECTS` '
            f'register) and its method lesson in notes/LEARNINGS.md:\n\n'
            + '\n'.join(block) + '\n')
new_archive = prior_archive
if not new_archive.endswith('\n'):
    new_archive += '\n'
new_archive += addition

# CHECK 1
missing = [ln[:80] for ln in block if ln.strip() and ln not in new_archive]
if missing:
    sys.exit(f'ABORT CHECK 1: {len(missing)} block line(s) missing from archive, first: {missing[0]!r}')

repl_lines = REPLACEMENT.rstrip('\n').split('\n')
new_lines = lines[:i] + repl_lines + lines[j:]
new_queue = '\n'.join(new_lines)
if not new_queue.endswith('\n'):
    new_queue += '\n'

# CHECK 2
orig_nonblank = [l for l in lines if l.strip()]
haystack = new_queue + '\n' + addition
unfindable = [l for l in orig_nonblank if l not in haystack]
if unfindable:
    sys.exit(f'ABORT CHECK 2: {len(unfindable)} original line(s) unfindable, first: {unfindable[0][:120]!r}')

# CHECK 3
for label, pat in (('OPEN', r'^- \[ \] '), ('CLOSED', r'^- \[x\] ')):
    a = len(re.findall(pat, orig, re.M))
    b = len(re.findall(pat, new_queue, re.M))
    if a != b:
        sys.exit(f'ABORT CHECK 3: {label} count changed {a} -> {b} (compression must not change counts)')
    print(f'CHECK 3 ok: {label} count unchanged at {a}')

print('CHECK 1 ok: all original block lines present verbatim in queue_archive.md')
print(f'CHECK 2 ok: {len(orig_nonblank)} non-blank original line(s), 0 unfindable')
print(f'CHECK 4 ok: replacement is OPEN and still carries the {IDENT} id')
print(f'CHECK 5 ok: all {len(MUST_KEEP)} must-keep live phrase(s) survive')
print(f'block {block_bytes}B -> {len(REPLACEMENT.rstrip(chr(10)).encode("utf-8"))}B')
print(f'queue.md {len(orig.encode("utf-8"))}B -> {len(new_queue.encode("utf-8"))}B')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
