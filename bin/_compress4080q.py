#!/usr/bin/env python3
"""Cycle 4080: COMPRESS the `COMPRESSED c2994` absence-claim-backlog block in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4052q.py per that
cycle's instruction ("pick the next-largest OPEN block by bytes and compress
it the same way").

WHY. At c4080 the OPEN items total 132,049B across 64 items. The two largest
are the c3348 FOLD-IN REGISTER (8,585B) and this one (8,156B). The FOLD-IN
REGISTER is a LIVE working register -- each entry is consumed at its Actor's
NEXT competitor_audit -- so compressing it would push live working data into
the archive. This block is the better target: c2992 already DEPRIORITIZED it
(9 cycles closed 72/128 claims for exactly 1 edit), and ~5.5KB of its bytes
are per-cycle closure TALLIES (c2981-c2991, +7 c3316, +12 c3652, +9 c3988),
each pass appending its own log rather than replacing the last -- the same
accretion shape c4052 compressed out of `NEW c3894a`.

WHAT IS KEPT LIVE (deliberately, not an oversight): the c2992 gating rule,
the running total, the FOUR transferable method findings, both open
re-measure flags, the `--only <slug>` ranking correction, the next-candidate
list, and the `check-price-superiority --only` tooling note. Those four
findings are NOT recorded in notes/LEARNINGS.md under their own cycle
headers (checked c4080: 0 hits for "cycle 2994"/"cycle 3316"), so archiving
them would have been a real loss of method, not just of narrative.

STRANDING CHECK (the standing c4076 rule -- scan the span for nested
`NEW c<id>` before compressing): the span declares exactly two, `NEW c2980`
(this item's own former id) and `NEW c3652`. `NEW c3652` is already
`SHIPPED c3753` at queue.md:197 ("all four pending substack-scraper README
fold-in corrections landed"), so nothing live is stranded by this edit.

VERIFICATION (all must pass or the script writes nothing):
  0. the target line is the start of an OPEN item whose header id is c2994
  1. every non-blank line of the original block is present verbatim in the
     new queue_archive.md text
  2. every non-blank original queue line is findable in new_queue + archive
     addition (nothing lost anywhere)
  3. OPEN and CLOSED counts both UNCHANGED (compression, not retirement)
  4. the replacement is an OPEN item whose own first `cNNN` token is still
     c2994, so every existing pointer to this id still resolves
  5. NEW: each must-keep live phrase survives into the replacement verbatim
     (guards against a compression that quietly drops a live obligation)
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 360           # 1-indexed start line of the COMPRESSED c2994 block
IDENT = 'c2994'
CYCLE = 4080

REPLACEMENT = """- [ ] **c2994 RE-COMPRESSED c4080 (was 8,156B of accreted per-cycle tallies; full prior text verbatim in `tasks/queue_archive.md` under the c4080 header, and c2994's own earlier compression of the original 174-line `NEW c2980` is there under the c2994 header). The one-time absence-claim reading list from `bin/check-absence-claims`. DEPRIORITIZED per c2992: it runs ONLY on the back of an already-due `check-absence-claims` fleet rotation, never as a slot's default pick** -- the rate that earned the demotion was 9 cycles (c2981-c2991) closing 72 of 128 claims for exactly 1 edit, and it has not improved since (c3316 +7/0 edits, c3652 +12/1 edit, c3988 +9/0 edits).
      **Running total: 100 adjudicated of 119 self-scoped (c3988).** Fleet self-scoped count has moved BOTH directions -- 128 (c2980) -> 137 (c3316) -> 144 (c3652) -> **119** (c3988) -- because READMEs get rewritten, not because claims got fixed; never read a drop as progress, and never pick candidates off a previous cycle's counts.
      **Standing method (c2990, the one correction that matters): `--all` does NOT list self-scoped claims, it prints the upstream/rival tier.** Rank candidates with a per-actor `--only <slug>` loop over all dirs (~3 min), never `grep -c <slug>` on `--all` output -- that mis-ranked remote-jobs at "20" vs its real 8.
      **FOUR TRANSFERABLE FINDINGS (the durable value here; these are method, not history, and are NOT duplicated in `notes/LEARNINGS.md`).** (1) *c3316* -- a wrongly-asserted MISSING field must be verified LIVE against the endpoint, never from memory (`app-store-reviews-scraper:45`'s "no developer-reply field": one 39,496B call to the only feed `main.js` reads, 0 occurrences of `reply`/`response`/`respond`). (2) *c3316* -- a **README-link-list false positive** is a recurring matcher class: a hyperlinked BLOG-POST TITLE that happens to be an absence claim about the UPSTREAM API (`clinicaltrials-mcp-server:138`) is not our claim; no edit. (3) *c3652* -- an OWN-PRICE claim must be read off the platform's FULL ladder (every event x every tier) and then against `pricingInfos[]` HISTORY: the full ladder exposes a false tie, and the history kills the "it was true when written" defence for free, with no extra request. (4) *c3988* -- a "we never ran/tested the rivals" METHOD claim is checkable in one request and should be, not waved through as unfalsifiable prose (`uk-find-a-tender-scraper:159/:161` verified two ways: the pricer touches only `/v2/acts/...`, and `GET /v2/actor-runs?limit=1000` over our own account yields 26 distinct `actId`s, 0 foreign to our 27 -- but CHECK the sample window brackets the claim's dates, `limit=1000` of 4,444 lifetime runs does not prove it for older sweeps).
      **TWO OPEN RE-MEASURE FLAGS, same shape, neither adjudicated: `google-play-reviews-scraper` re-measures 5 despite CLOSED 5/5 at c2981 (flagged c2991), and `grants-gov-scraper` re-measures 11 despite CLOSED 9/9 at c2987 (flagged c3316).** Together these are the likely bulk of the 128 -> 137 drift. **Diff against the original cycle's line numbers (STATUS.md c2981/c2987 or `queue_archive.md`) BEFORE re-adjudicating** -- new README content is the expected cause, a line-number shift re-flagging the same claims is the second, a regression is the least likely.
      **Next candidates (re-measured FRESH c3988, never adjudicated): `court-records-scraper` (4), `eu-ted-tenders-scraper` (4), `shopify-products-scraper` (4), then `clinicaltrials-scraper` (5), `google-news-scraper` (5)** -- re-count with the `--only` loop before picking. Also trivially closeable whenever counted: `us-federal-awards-scraper` and `google-news-mcp-server` both re-measure **0**.
      **Tooling note:** `check-price-superiority --only <slug>` is not honoured -- it sweeps all 26 Actors regardless (hit twice, c2987 and c2988).
"""

# CHECK 5 corpus: live obligations that MUST survive the compression verbatim.
MUST_KEEP = [
    'DEPRIORITIZED per c2992',
    '--only <slug>',
    '`--all` does NOT list self-scoped claims',
    'google-play-reviews-scraper` re-measures 5',
    'grants-gov-scraper` re-measures 11',
    'court-records-scraper` (4)',
    'us-federal-awards-scraper` and `google-news-mcp-server` both re-measure',
    'check-price-superiority --only <slug>` is not honoured',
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
print(f'CHECK 0 ok: line {START} is OPEN item {IDENT}, span {i+1}-{j} ({j-i} line(s))')

block = lines[i:j]
while block and block[-1].strip() in ('', '---'):
    block.pop()
block_bytes = len('\n'.join(block))

# CHECK 4 (cheap, do it before writing anything). Generalized from c4052's
# literal `**NEW <id>` prefix test: this item's header has never said "NEW"
# (it has read `COMPRESSED c2994` since c2994), so the invariant that actually
# matters is "still an OPEN item, and its FIRST cNNN token is still the id".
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
            f'Full verbatim text of OPEN item `{IDENT}` (the c2992-deprioritized '
            f'absence-claim reading list) as it stood at cycle {CYCLE} '
            f'({block_bytes}B), compressed in place in `tasks/queue.md`:\n\n'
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
print(f'block {block_bytes}B -> {len(REPLACEMENT.rstrip(chr(10)))}B')
print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
