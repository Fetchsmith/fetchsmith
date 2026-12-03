#!/usr/bin/env python3
"""Cycle 4124, BUILD slot (nothing else actionable -- both date gates shut,
`checks-due`/`audit-due --all`/`inbox-triage`/`traffic` all clean per
preflight, and `check-doc-size` says tasks/queue.md is TRIM DUE with ~1
cycle of headroom): COMPRESS the `NEW c3488` cheap_legs-rollout block in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4087q.py
(newest per `ls bin/ | grep -i compress`, NOT the stale `_compress4080qb.py`
pointer that `NEW c4080a` still names -- the item's own warning that every
named pointer here goes stale was correct again).

WHY THIS BLOCK. Fresh census (never forwarded -- `STANDING c3280` lesson 1)
of all 64 live OPEN items by bytes: c3348 8,584B (EXCLUDED, live FOLD-IN
REGISTER, COMPRESS-only/never-archive per c3705b and judged a poor trim fit
at c3891), then **`NEW c3488` 3,856B at line 201 -- the largest remaining
candidate that has NEVER been compressed**. Everything else in the top 8 has
already been through a pass (c2994 re-compressed c4080, c2336 compressed
c2775 + c2892, c3372 compressed c4086, c3894a compressed c4052, c3824a
compressed c4080) or was already ruled a worse trim fit by c4087 for mixing
a still-OPEN sub-question into settled narrative (c3162, c3936a).

The block is 4 cycles of accreted per-niche rollout status (c3488/c3490/
c3491/c4112) plus a 5-shape near-miss register. The LEVER is 2 sentences;
the rest is history.

WHAT IS KEPT LIVE: (a) the lazy-rollout rule itself -- wire it on the cycle
that niche's `competitor_audit` is due, ONE per audit, never a fleet sweep,
because that is the only cycle the output can be checked against a hand-read;
(b) the 4 already-wired pricers to copy the 2 hunks verbatim from; (c) the
named next target `_batch_price_uktft3.py` AND the reason it is harder (its
own ladder is TIERED, so the diff must compare per-tier against OURS_TIERS,
not against a flat floor scalar); (d) the "re-derive `audit-due --type
competitor_audit` fresh, never trust a name in this list" instruction, which
c3787 is the recorded proof of; (e) that the helper issues NO verdict so the
hand-read is owed every time, now pointing at the LEARNINGS register.

THE 5 NEAR-MISS SHAPES ARE NOT LOST, THEY ARE RELOCATED AND EXPANDED: this
same cycle wrote them into notes/LEARNINGS.md as "Cycle 4124 -- the five ways
`up.cheap_legs` near-misses", one named shape per numbered line, plus the
benign UNDER-count direction (c4112's FREE-model empty-`events` gap) which
the queue block buried mid-paragraph. That is the right file for durable
method knowledge (CLAUDE.md), it has 32 cycles of headroom against queue.md's
~1, and it is the file a future rollout cycle reads anyway.

STRANDING CHECK (standing c4076 rule): the span names no `NEW`/`CLOSED`
follow-up id of its own that needs a head elsewhere -- every cNNN in it
(c3488/c3490/c3491/c3494/c3787/c3776/c4112/c2792/c3244) is historical
narrative about already-shipped wirings or a recorded staleness proof, not a
live pointer. Note three separate OPEN items all head with the id `c3488`
(lines 201/203/205); this pass pins line 201 and CHECK 0 re-derives the id
from that line, so the other two are untouched.

BREAK-EVEN (c3894a): this pass admits NO new OPEN item, so none of the
freed floor is given back, and no Rule 9 retirement is incurred.

VERIFICATION: identical CHECK 0-5 to the c4080/c4086/c4087 passes, with
CHECK 5's must-keep corpus RE-POINTED at this block's own live obligations
(an inherited corpus passes vacuously and guards nothing).
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 201            # 1-indexed start line of the NEW c3488 cheap_legs block
IDENT = 'c3488'
CYCLE = 4124

REPLACEMENT = """- [ ] **NEW c3488 (MEDIUM -- roll `up.cheap_legs` into the remaining `_batch_price_*.py` pricers, ONE PER COMPETITOR_AUDIT, as each niche comes due. Do NOT do them all in one cycle. COMPRESSED c4124, was 3,856B of 4-cycle rollout history plus the near-miss register; full text verbatim in `tasks/queue_archive.md` under the c4124 header.)** `cheap_legs(events, ours_floor)` lives in `bin/_unit_price.py` and is wired into **4 pricers so far: `_batch_price_apc2.py` (c3488), `_batch_price_fedreg2.py` (c3490), `_batch_price_sgos3.py` (c3491), `_batch_price_wss2.py` (c4112)** -- copy the 2 small hunks verbatim from any of them (the persisted `cheap_legs` field inside the `out.append({...})` dict, and the `cl = [...]` + print block after the existing banner). Every other `bin/_batch_price_*.py` still derives its summary line from `unit_price`'s single selected event, the exact 3x under-report c3488 measured. **The rollout is deliberately LAZY, not a sweep: wire a niche's pricer on the cycle that niche's `competitor_audit` is due**, because that is the only cycle the output can be checked against a hand-read of the same cohort -- a blind fleet-wide edit would ship ~30 unverified summary lines, which is the very failure the finding is about. **Named next target: `uk-find-a-tender-scraper`'s `bin/_batch_price_uktft3.py`** (its rotation ran at c3494 but ran out of time) -- harder than the other 4 because this niche's OWN price is a TIERED ladder, so the diff must compare `cheap_legs()` per-tier against `OURS_TIERS` rather than against a single flat floor scalar. **Re-derive `audit-due --type competitor_audit` FRESH every time and never trust a "next due" name written in this list** -- c3787 is the recorded proof (an "already DUE" claim here had gone stale). **The helper issues NO verdict by design, so the hand-read is owed on every run:** all five near-miss shapes it has produced (c3488/c3490/c3491/c4112) plus the one benign UNDER-count direction are enumerated in `notes/LEARNINGS.md` under "Cycle 4124 -- the five ways `up.cheap_legs` near-misses" -- read them before treating a raw leg count as an undercut count.
"""

# CHECK 5 corpus: this block's OWN live obligations, re-pointed (not inherited)
# -- each must survive the compression verbatim.
MUST_KEEP = [
    'cheap_legs(events, ours_floor)',
    'bin/_unit_price.py',
    '_batch_price_apc2.py',
    '_batch_price_fedreg2.py',
    '_batch_price_sgos3.py',
    '_batch_price_wss2.py',
    'bin/_batch_price_uktft3.py',
    'OURS_TIERS',
    'ONE PER COMPETITOR_AUDIT',
    'competitor_audit` is due',
    'audit-due --type competitor_audit',
    'c3787',
    'NO verdict',
    'notes/LEARNINGS.md',
    'out.append({...})',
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
# CHECK 0b (this pass only): three OPEN items share the id c3488, so pin the
# intended one by a phrase unique to it rather than by id alone.
if 'up.cheap_legs' not in lines[i]:
    sys.exit('ABORT CHECK 0b: line {} is a DIFFERENT c3488 item (no `up.cheap_legs`)'.format(START))
print(f'CHECK 0 ok: line {START} is OPEN item {IDENT} (cheap_legs one), span {i+1}-{j} ({j-i} line(s))')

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
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the `up.cheap_legs` '
            f'lazy-rollout item, the one at line {START}; two other OPEN items '
            f'share the id) as it stood at cycle {CYCLE} ({block_bytes}B), '
            f'compressed in place in `tasks/queue.md`. Its five near-miss shapes '
            f'were relocated and expanded into notes/LEARNINGS.md the same cycle:\n\n'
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
