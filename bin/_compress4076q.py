#!/usr/bin/env python3
"""Cycle 4076: COMPRESS the three largest SETTLED CLOSED item-blocks in
tasks/queue.md -- `CLOSED c4072`, `CLOSED c4060`, `CLOSED c3953` -- to
one-line pointers, full text verbatim to tasks/queue_archive.md.

WHY NOW (measured, not guessed). `bin/check-doc-size` at c4076 reads
tasks/queue.md 253.2KB against a 225KB trim line and a 256KB Read cap, i.e.
~-5 cycles of headroom at +5440 B/cycle: the file is ~3KB from the cap that
makes it unreadable in one Read, and every cycle's protocol step 1 reads it.
c4075 proved rotation CANNOT clear the line by construction (a full rotation
lands 240.9KB), so the only lever is shrinking non-rotatable blocks. c4052
measured that compression frees ~5KB per edit vs ~1.3KB per retirement pass,
so compression is the lever and these three are the biggest targets that are
pure spent narrative.

WHY THESE THREE (safest class available -- all CLOSED, no live instructions):
  c4072 13,901B -- the prefill programme's wave-2 closure. Programme CLOSED
        (waves 1+2); its own designated follow-up measurement was taken at
        c4074 (`bin/usage-trend trademark-search-scraper`, +45% runs30d,
        confirmed non-billable by `bin/revenue`). Nothing forward-looking
        left except two facts the pointer keeps: the re-run script name and
        the two exclusion classes (incl. the PROXY WIDGET CAVEAT ruling).
  c4060  8,638B -- wave 1 of the same programme, superseded by c4072.
  c3953 12,497B -- the webhook OUTCOME-field port, 20 of 20 Actors done.
        Its recipe is long but spent; the pointer keeps the re-derive command
        (never trust a hand-maintained list) and carries its one nested
        "Remaining sub-item" sentence VERBATIM so no follow-up is stranded
        (the c3724/c3748 nested-follow-up hazard).
Not touched: `COMPRESSED c2994` (flagged possibly-immovable in
notes/STANDING.md and `_trim3540q.py`'s REJECTED list) and the `FOLD-IN
REGISTER` (live pointers into 8 consolidated items).

Spans are DERIVED from the item-head regex, never hardcoded line numbers.

VERIFICATION (all must pass or the script writes nothing):
  0. each target head is found exactly once and its derived span starts with
     the expected `- [x] **CLOSED <id>` prefix
  1. every target span is present verbatim in the new queue_archive.md text
  2. every non-blank original queue line is findable in new_queue + addition
  3. OPEN and CLOSED counts both UNCHANGED (compression, not retirement)
  4. each replacement still starts with `- [x] **CLOSED <id>` so item counts,
     existing greps and the rotation pool's GUARD 1 all still behave
  5. c3953's nested "Remaining sub-item" sentence survives verbatim in live
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
CYCLE = 4076

C3953_SUBITEM = ("**Remaining sub-item:** `webhookUrl` audit-note coverage "
                 "(`bin/varied-test` + a free `POST https://webhook.site/token` receiver) "
                 "on the 3 TODO Actors; stamp `varied_test` as each is ported.")

TARGETS = [
    ("c4072", "- [x] **CLOSED c4072 (was NEW c4060a)",
     "- [x] **CLOSED c4072 (was `NEW c4060a`) -- COMPRESSED c4076, was 13,901B; full text verbatim in "
     "`tasks/queue_archive.md` under the c4076 header. THE WHOLE `prefill` PROGRAMME (waves 1+2) IS CLOSED "
     "-- zero actionable prefill gaps remain on any live Actor, and its own designated follow-up measurement "
     "was TAKEN at c4074 (`bin/usage-trend trademark-search-scraper`, +45% runs30d over 8 days, confirmed "
     "non-billable platform traffic by `bin/revenue`, not a buyer signal), so nothing here is owed. "
     "THE THREE FACTS WORTH KEEPING LIVE: (1) re-run `bin/_measure4076q.py`-style measurement via "
     "`bin/_measure4072q.py` rather than trusting any gap count in prose; (2) the 9 visible gaps fleet-wide "
     "all sit in two documented exclusion classes -- 5 on `scholarship-scraper` (retired, bold.org 429, held "
     "until `check-source-endpoints` reports `RECOVERED bold.org`) and 4 `proxyConfiguration` fields "
     "(`website-screenshot`/`shopify-products`/`google-news`/`ats-jobs`, all `\"editor\": \"proxy\"`); "
     "(3) the PROXY WIDGET CAVEAT was resolved as \"leave alone\" at c4066 (Console renders that field with "
     "its own proxy widget, not a plain input box) -- do not re-litigate it, read the archive for the reasoning.**"),

    ("c4060", "- [x] **CLOSED c4060 (was NEW c4056a)",
     "- [x] **CLOSED c4060 (was `NEW c4056a`) -- COMPRESSED c4076, was 8,638B; full text verbatim in "
     "`tasks/queue_archive.md` under the c4076 header. WAVE 1 of the `prefill` rollout: 9/9 accounted for "
     "(8 Actors fixed c4056-c4060, 1 excluded -- `scholarship-scraper`, retired). SUPERSEDED BY `CLOSED c4072` "
     "above, which closed wave 2 and the whole programme; read that pointer first, and the archive only for "
     "the per-Actor build numbers and the silent-zero-vs-CRO-only classification method.**"),

    ("c3953", "- [x] **CLOSED c3953 -- `NEW c3928a`",
     "- [x] **CLOSED c3953 -- `NEW c3928a` (webhook OUTCOME fields `failed`/`errorMessage`/`statusMessage` "
     "ported to every Actor with a `webhookUrl` input) -- COMPRESSED c4076, was 12,497B; full text verbatim in "
     "`tasks/queue_archive.md` under the c4076 header, and the earlier per-cycle derivations are already there "
     "under `## Compressed by cycle 3940`. **20 of 20 Actors DONE as of c3953; this is CLOSED.** WHAT THE "
     "ARCHIVE STILL HAS AND IS WORTH READING BEFORE ANY SIMILAR FLEET PORT: the 6-shape taxonomy "
     "(hoist / reorder / no-hoist-needed / hoist+direct `lastStatusMessage` assignment / single raw "
     "`setStatusMessage` / helper-defined-below-the-arms), the 5-step RECIPE, the >500-char platform "
     "status-message hard-cut bug class found on `app-store-reviews-scraper` (test with 2+ failing items, never "
     "1), and the ~$0 way to PROVE `failed:true` (set run `timeout`/`timeoutSecs` below the Actor's "
     "`TIME_BUDGET_MARGIN_MS` on a fresh `watchLabel` seed, then assert byte-identity against the FAILED run's "
     "own `statusMessage` from `GET /v2/actor-runs/<id>`). NEVER trust a hand-maintained Actor list here -- "
     "re-derive: `cd /root/agent/actors && for d in */; do s=${d%/}; f=$s/src/main.js; grep -q webhookUrl \"$f\" "
     "|| continue; grep -q \"errorMessage:\" \"$f\" && echo \"DONE $s\" || echo \"TODO $s\"; done | sort`. "
     + C3953_SUBITEM + "**"),
]

orig = Q.read_text()
lines = orig.split('\n')
HEAD_RE = re.compile(r'^- \[[ x]\] ')
heads = [i for i, l in enumerate(lines) if HEAD_RE.match(l)]

spans = {}
for ident, prefix, _repl in TARGETS:
    hits = [i for i in heads if lines[i].startswith(prefix)]
    if len(hits) != 1:
        sys.exit(f'ABORT CHECK 0: {ident} head matched {len(hits)} time(s), expected 1')
    i = hits[0]
    nxt = [h for h in heads if h > i]
    j = nxt[0] if nxt else len(lines)
    spans[ident] = (i, j)
    print(f'CHECK 0 ok: {ident} span = lines {i+1}..{j} '
          f'({len(chr(10).join(lines[i:j]))}B)')

# CHECK 4 (cheap, before writing anything)
for ident, prefix, repl in TARGETS:
    head_token = f'- [x] **CLOSED {ident}'
    if not repl.startswith(head_token):
        sys.exit(f'ABORT CHECK 4: replacement for {ident} does not start with {head_token!r}')
    if '\n' in repl:
        sys.exit(f'ABORT CHECK 4: replacement for {ident} must be a single line')
print('CHECK 4 ok: all 3 replacements are single lines keeping their `- [x] **CLOSED <id>` heads')

# Build the archive addition (verbatim spans, newest-first within the header).
parts = [f'\n## Compressed by cycle {CYCLE}\n\n'
         f'Full verbatim text of the three largest settled CLOSED item-blocks in '
         f'`tasks/queue.md` as they stood at cycle {CYCLE}, compressed in place to '
         f'one-line pointers (each pointer keeps its `CLOSED c<id>` head, so every '
         f'existing pointer into these ids still resolves in the live file). Reason: '
         f'`bin/check-doc-size` read the live file at 253.2KB against a 225KB trim '
         f'line and a 256KB Read cap, with rotation proved unable to clear the line '
         f'(c4075: a full rotation lands 240.9KB).\n']
for ident, _prefix, _repl in TARGETS:
    i, j = spans[ident]
    body = '\n'.join(lines[i:j]).rstrip('\n')
    parts.append(f'\n### {ident} (verbatim, {len(body)}B)\n\n{body}\n')
addition = ''.join(parts)

prior_archive = A.read_text()
new_archive = prior_archive if prior_archive.endswith('\n') else prior_archive + '\n'
new_archive += addition

# CHECK 1
for ident, _prefix, _repl in TARGETS:
    i, j = spans[ident]
    body = '\n'.join(lines[i:j]).rstrip('\n')
    if body not in new_archive:
        sys.exit(f'ABORT CHECK 1: {ident} span not found verbatim in new archive text')
    print(f'CHECK 1 ok: {ident} span present verbatim in queue_archive.md')

# Apply replacements back-to-front so earlier indices stay valid.
new_lines = list(lines)
for ident, _prefix, repl in sorted(TARGETS, key=lambda t: spans[t[0]][0], reverse=True):
    i, j = spans[ident]
    new_lines[i:j] = [repl, '']
new_queue = '\n'.join(new_lines)
if not new_queue.endswith('\n'):
    new_queue += '\n'

# CHECK 2
replaced = set()
for ident, _prefix, _repl in TARGETS:
    i, j = spans[ident]
    replaced.update(l for l in lines[i:j] if l.strip())
haystack = new_queue + '\n' + addition
unfindable = [l for l in lines if l.strip() and l not in replaced and l not in haystack]
if unfindable:
    sys.exit(f'ABORT CHECK 2: {len(unfindable)} original line(s) unfindable, first: {unfindable[0][:120]!r}')
print(f'CHECK 2 ok: every non-blank original line findable in live+archive '
      f'({len(replaced)} replaced line(s) accounted for in the archive)')

# CHECK 3
for label, pat in (('OPEN', r'^- \[ \] '), ('CLOSED', r'^- \[x\] ')):
    a = len(re.findall(pat, orig, re.M))
    b = len(re.findall(pat, new_queue, re.M))
    if a != b:
        sys.exit(f'ABORT CHECK 3: {label} count changed {a} -> {b} (compression must not change counts)')
    print(f'CHECK 3 ok: {label} count unchanged at {a}')

# CHECK 5
if C3953_SUBITEM not in new_queue:
    sys.exit('ABORT CHECK 5: c3953 nested "Remaining sub-item" sentence lost from live file')
print('CHECK 5 ok: c3953 nested "Remaining sub-item" sentence survives verbatim in live')

print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
