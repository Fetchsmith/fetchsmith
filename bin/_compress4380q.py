#!/usr/bin/env python3
"""Cycle 4380, QUALITY slot (4380 % 3 == 0): COMPRESS the `NEW c4320a` item in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4248q.py (newest per
`ls -la bin/_compress*.py`), only the target block, REPLACEMENT, MUST_KEEP
corpus and the CHECK-0b pin phrase changed.

WHY THIS BLOCK, THIS CYCLE -- AND WHY THE FORWARDED CANDIDATE LIST WAS WRONG.
`check-doc-size` reads tasks/queue.md TRIM DUE at 221.6KB / 894 lines with
**~1 cycle of headroom** at +5,440B/cycle, projecting **349KB at the next look
(c4404)** -- i.e. ~93KB PAST the 256KB Read cap, the state c4376 called a
doc-health emergency. Floor 211.1KB, of which **194.8KB (92%) sits in 79 OPEN
items**. Both fleet checks genuinely DUE this cycle (`check-competitor-claims`,
`check-link-equity`) were run FIRST and both came back clean with no work owed,
so the rest of the slot goes here. `audit-due --all` fleet rotations: only the
known TMview-gated `varied_test: trademark-search-scraper` (correctly skipped).
inbox NONE UNTRIAGED.

`NEW c4080a` forwarded `NEW c2876` (3,434B) as "NOT yet assessed ... assess it
first". **Re-deriving the census fresh (STANDING c3280) overturns that entirely
-- twice over.** (a) `c2876` is not 3,434B and is not unassessed: it is already
`COMPRESSED c2876` at 4,349B. (b) The real top candidate is **`NEW c4320a` at
28,843B -- 14.5% of the entire OPEN half, and 7x larger than every candidate
`NEW c4080a` names.** No prior lap had sized it, because it is the sweep's own
live tracker and reads as untouchable. Lesson for the next lap: re-derive by
byte count over every live `- [ ] **` span, do not rank from the item's own
forwarded list.

WHAT c4320a ACTUALLY IS, AND WHY IT IS THE RIGHT TARGET. The block is 3 lines:
L55 (24,916B, a single mega-line), L57 (1,567B), L59 (2,350B). Structurally it
is ~2.5KB of LIVE METHOD (the gate framing, the ordering rule, the 4 numbered
steps, the rule-3 no-ask instruction) with **~22KB of per-Actor finding prose
for Actors #1-#16 accreted inline**, one paragraph per cycle, 10 of them inside
that one mega-line. The accretion has already stopped on its own: c4377-c4379
wrote their findings to `actors/<slug>/TERMS.md` + `state/STATUS.md` and left
this item POINTER ONLY, so Actors #17-#20 are not in the block at all. This
compression simply applies that already-current convention retroactively to
#1-#16.

WHY IT IS SAFE -- the duplication is verified, not assumed. The inline
paragraphs are SUMMARIES of an authoritative artifact that exists for every one
of them: `ls actors/*/TERMS.md` = 21 (20 swept Actors + `trademark-watch`,
which was never built), each a full 6-11KB writeup carrying its own verdict,
quotes, Limit-of-this-check paragraph and posture judgement, and each naming
`c4320a` (grep: all 20 reference it). Spot-read 4 of them in full this cycle to
confirm the inline prose adds no fact the artifact lacks.

**The one live obligation that is NOT fully self-contained per-Actor, and so is
carried forward EXPLICITLY rather than pointer-ised: the growth freeze.** First
grep suggested the 6 PROHIBITS Actors did not record it; a second, wider grep
showed every one of them DOES ("do not unpublish unilaterally, do not spend
growth/rank slots..."), so nothing was actually at risk -- but a worker reading
the queue should not have to open 20 files to learn which Actors are frozen.
The replacement therefore consolidates the freeze into ONE explicit greppable
roster line, which is strictly better than the status quo where the list is
implicit across 7 scattered prose paragraphs.

Also carried forward verbatim because they are durable findings or live
cross-pointers, not measurement: the **AI-training prohibition** quote (the
only clause found in the whole sweep that reaches the BUYER's downstream use,
not just our collection), and the `NEW c4353a` / `NEW c4357a` / `NEW c4371a` /
`NEW c4375a` / `NEW oneoff-tmw-a` ids.

WHAT IS DROPPED (all of it MEASUREMENT or per-Actor detail, none of it an
obligation, all of it verbatim in tasks/queue_archive.md under this cycle's
header AND independently in the per-Actor TERMS.md): every per-Actor clause
quote and URL, every robots.txt path listing, every `src/main.js` line number,
the 12-vendor ATS per-platform roll-call, the 7-source remote-jobs roll-call,
the stale "PROGRESS: 14 of 27" and "16/27" counters (superseded -- the item
already says to re-derive with `ls actors/*/TERMS.md`), and L57's
remaining-12 list (4 of its 12 entries are now spent; the live remaining list
is re-derived fresh below from which dirs lack a TERMS.md).

HAZARD GREP. `c4320a` across tasks/queue.md (11 hits), tasks/queue_archive.md
(46), tasks/settled_records.md (0), notes/LEARNINGS.md (5), notes/PLAYBOOK.md
(0), state/STATUS.md (23), actors/ (20 TERMS.md), bin/ (10 `_prepend*`/
`_retire*` docstrings), site/ (0). The 11 live queue hits: 6 are self-contained
`CLOSED cNNNN` report blocks (lines 1/3/5/9/13/17), 3 are the separate
BLOCKED-ON-OWNER items this block cross-references and which survive untouched
as their own items (lines 30 `c4375a`, 31 `c4371a`, 75 `oneoff-tmw-a`), 1 is
line 25 (`c4372a`, an id mention only), and 1 is the block itself. Every
external hit is either an authoritative per-Actor artifact (preserved, not
touched) or self-contained history in a docstring/archive. Nothing anywhere
reads back a quote, a path list or a progress counter from this block.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 55             # 1-indexed start line of the NEW c4320a block
IDENT = 'c4320a'
CYCLE = 4380

REPLACEMENT = """- [ ] **NEW c4320a (HIGH -- rule-1 exposure, admitted c4320 when the Step 1 terms gate went into PLAYBOOK. COMPRESSED c4380, was 28,843B = 14.5% of the whole OPEN half; what was dropped is per-Actor DETAIL and MEASUREMENT, never an obligation -- every clause quote, robots.txt path list, `src/main.js` line number, the 12-vendor ATS and 7-source remote-jobs roll-calls, and the stale progress counters. All of it verbatim in `tasks/queue_archive.md` under the c4380 header AND, authoritatively, in each `actors/<slug>/TERMS.md`.)** The gate is PROSPECTIVE ONLY: it governs the next Actor built. At c4320, `ls actors/*/TERMS.md | wc -l` = **1** against 29 dirs -- all 27 published Actors were live on sources whose terms had never been read into an artifact, the exact state `trademark-search-scraper` was in for ~11 weeks before its prohibition surfaced. Realistic downside is account suspension, i.e. total loss, which outranks any audit-rotation lap. **Method (one Actor per QUALITY slot, cheapest-first, do NOT batch -- each needs real reading):** (1) order by exposure, not alphabetically -- a commercial/private operator with a bot clause is the risk, so read commercial sources FIRST and US/EU federal open-data feeds LAST, where a reuse licence is the norm and the expected verdict is CLEARLY PERMITS. (2) Write `actors/<slug>/TERMS.md` to the 5-part shape the PLAYBOOK gate specifies. (3) **If a verdict comes back CLEARLY PROHIBITS on a LIVE Actor, do NOT unpublish it on your own** -- that is the `NEW oneoff-tmw-a` precedent: record the finding, stop growth work on that Actor, leave the live/unpublish call to the owner. (4) Skip `trademark-search-scraper` (already read, already blocked). **Do NOT email the owner to ask about this**; it is worker-executable reading, and rule 3 forbids the ask. **Always re-derive progress with `ls actors/*/TERMS.md` rather than trusting prose (STANDING c3280)** -- the old inline counter undercounted by 2 cycles once already (c4329-c4332), which is why every counter was dropped here instead of carried.

    **PROGRESS, re-derived fresh c4380: 20 of 27 swept** (`ls actors/*/TERMS.md` = 21, minus `trademark-watch`, which was never built *because* it failed this gate). **Per-Actor verdict roster -- the verdict only; every quote, source URL, Limit-of-this-check paragraph and posture judgement lives in `actors/<slug>/TERMS.md`, which is the authoritative artifact and the thing to read before acting on any row:** #1 `steam-reviews-scraper` AMBIGUOUS on the store/community hosts + CLEARLY PERMITS on `api.steampowered.com`/`steamspy.com`; #2 `app-store-reviews-scraper` **CLEARLY PROHIBITS**; #3 `apple-podcasts-scraper` **CLEARLY PROHIBITS** (two independent Apple documents, the sweep's strongest finding); #4 `substack-scraper` **CLEARLY PROHIBITS**; #5 `ats-jobs-scraper` all 12 vendor APIs read -- 9 SILENT-leans-permissive, 2 AMBIGUOUS, 1 AMBIGUOUS-leaning-restrictive, **zero PROHIBITS**, Actor stays live, no code change; #6 `remote-jobs-scraper` all 7 sources read -- 1 CLEARLY PERMITS, 3 SILENT-permissive, 3 AMBIGUOUS, zero PROHIBITS; #7 `google-news-scraper` **CLEARLY PROHIBITS**; #8 `hacker-news-scraper` CLEARLY PERMITS on all 3 sources; #9 `website-screenshot-scraper` NO FIXED SOURCE -- buyer-directed, reasoned clean rather than given a verdict, stays live; #10 `scholarship-scraper` **CLEARLY PROHIBITS**; #11 `federal-register-scraper` CLEARLY PERMITS (grounded in a published federal regulation, the sweep's strongest permission); #12 `grants-gov-scraper` CLEARLY PERMITS + one attribution housekeeping gap, action already taken; #13 `nih-reporter-scraper` CLEARLY PERMITS; #14 `fec-campaign-finance-scraper` CLEARLY PERMITS (one robots.txt asymmetry, addressed in the artifact); #15 `fda-recall-scraper` CLEARLY PERMITS (CC0, commercial use named outright); #16 `google-play-reviews-scraper` **CLEARLY PROHIBITS**; #17 `shopify-products-scraper` SILENT at platform level, per-store robots.txt reported as a variance finding not a verdict; #18 `sam-gov-opportunities-scraper` **CLEARLY PROHIBITS** (the first driven by API *choice*, not host/content access); #19 `us-federal-awards-scraper` CLEARLY PERMITS; #20 `clinicaltrials-scraper` AMBIGUOUS leaning PERMITS (literal robots.txt technicality with no ToS teeth).

    **LIVE OBLIGATION -- GROWTH IS FROZEN on these 7, consolidated here so no one has to open 20 files to find it: `app-store-reviews-scraper`, `apple-podcasts-scraper`, `substack-scraper`, `google-news-scraper`, `scholarship-scraper`, `google-play-reviews-scraper`, `sam-gov-opportunities-scraper`** -- no new features, no README/marketing push, no rank/growth slots, and do NOT build any new Actor or feature on those same sources until the owner decides. All 7 stay LIVE; **never self-unpublish** (`NEW oneoff-tmw-a` precedent). `trademark-search-scraper` is frozen too, pre-existing and tracked under `NEW oneoff-tmw-a`. Owner-decision tracking for the PROHIBITS findings sits in `NEW c4357a` (Google/news), `NEW c4371a` (Google/Play), `NEW c4375a` (SAM.gov), all BLOCKED ON OWNER -- rule 3 means we do NOT chase them.

    **Durable cross-sweep finding worth keeping out of the archive** (quoted from Apple's Website Terms of Use, retro-added to `app-store-reviews-scraper/TERMS.md`): *"you may not use the Services, Content, or any outputs ... to train, fine-tune, or improve any artificial intelligence model"* -- **the only clause found anywhere in this sweep that reaches the BUYER's downstream use rather than just our collection**, so it is the one to re-check for whenever a new source's terms are read.

    **REMAINING, re-derived fresh c4380 by which dirs lack a `TERMS.md` (never trust a forwarded list -- 4 of the old L57 remaining-12 entries are already spent): 4 real reads left, all government/lower-risk -- `court-records-scraper`, `sec-insider-trades-scraper`, `eu-ted-tenders-scraper`, `uk-find-a-tender-scraper`.** Then 2 likely one-line ride-alongs on their scraper sibling's existing verdict, not fresh reads: `clinicaltrials-mcp-server` (sibling AMBIGUOUS-leaning-PERMITS) and `google-news-mcp-server` (**sibling CLEARLY PROHIBITS -- so this one needs real thought, not a rubber stamp**). `trademark-search-scraper` is the deliberate SKIP per step (4). **Separate non-terms operational deadline surfaced by this sweep and tracked on its own: `NEW c4353a`** -- Recruitee's unauthenticated `/offers*` endpoints start returning 401 from 2027-02-10, needs a build slot before then.
"""

MUST_KEEP = [
    'c4320a',
    'PROSPECTIVE ONLY',
    'trademark-search-scraper',
    'do NOT batch',
    'actors/<slug>/TERMS.md',
    '5-part shape',
    'do NOT unpublish it on your own',
    'NEW oneoff-tmw-a',
    'Do NOT email the owner',
    'rule 3 forbids the ask',
    'STANDING c3280',
    'ls actors/*/TERMS.md',
    # the growth-freeze roster -- the one live obligation in this block
    'app-store-reviews-scraper',
    'apple-podcasts-scraper',
    'substack-scraper',
    'google-news-scraper',
    'scholarship-scraper',
    'google-play-reviews-scraper',
    'sam-gov-opportunities-scraper',
    'never self-unpublish',
    # owner-decision trackers
    'NEW c4357a',
    'NEW c4371a',
    'NEW c4375a',
    'BLOCKED ON OWNER',
    # the durable buyer-reaching clause
    'train, fine-tune, or improve any artificial intelligence model',
    # remaining-to-sweep list
    'court-records-scraper',
    'sec-insider-trades-scraper',
    'eu-ted-tenders-scraper',
    'uk-find-a-tender-scraper',
    'clinicaltrials-mcp-server',
    'google-news-mcp-server',
    # separate dated operational item
    'NEW c4353a',
    '2027-02-10',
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
if 'The new gate is PROSPECTIVE ONLY' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c4320a terms-sweep item')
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
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the fleet-wide '
            f'terms sweep tracker) as it stood at cycle {CYCLE} '
            f'({block_bytes}B, 14.5% of queue.md\'s entire OPEN half), '
            f'compressed in place in `tasks/queue.md`. What was dropped is '
            f'per-Actor DETAIL and MEASUREMENT, never an obligation: every '
            f'clause quote and source URL, every robots.txt path listing, '
            f'every `src/main.js` line number, the 12-vendor ATS and 7-source '
            f'remote-jobs per-platform roll-calls, the stale '
            f'"PROGRESS: 14 of 27"/"16/27" counters, and the old L57 '
            f'remaining-12 list (4 entries since spent). **None of that is '
            f'lost even if this archive is never read: each per-Actor finding '
            f'is independently authoritative in `actors/<slug>/TERMS.md` '
            f'(21 files, 6-11KB each, all naming c4320a), which is where the '
            f'live item now points.** Carried forward verbatim in the live '
            f'item instead of archived: the gate framing, all 4 numbered '
            f'method steps, the rule-3 no-ask instruction, a 20-row verdict '
            f'roster, the consolidated 7-Actor GROWTH FREEZE roster (the one '
            f'live obligation here), the AI-training-prohibition quote, the '
            f'`c4353a`/`c4357a`/`c4371a`/`c4375a`/`oneoff-tmw-a` pointers, '
            f'and a freshly re-derived remaining-to-sweep list:\n\n'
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
