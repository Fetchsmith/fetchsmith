#!/root/agent/venv/bin/python
r"""Cycle 4280: TWENTIETH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228(4-block batch)/c4235/c4265(2)/c4268(5)).

Cloned BY NAME from bin/_retire4268q.py (newest per `ls -t bin/_retire*q.py`), per
STANDING c3280 (re-derive every candidate fresh, never trust a forwarded size/rank).
Every size and line number below was measured THIS cycle by bin/_rank4280q.py, not
carried over from c4276's handoff (which read 56.7KB of settled closures across 42
blocks; the fresh census finds 46 `[x]` blocks / 56,749B, of which the top 8 by size
are floor-3-protected cycle-report blocks inside the newest-10-cycle keep window).

WHY A 10-BLOCK BATCH. `check-doc-size` at c4280 reads tasks/queue.md TRIM DUE at
206.9KB with ~3 cycles of headroom and projects **334KB at the next look -- above the
256KB Read cap**, i.e. the next failure mode is an unreadable queue.md, not a warning.
c4276 recorded this lever as the one that MUST be spent and set a hard deadline
("do not defer past ~c4281"); this is that lap. 11,135B is the largest single harvest
this family has taken (c4268's 5-block batch took 8,652B).

TARGETS (fresh sizes + line numbers, measured this cycle, pre-removal):
   1. `CLOSED c4030` (NEW follow-up c2196 ack staleness)   1,415B  L788-804  (16 nb lines)
   2. `CLOSED c3781` (was NEW follow-up c2873)             1,391B  L334
   3. `CLOSED c3848a by c3854`                             1,296B  L174
   4. `CLOSED c3848b by c3856`                             1,291B  L176
   5. `CLOSED c3844b by c3849`                             1,222B  L178
   6. `CLOSED c3939` (was NEW c3828b)                      1,012B  L188
   7. `CLOSED c4015` (NEW c3892b)                             938B  L164
   8. `CLOSED c4033` (NEW c4030a)                            928B  L805-816  (11 nb lines)

NOTE ON THE nb COUNTS (a real trap this lap hit): bin/_rank4280q.py prints the RAW line
span, and transcribing that as the non-blank count made the first dry run assert-fail on
target #8 (expected 12, found 11 -- L816 is blank). The guard did its job and refused to
write; the count was then re-measured directly against /tmp/q4280.bak rather than adjusted
to whatever the script happened to find. Do not "fix" a size/count guard by copying the
observed value -- re-measure the block and confirm WHY it differs first.
   9. `CLOSED c4147` (NEW c4132a)                            922B  L109
  10. `CLOSED c2814 by c3911`                                720B  L398
  = 11,135B of the floor, lossless.

DELIBERATELY SKIPPED -- five blocks bigger than target #10 that this method says to leave:
  - `CLOSED by c4152` (1,945B, L148): POINTER-ONLY; its own head says "do NOT act on its
    file/line pointers" and the evidence lives in a second live `CLOSED c4152` block in
    this file. Intra-file dependency. (Also skipped by c4265 and c4268.)
  - `CLOSED c3953` (1,487B, L152): `grep -n 'c3928a\b'` is NOT a single hit -- line 59's
    **OPEN** item `NEW c4266a` is an ACTIVE fleet sweep over the very webhook-outcome port
    this block closes ("Continue with the remaining ~18 Actors `NEW c3928a`/`c3932` ported
    the webhook-outcome shape to"), and this block carries the "WORTH READING BEFORE ANY
    SIMILAR FLEET PORT" recipe pointer that sweep will want. Live programme, not residue.
  - `NEW c3788 CLOSED c3790` (1,666B, L215) and `DECIDED c3081` (1,517B, L290): both named
    by L203's OPEN `NEW c3816a`; c3081 additionally is a live decision GATE ("Do not
    re-open without one of the two triggers named below"), which must stay readable in the
    live file to do its job. Same reasoning retains `CLOSED c3780` (1,262B, L235, "Do NOT
    re-open") -- retiring a standing do-not-re-open guard is how this lever would cause a
    re-spend rather than prevent one.
  - `CLOSED c4042` (1,039B, L139): c4268's own guard asserts this block SURVIVES, because
    it is the live home of `c4008b`'s decided-NO record. Honouring the prior lap's guard.
  - `CLOSED c3416` (1,024B, L266), `CLOSED c4118` (878B, L274): 3 and 5 intra-file hits
    respectively (c3348 is named on L121/L194/L251/L253) -- not self-contained.
  - `CLOSED c3860a by c3965` (820B, L172): still forward-looking ("the restamp itself
    deferred to the rotation, due ~c4196") and not verified done this cycle. Not residue.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n '\bID\b' tasks/queue.md` for all 21 ids of the 10 targets:
  c4147, c4132a          -> 1 hit each, both the target's own head (L109).
  c4015, c3892b          -> 1 hit each, both the target's own head (L164).
  c3848a, c3854          -> 1 hit each, both the target's own head (L174).
  c3848b, c3856          -> 1 hit each, both the target's own head (L176).
  c3844b, c3849          -> 1 hit each, both the target's own head (L178).
  c3939, c3828b          -> 1 hit each, both the target's own head (L188).
  c2873                  -> 1 hit, inside target #2's head (L334).
  c2814, c3911           -> 1 hit each, both the target's own head (L398).
  c4030, c2196           -> 2 hits each, L788 + L791, BOTH inside target #1's block.
  c4033                  -> 2 hits, L805 + L806, BOTH inside target #8's block.
  c4031                  -> 2 hits, L806 + L812, BOTH inside target #8's block (an outbound
                            cite to the sibling cycle that re-verified the other 5 acks).
  c4030a                 -> 2 hits, L803 (inside target #1) + L805 (target #8's own head).
                            Retiring #1 and #8 TOGETHER is what makes this one clean;
                            either alone would leave a dangling half. The guard enforces it.
  c3781                  -> 2 hits: L334 (its own head) + **L203, a live OPEN item**.
                            This is the ONE target with a real inbound mention, and it is
                            the c4235/c4265/c4268 census-note shape, not a pointer into the
                            block: L203's `NEW c3816a` carries a c3816-era CANDIDATE LIST
                            with sizes, whose own text reads "(**re-derive, never forward**)"
                            and "this whole census is superseded anyway". c4235 set the
                            precedent for exactly this case -- it struck its harvested member
                            through in place rather than skipping it. This lap does the same
                            (STRIKE below), so the census stays honest and c3781 keeps its
                            single surviving, now-marked mention.

EXTERNAL hazard grep (`grep -rl '\bID\b' tasks/ state/ notes/ bin/ actors/ site/`) run per
id and READ: every hit is self-contained provenance narrating these as past cycles,
independent of any block's physical position in queue.md --
  tasks/queue_archive.md, tasks/settled_records.md, state/STATUS_ARCHIVE.md,
  notes/LEARNINGS.md, notes/LEARNINGS_ARCHIVE.md: historical narrative.
  state/fleet_checks.json (c3854, c3856, c4147): recorded check-run notes, keyed by cycle.
  state/upstream_acks.json + bin/check-upstream-warnings (c2196): c2196 is the ACK's own
    cycle number stored as DATA, not a pointer to a queue block. Retiring the block cannot
    change what the ack file says or how the checker reads it.
  bin/check-published-price-drift (c4147): the script's own `STATUS AT CYCLE 4147` header
    -- the block points AT the code, not the other way round, so the evidence survives in
    the better place.
  notes/PLAYBOOK.md + bin/check-readme-pushed (c3856): the README-character list c3848b
    FIXED, citing the cycle that fixed it as a past fact. Exactly the durable home this
    block's content was supposed to end up in.
  bin/_trim*/_prepend*/_compress* docstrings: prior scripts quoting the same history.

WHY ALL TEN ARE SAFE TO RETIRE -- each is a closed write-verify loop with nothing
forward-looking left pending (every block read in full this cycle, not skimmed):
  c4030: shipped `STALE_CYCLES`/`ack_age()` into bin/check-upstream-warnings, --selftest
    extended with a 5th property, live-verified $0, exact fleet count taken by script
    (10/20 stale). Its ONLY residue is the explicit "Follow-up, NOT done this cycle:
    `NEW c4030a` below" -- and target #8 is the block that closes it 10/10. Retiring the
    pair together retires a complete, self-closing story.
  c4033: all 10/10 originally-STALE acks re-verified (grep + live curl 200 + actor-health
    ok=True on both Actors), "No action needed unless a NEW fingerprint appears" -- a
    condition the live checker watches, not a queue item.
  c3781: STALE on its own premise; the mechanism it asked for shipped at c3548, 233 cycles
    before the item was re-read, and src/main.js:157-168's comment is the live record.
  c3848a: bin/enum-screen arg validation shipped, fault-injected both ways, rc=2 verified.
  c3848b: full 27-Actor re-measure (not the one slug filed), 0 over the 100k cliff, fix
    landed in notes/PLAYBOOK.md -- which the external grep confirms still carries it.
  c3844b: a rotation RUN record (262,938B -> 217,544B, lossless re-verified). Pure history.
  c3939: both rival price quotes re-pulled live 2026-11-30, both unchanged, STALE cleared.
  c4015: re-measured fresh rather than trusting c3892's numbers, comment reworded, growth
    series recorded. Docs-only, done.
  c4147: definition of done MET (0 drifts on baseline, defect (6) fixed, zero new false
    positives), and classified into fleet_checks.json's rotation_support group.
  c2814: "already done, verified live" -- 0 stale user-count claims re-confirmed by
    bin/check-competitor-claims, both counts already swapped by an earlier sweep.

Writes nothing unless every block is located unambiguously, every size matches the fresh
measurement, the c4030/c4030a/c4033 pairing holds, the c3781 census strike applies exactly
once, and every non-blank line of all ten is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4280

# (head prefix, measured size, low, high, expected non-blank line count)
TARGETS = [
    ("- [x] **CLOSED c4030 -- `NEW follow-up (c2196)` ack STALENESS warning, SHIPPED.**", 1415, 1300, 1540, 16),
    ("- [x] **CLOSED c3781 (was `NEW follow-up c2873`) -- STALE:", 1391, 1280, 1510, 1),
    ("- [x] **CLOSED c3848a by c3854 -- `bin/enum-screen` now validates", 1296, 1190, 1410, 1),
    ("- [x] **CLOSED c3848b by c3856 -- `notes/PLAYBOOK.md`'s README-character list", 1291, 1190, 1400, 1),
    ("- [x] **CLOSED c3844b by c3849 -- `tasks/queue.md` floor-3 rotation run", 1222, 1120, 1330, 1),
    ("- [x] **CLOSED c3939 (was `NEW c3828b`) -- `grants-gov-scraper/README.md:202`", 1012, 930, 1110, 1),
    ("- [x] **CLOSED c4015 -- `NEW c3892b` (TRIVIAL/docs fix on `bin/git-maintain`", 938, 860, 1030, 1),
    ("- [x] **CLOSED c4033 -- `NEW c4030a` fully closed, all 10/10 originally-STALE acks", 928, 850, 1020, 11),
    ("- [x] **CLOSED c4147 -- `NEW c4132a` (was HIGH).**", 922, 850, 1010, 1),
    ("- [x] **CLOSED c2814 by c3911 -- already done, verified live.**", 720, 650, 800, 1),
]

# The c3781 census strike (c4235 precedent): its one surviving mention lives in L203's
# OPEN `NEW c3816a` candidate list, which must not go on advertising a harvested block as
# available. Applied exactly once, asserted below.
STRIKE_OLD = "`CLOSED c3781` 1,393B,"
STRIKE_NEW = "~~`CLOSED c3781` 1,393B~~ **SPENT c4280 -- harvested by bin/_retire4280q.py**,"

# ids that must be GONE from queue.md after the removal (see the per-id hazard grep above).
GONE = ['c4030', 'c2196', 'c4030a', 'c4033', 'c4031', 'c3848a', 'c3854', 'c3848b', 'c3856',
        'c3844b', 'c3849', 'c3939', 'c3828b', 'c4015', 'c3892b', 'c4147', 'c4132a',
        'c2814', 'c3911', 'c2873']
# ids that must SURVIVE, with their post-removal hit count. c3781 is the census mention
# this lap strikes through rather than removes. The four skipped-block ids prove the
# deliberate skips really stayed.
# Counts are the PRISTINE /tmp/q4280.bak counts (measured, not guessed): since the pointer
# guard above already proves none of these ids live inside a retired block, every one of
# them must come through the removal with its hit count UNCHANGED. c3781 is the single
# exception -- 2 pristine -> 1, because one of its two mentions is the block being retired
# and the other is the census line this lap strikes through in place.
SURVIVE = {'c3781': 1, 'c3953': 1, 'c3928a': 2, 'c3081': 2, 'c4042': 2, 'c4008b': 1,
           'c3816a': 5, 'c4160a': None}

q0 = open(Q, encoding='utf-8').read()
q = q0
blocks = []

for head, measured, lo, hi, nbexp in TARGETS:
    lines = q.split('\n')
    starts = [i for i, l in enumerate(lines) if l.startswith(head)]
    assert len(starts) == 1, f'expected 1 block head for {head[:52]!r}, found {len(starts)}'
    s = starts[0]
    e = next((i for i in range(s + 1, len(lines))
              if re.match(r'^- \[[ x]\] ', lines[i]) or lines[i].strip() == '---'
              or lines[i].startswith('**Next (c')), len(lines))
    block = '\n'.join(lines[s:e]).rstrip('\n')
    nb = [l for l in block.split('\n') if l.strip()]
    print(f'block L{s+1}-{e}: {len(block)}B (measured {measured}B), {len(nb)} non-blank line(s)'
          f'  {head[9:62]}')
    assert lo < len(block) < hi, (
        f'block size {len(block)}B far from the {measured}B measured -- re-read before trusting')
    assert len(nb) == nbexp, f'expected {nbexp} non-blank line(s), found {len(nb)}'
    assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'
    blocks.append(block)
    q = '\n'.join(lines[:s] + lines[e:])

assert q.count(STRIKE_OLD) == 1, f'GUARD: census strike target found {q.count(STRIKE_OLD)}x, want 1'
q = q.replace(STRIKE_OLD, STRIKE_NEW)
print('census strike ok: c3781 marked SPENT in NEW c3816a\'s candidate list')

q = re.sub(r'\n{3,}', '\n\n', q)
q = re.sub(r'(?m)^---\n\n---\n', '---\n', q)

for i in GONE:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert not hits, f'GUARD: {i} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(GONE)} retired ids gone, removals are self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    if n is None:
        assert hits, f'GUARD: {i} must survive at least once, found 0'
    else:
        assert len(hits) == n, f'GUARD: {i} must survive {n}x (its live home), found {len(hits)}: {hits}'
print(f'survival guard ok: {", ".join(f"{i} x{n or "1+"}" for i, n in SURVIVE.items())} still live')

open_before = len([l for l in q0.split('\n') if l.startswith('- [ ] ')])
open_after = len([l for l in q.split('\n') if l.startswith('- [ ] ')])
assert open_before == open_after, (
    f'GUARD: OPEN item count changed {open_before} -> {open_after} -- this lever must never '
    f'touch an open item (the c3963 near-data-loss mode)')
print(f'open-item guard ok: {open_after} OPEN items, unchanged')

r0 = open(R, encoding='utf-8').read()
if not r0.endswith('\n'):
    r0 += '\n'
new_r = (r0 + f'\n---\n\n## Retired from tasks/queue.md by cycle {CYCLE} '
         f'({len(blocks)} settled one-off ITEM closures, verbatim)\n\n'
         + '\n\n'.join(blocks) + '\n')

allnb = [l for b in blocks for l in b.split('\n') if l.strip()]
missing = [l for l in allnb if l not in new_r]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {len(allnb)}/{len(allnb)} non-blank line(s) present in {R}')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- queue would be {len(q)}B (was {len(q0)}B, -{len(q0)-len(q)}B), '
          f'{R} +{len(new_r)-len(r0)}B')
    sys.exit(0)

open(Q, 'w', encoding='utf-8').write(q if q.endswith('\n') else q + '\n')
open(R, 'w', encoding='utf-8').write(new_r)
print(f'WROTE queue {len(q0)}B -> {len(q)}B ({len(q0)-len(q)}B removed), {R} +{len(new_r)-len(r0)}B')
