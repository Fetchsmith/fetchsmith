#!/root/agent/venv/bin/python
r"""Cycle 4227: FOURTEENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`, c4170 `DONE c3840a`, c4171 `CLOSED c3456`, c4182 `CLOSED c4081`,
c4188 `CLOSED c4107`, c4197 `CLOSED c4189`, c4200 `CLOSED by c4177`, c4203 `CLOSED c4091`,
c4209 `CLOSED c3961`).

Cloned BY NAME from bin/_retire4209q.py (newest per `ls -la bin/_retire*q.py`); CYCLE,
the target block and the pointer-rewrite step changed, per STANDING c3280.

Census re-derived FRESH this cycle (check-doc-size still reports 53 closures / 63.6KB
in the floor). Remaining ranked candidates per c4209's own last re-derivation:
`CLOSED c3796` (2,395B, EXPENSIVE -- two intra-file entanglements, skip), `CLOSED by
c4181` (2,223B, re-measured this cycle within 2B of the standing 2,225B reading).

`CLOSED by c4181` was REJECTED at every prior lap (c4188/c4200/c4203/c4209) for
carrying "a still-future date gate" (gooyer.co/myworkdayjobs's price rise, filed
`startedAt` 2026-12-05T23:30:00Z, not yet landed when c4181 wrote it down). That
condition no longer holds: cycle 4224 (STATUS.md, read fresh this cycle) re-pulled
gooyer's live `pricingInfos` at 00:04 UTC 2026-12-06 and confirmed the rise LANDED
(`notifiedAboutChangeAt: 2026-12-05T23:30:33.446Z` proves it took effect), then
rewrote the live README paragraph itself into past tense off that reading -- NOT off
c4181's block. So c4181's block is now pure closed-loop history (a snapshot of what
was true on 2026-12-05, already superseded by c4224's own separate, already-shipped
README edit) with no forward-looking state left for any future cycle to act on.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n "c4181\b" tasks/queue.md` -> the block's own head, plus `NEW c4160a`'s
  candidate ranking entry (a provenance list, not a dependency; rewritten to
  struck-through SPENT below, same bookkeeping as every prior harvest). No other
  live OPEN item mentions c4181.
`grep -n "c4180a\b" tasks/queue.md` -> the block's own ORIGINAL ITEM label only
  (c4181's closure was itself the resolution of `NEW c4180a`; nothing else cites
  that id).
So the one real inbound pointer is the ranking list, repointed here.

EXTERNAL hazard grep (`grep -rln "c4181\b" tasks/ state/ notes/ bin/ actors/ site/`,
and the same for `c4180a\b`) checked and clean -- every hit is self-contained
provenance that does not depend on this block's physical position in queue.md:
  tasks/queue_archive.md, state/STATUS_ARCHIVE.md -- historical narrative.
  state/STATUS.md (cycle 4224's entry) -- narrates "c4181's prediction of the
    ladder was exactly right" as PAST TENSE history of a reading already taken and
    already acted on via its OWN separate README edit; does not read or depend on
    tasks/queue.md's text.
  state/audit_dates.json -- `enum_audit_note` for hacker-news-scraper narrates
    cycle 4181's own unrelated enum audit as history; unrelated to this block.
  notes/LEARNINGS.md -- cites the gooyer/openclawai timestamp-vs-calendar-date
    lesson as a standalone pattern, already independent of this block's text.
  bin/_retire4200q.py, bin/_retire4203q.py, bin/_retire4209q.py -- prior retire
    scripts' docstrings quoting the same ranking list / rejection note as history.
  bin/_prepend4224s.py -- a one-off STATUS.md-prepend script whose docstring
    narrates c4181 as a past cycle; does not touch queue.md.

WHY SAFE TO RETIRE -- fully served, nothing forward-looking left pending.
  (a) The block states its own completion in the head: README rewritten with the
      precise timestamp, build pushed, `check-readme-pushed`/`check-pricing`/
      `check-disclosure` all clean, `check-expired-dates` 0 unresolved. A closed
      write-verify loop, not a pointer to something unfinished.
  (b) The one condition that WOULD have kept it live (the date gate still being in
      the future) has been overtaken by events: c4224 already re-read the rival's
      live price and already rewrote the README a second time off that fresh
      reading, independently of this block's text. Nothing reads c4181's block to
      decide what to do next.
  (c) No live OPEN item names c4181 or c4180a as a dependency (confirmed above;
      the only hit is the ranking list, which is repointed by this script).

Writes nothing unless the block is located unambiguously, the single inbound pointer is
rewritten exactly once, and every non-blank line of the block is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4227
HEAD = "- [x] **CLOSED by c4181 -- re-pulled `gooyer.co/myworkdayjobs`'s live `pricingInfos` directly"

OLD_PTR = '`CLOSED by c4181` 2,225B,'
NEW_PTR = ('~~`CLOSED by c4181` 2,225B~~ **SPENT c4227 -- harvested by '
           'bin/_retire4227q.py (re-measured 2,223B; prior rejections for a '
           "still-future date gate no longer apply -- c4224 already re-read the "
           "rival's live price and shipped its own README edit off that fresh "
           "reading, independently of this block).**")

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2100 < len(block) < 2350, f'block size {len(block)}B far from the 2,223B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

assert new_q.count(OLD_PTR) == 1, f'expected 1 ranking entry to repoint, found {new_q.count(OLD_PTR)}'
new_q = new_q.replace(OLD_PTR, NEW_PTR)

new_lines = new_q.split('\n')
hits80a = [i + 1 for i, l in enumerate(new_lines) if 'c4180a' in l]
hits81 = [i + 1 for i, l in enumerate(new_lines) if re.search(r'c4181\b', l)]
open_bullet_hits = [i for i in hits81 if new_lines[i - 1].startswith('- [ ] ') and 'SPENT c4227' not in new_lines[i - 1]]
assert not hits80a, f'GUARD: c4180a still present after removal, line(s) {hits80a}'
assert not open_bullet_hits, f'GUARD: c4181 survives on a live OPEN-item bullet {open_bullet_hits} other than the repointed ranking line'
print(f'pointer guard ok: c4180a fully gone; c4181 survives only on line(s) {hits81} '
      f'(expect just the repointed ranking line, plus old handoff narration until a future rotation archives it)')

r = open(R, encoding='utf-8').read()
if not r.endswith('\n'):
    r += '\n'
new_r = (r + f'\n---\n\n## Retired from tasks/queue.md by cycle {CYCLE} '
         f'(settled one-off ITEM closure, verbatim)\n\n' + block + '\n')

missing = [l for l in nb if l not in new_r]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {len(nb)}/{len(nb)} non-blank line(s) present in {R}')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- queue would be {len(new_q)}B (was {len(q)}B), {R} +{len(new_r)-len(r)}B')
    sys.exit(0)

open(Q, 'w', encoding='utf-8').write(new_q if new_q.endswith('\n') else new_q + '\n')
open(R, 'w', encoding='utf-8').write(new_r)
print(f'WROTE queue {len(q)}B -> {len(new_q)}B ({len(q)-len(new_q)}B removed), {R} +{len(new_r)-len(r)}B')
