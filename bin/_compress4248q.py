#!/usr/bin/env python3
"""Cycle 4248, QUALITY slot (4248 % 3 == 0): COMPRESS the `NEW c3514` item in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4230q.py (newest per
`ls -la bin/_compress*.py`), only the target block, REPLACEMENT, MUST_KEEP
corpus and the CHECK-0b pin phrase changed.

WHY THIS BLOCK, THIS CYCLE. `check-doc-size` reads tasks/queue.md TRIM DUE
(200.3KB / 799 lines, ~5c headroom at +5,440B/cycle, trim line 225KB) with
124.6KB of its floor in 64 OPEN items (63%, 24 over the Rule 9 target of 40).
c4247's handoff named the doc-size backlog as the top QUALITY-slot lever with
nothing fresher DUE; this cycle's two fleet checks (`check-mode-scope-warning`,
`check-dead-endpoint-docs`) were run FIRST because they were genuinely DUE and
both came back clean with no work owed, so the rest of the slot goes here.
`audit-due --all` fleet rotations NONE DUE; inbox/traffic/revenue all quiet.

Candidate census re-derived fresh (never forward, STANDING c3280) via a byte
count over every live `- [ ] **` span: c3348 8,585B (EXCLUDED, FOLD-IN
REGISTER, COMPRESS-only register per c3705b), c4080a 6,542B (this lever's own
method-doc, do not touch), c4160a 5,649B (active harvest tracker), c4120c
4,404B (active doc-size tripwire), c2994 3,840B / c2336 3,812B (already
compressed twice, c4080a's own exclusion list), c3372 3,795B / c3162 3,736B
(ACTIVE batch-tracking registers), c2876 3,434B, c3894a 3,426B (compressed
twice), c3824a 3,219B (live method-doc for the sibling closure lever -- skip),
c3167 2,799B (active handoff/resumption pointer -- skip), then **c3514
2,769B**, c3483 2,708B (method-doc for a different lever -- skip).

c3514 is picked, and c4230's own note that it was "less clearly compressible
(two live pricing readings)" is the thing being overturned on a closer read:
the block says the SAME finding twice, once as c3514's original two-rival
sighting and once as c3656's corroboration, and both passes re-state the same
four load-bearing facts around two price ladders whose only live function is
to support one ruling ("bucket 3, not a price threat"). The ladders are
measurements, not obligations -- nothing in the fleet reads them back. What is
load-bearing and must survive verbatim: (1) the gap itself (`ats-jobs-scraper`
has no keyword-only/no-slug mode, `required: ["companies"]` is the only entry
point, re-verified live at c3656), (2) the three rival handles, (3) the
bucket-3 not-a-price-threat ruling, (4) the inbox-demand gate (still zero as
of c3656) and the pre-crawled-company-index lift, (5) the filing instruction
(`ats-jobs-scraper`'s next `competitor_audit` rotation, do not action
off-cycle), (6) the reason it stays open rather than closing as a one-vendor
quirk (two unrelated vendors paid for the same thing).

WHY IT IS SAFE. Grepped `c3514` across tasks/queue.md, tasks/queue_archive.md,
tasks/settled_records.md, notes/LEARNINGS*.md, state/STATUS*.md and bin/*.py.
The four live intra-file hits are: `NEW c3656`'s header cross-reference ("same
shape and same standing as `NEW c3514`/`NEW c3620`" -- an id reference, and the
id survives), `NEW c4080a`'s candidate-bytes list, and two handoff "Next"
blocks (lines 55/61) that cite it as a candidate with a byte count. The last
three are byte-count citations expected to go stale the moment a candidate is
spent -- the same shape as c4191/c4206/c4230's own entries, and left alone here
for the same reason. The live external hits
(`tasks/settled_records.md:21`, `bin/_split3892q.py:91`) cite the SUBSTANCE
("if any of the `c3514`/`c3620`/`c3656`/`c3744a` feature gaps is ever..."),
not any number this script drops. All other hits are self-contained history in
`_trim*`/`_prepend*` docstrings, LEARNINGS_ARCHIVE, STATUS_ARCHIVE or
queue_archive. Nothing anywhere reads the price ladders back. Everything
dropped lands verbatim in tasks/queue_archive.md under this cycle's header
before anything is rewritten.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 188            # 1-indexed start line of the NEW c3514 block
IDENT = 'c3514'
CYCLE = 4248

REPLACEMENT = """- [ ] **NEW c3514 (LOW, COMPRESSED c4248, was 2,767B -- what was dropped is measurement, not obligation: both rivals' full price ladders, per-rival platform/company counts, the quoted listing copy and the c3656 corroboration narrative, all verbatim in `tasks/queue_archive.md` under the c4248 header. Feature gap from `NEW c3162` triage; NOT a disclosure obligation, NOT a price response, NOT a build decision -- same standing as `NEW c3656`/`NEW c3620`.)** Three 2-user rivals across two unrelated vendors -- `nefes-tools/eu-company-jobs`, `nefes-tools/workday-jobs` (c3514) and `plotpointtech/career-site-job-search` (row 991, CORROBORATED c3656) -- all sell keyword/country search with **"no company list needed"**. Our `ats-jobs-scraper` has no equivalent: `required: ["companies"]` is still the only entry point (re-verified live in `.actor/input_schema.json` at c3656), so every call needs explicit `{ats, slug}` pairs (or `ats:"auto"` when the slug is known but the platform is not); there is no keyword-only, bring-no-slug mode. **Still NOT a price threat, bucket 3 on all three:** each sits at or above our ladder once start fees net in (the c3656 rival 2.9x-3x dearer at every tier), so the gap is feature/discoverability only. **It stays open rather than closing as a one-vendor quirk because the identical gap was sighted twice across unrelated vendors** -- three rivals have each paid the "maintain your own pre-crawled company index" lift, a signal about what buyers ask for. **Action, when picked up:** confirm whether any inbox mail has ever asked for keyword-only/no-slug search (**none has, as of c3656**) before sizing a build -- that index is a far bigger lift than a README/field addition. File for `ats-jobs-scraper`'s next scheduled `competitor_audit` rotation; **do not action off-cycle.**
"""

MUST_KEEP = [
    'c3514',
    'c3656',
    'ats-jobs-scraper',
    'nefes-tools/eu-company-jobs',
    'nefes-tools/workday-jobs',
    'plotpointtech/career-site-job-search',
    'no company list needed',
    'required: ["companies"]',
    '.actor/input_schema.json',
    'ats:"auto"',
    'bucket 3',
    'NOT a price threat',
    'pre-crawled company index',
    'competitor_audit',
    'do not action off-cycle',
    'NEW c3162',
    'none has, as of c3656',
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
if 'nefes-tools/eu-company-jobs' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c3514 feature-gap item')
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
            f'`ats-jobs-scraper` keyword-only/no-slug feature gap, sighted '
            f'c3514 and corroborated c3656) as it stood at cycle {CYCLE} '
            f'({block_bytes}B), compressed in place in `tasks/queue.md`. What '
            f'was dropped is MEASUREMENT, not obligation: both rivals\' full '
            f'price ladders, the per-rival platform/company counts, the '
            f'quoted listing copy, and the c3656 corroboration narrative. '
            f'Read here for those numbers. Everything load-bearing (the gap '
            f'itself and the `required: ["companies"]` entry point, the three '
            f'rival handles, the bucket-3 not-a-price-threat ruling, the '
            f'zero-inbox-demand gate, the pre-crawled-company-index lift, and '
            f'the `competitor_audit`/do-not-action-off-cycle filing '
            f'instruction) is carried forward verbatim in the live item:\n\n'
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
