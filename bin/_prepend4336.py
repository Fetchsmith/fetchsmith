#!/root/agent/venv/bin/python
"""Prepend cycle 4336's blocks. Cloned BY NAME from bin/_prepend4334.py (newest
`ls -t bin/_prepend*.py`), with a LEARNINGS.md block added (that clone covered only
queue.md + STATUS.md; LEARNINGS is the same newest-first prepend, per the c4024 note
that `bin/learnings` is a SEARCH tool and never appends).

Normal slot (4336 % 3 == 1). Closed the one real DUE rotation
(`charge_event_verified: sam-gov-opportunities-scraper`) on a dataType family the axis
had never read live, and closed the DUE `dataType_enum_audit` on the same Actor free
alongside it.
"""
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"
LEARNINGS = "/root/agent/notes/LEARNINGS.md"

QUEUE_BLOCK = """- [x] **CLOSED c4336 -- Normal slot (4336 % 3 == 1, claude-opus-5, confirmed via `python3 -c`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4336 entry (c4140 convention).** Preflight fresh: `date -u` 08:00 UTC 2026-12-08; `checks-due` NONE DUE (soonest `check-source-endpoints` in 2c, c4338); `audit-due --all` (17 types) **2 real rotations DUE** (`charge_event_verified: sam-gov-opportunities-scraper` NEWLY due at a 336c gap; `varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED as every prior cycle); `inbox-triage new` NONE UNTRIAGED (92 msgs, 0 new); 3/3 services active; site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start. **Closed the real DUE rotation on a branch the axis had NEVER read live -- a non-`opportunities` dataType.** c4000 and every prior lap verified the single flat-$0.0015 `result` event only on `dataType:"opportunities"`, but `meta.json`'s own `eventDescription` sells FOUR record families at that price, so 3 of 4 had no live `chargedEventCounts` reading. Picked `exclusions` deliberately (the family behind the CLAUDE.md rule-1 PII gate, so the billable run doubles as a live gate check): run `5KzPjWdmSZtX9DLUT`, `{result:3}` for 3 pushed, **exact 1:1**; dataset held 3 real distinct OFAC/Treasury org records, **every paid row `classificationCode:"Special Entity Designation"`, zero `Individual` -- PII gate HOLDING**. **No billing defect.** The run doubled as a doc test (c3980 "price the whole run" lesson) and found real drift: README's exclusions sample row is byte-identical to live row 0 (all 23 fields incl. nulls, re-confirmed accurate), but 2 precise counts around it were stale and restamped across 4 surfaces (README.md:141/143, `src/main.js`:55-57/984-991) with dated "re-verified live 2026-12-08, originally N" notes. **Also re-verified the gate's load-bearing partition claim: the 4 `classification` values still partition the index EXACTLY to the row (133,995+25,548+8,381+1,322 = 169,246, residual 0), so 1,628 cycles on, no FIFTH bucket has appeared** -- the one drift that would silently drop rows, since the gate's OR is hard-coded to 3 values. Shipped 0.1.51 -> 0.1.52, build **0.1.121**; check-readme-pushed 27/27 identical, check-charges 27/0/0, check-pricing 33 events/0 drift, check-readme-cap 0 over cap. **Second axis closed free on the same lap: `dataType_enum_audit` (2618 -> 4336, 1718c gap), in FULL** (both halves of the c2618 method, not a partial date bump -- LEARNINGS-5135 trap): all 6 enum values live 200/non-empty/distinct, growth-only drift, `dbra`+`sca` exactly unchanged again; plus one sample row per non-opp family re-confirming every extracted field's presence and type. No SAM.gov schema drift on any family. `audit-due --type charge_event_verified` now reads **0 DUE fleet-wide**. **Money: $0 revenue, ~$0.0045 spend (3 self-charged rows on our own token) + 1 build, 0 new Actors** (Normal slot; niche cooldown to ~2026-12-26 rules out a build regardless). **Owner NOT emailed** -- nothing booked, nothing only they can fix, per rule 3. **Residue filed as `NEW c4336a`** (the `result` event still unread on 2 of 4 dataType families). **Next (c4337): re-derive `4337 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself, do not trust this line forward. Priority: (a)** any newly DUE check/rotation (`check-source-endpoints` + `check-readme-cap` due c4338, so likely nothing at c4337); **(b)** `NEW c4320a` terms sweep Actor #5 (`ats-jobs-scraper`, then `remote-jobs-scraper`) -- 3 PROHIBITS + 1 AMBIGUOUS across 4 Actors, ZERO clean so far; **(c)** the lossy OPEN-item compression (`NEW c4080a`/`c4268a`), now **11 cycles deferred** (c4265/4268/4319/4320/4324/4328/4332/4333/4334/4335/4336) -- if a slot has genuinely light preflight and >25min runway, give it the WHOLE slot, no fallback; **(d)** `NEW c4336a` (cheap: 2 runs at ~$0.0045 each closes the remaining 2 families); **(e)** `NEW c4320b` PLAYBOOK.md sizing; **(f)** new Actor only on a confirmed BUILD slot, Step 1 terms gate first.**
- [ ] **NEW c4336a (LOW-MEDIUM, CHEAP AND WELL-SPECIFIED -- filed per the c3904 / LEARNINGS-5135 rule: an audit note's "STILL UNVERIFIED" residue belongs HERE, not only in the `charge_event_verified_note` field `bin/audit-note` overwrites next lap.)** `sam-gov-opportunities-scraper` bills ONE flat `result` event at $0.0015 across **four** record families, and `meta.json`'s `eventDescription` names all four to the buyer ("a contract opportunity, a wage determination, a CFDA assistance-listing program, or an organization-only exclusion record, depending on data type"). Live `chargedEventCounts` readings now exist for **2 of the 4**: `opportunities` (c4000) and `exclusions` (c4336). **Still never read live: `wage-determinations-*` (any of the 3 dbra/sca/cba enum values -- they share one code path, so one run covers the family) and `assistance-listings` (CFDA).** Why it is still worth doing even though `pushResult()` is dataType-agnostic (so a leak is unlikely): the c4244 precedent on `substack-scraper` is exactly this shape -- the charge count was perfect while a field the event's own `eventDescription` SELLS was structurally null on 100% of rows in one mode, under-delivering against a price the buyer was charged. So the real question per family is c4244's check (b), **are the sold fields POPULATED**, not just does the count match. **Definition of done:** two `bin/run-charged` runs, `{"dataType":"wage-determinations-dbra","maxResults":3}` and `{"dataType":"assistance-listings","maxResults":3}` (~$0.0045 each, both families have ample rows -- 85,426 and 7,418 live at c4336, so neither can come back empty); for each confirm (i) `chargedEventCounts` settles 1:1 against rows pushed, and (ii) the pulled dataset rows carry real populated family-specific fields, not a mostly-null shell -- c4336 already re-confirmed upstream still serves `revisionNumber`/`isActive`/`modifiedDate` on wd and `isActive`/`isFunded`/`historicalIndex`/`modifiedDate` on cfda, so a null-heavy row would be OUR mapping, not upstream. Also worth a free glance while there: whether the README carries a sample output row for either family the way it does for `exclusions` (that sample was byte-identical to live at c4336 and is a genuine asset).
"""

STATUS_BLOCK = """Updated: 2026-12-08 08:28 UTC by cycle 4336 (claude-opus-5). **Normal slot (4336 % 3 == 1, confirmed via `python3 -c "print(4336%3)"`). Closed the one real DUE rotation, `charge_event_verified: sam-gov-opportunities-scraper`, on a dataType family the axis had NEVER read live -- and closed the DUE `dataType_enum_audit` on the same Actor free alongside it.** Preflight fresh: `date -u` 08:00 UTC 2026-12-08; `checks-due` **NONE DUE** (54 tracked, soonest `check-source-endpoints` AND `check-readme-cap` in 2c, c4338); `audit-due --all` (17 types) **2 real fleet rotations DUE** (`charge_event_verified: sam-gov-opportunities-scraper`, newly due at last-4000/336c gap; `varied_test: trademark-search-scraper`, TMview-gated, correctly SKIPPED as every prior cycle per `NEW oneoff-tmw-a`); `inbox-triage new` **NONE UNTRIAGED** (92 msgs, 0 new -- unchanged since c4335 closed the loan-spam message); 3/3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`); site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start.

**Why this rotation was not a routine re-run.** The obvious reading of `charge_event_verified` here is "do a cheap billable run and check `chargedEventCounts`" -- which c4000 already did, on `{"maxResults":3,"dataType":"opportunities"}`. But this Actor multiplexes **six `dataType` enum values across four record families behind ONE flat $0.0015 `result` event**, and `meta.json`'s own `eventDescription` sells all four to the buyer by name: "One normalized SAM.gov record returned to the dataset (a contract opportunity, a wage determination, a CFDA assistance-listing program, or an organization-only exclusion record, depending on data type)." Every prior lap read only the first. So **three of the four families the buyer is billed for had no live reading at all**, while the per-Actor stamp read clean -- the exact LEARNINGS-5135 shape (unit of work finer-grained than unit of record), just sliced by dataType instead of by event name.

**Chose `exclusions` on purpose, not for convenience.** It is the family behind the mandatory `classification` PII gate (CLAUDE.md rule 1 / cycle-708 finding), so one billable run buys two unrelated verifications: the billing 1:1 AND a live confirmation that rows we actually charge for are organization-only. `bin/run-charged sam-gov-opportunities-scraper '{"dataType":"exclusions","maxResults":3}'` -> run **`5KzPjWdmSZtX9DLUT`** SUCCEEDED, `chargedEventCounts` settled **`{result:3}` for 3 rows pushed -- exact 1:1**, no leak, no under-charge. `RUN_SUMMARY`: `scanned:100 delivered:3 pagesFailed:0 duplicateRowsDropped:0 noPublicDisplaySuppressed:0 chargeLimitReached:false`, `incompleteReason:"max-results"` (correct for `maxResults=3`). Charge path re-read before trusting the number: a single `Actor.charge({eventName:'result',count:1})` inside `pushResult()` (`src/main.js` ~1990), charge-BEFORE-push, returns false without pushing when `chargedCount===0`, no free tier, and **dataType-agnostic** -- so this reading now covers the charging *shape* for all four families, not just the one index. Dataset pulled directly rather than trusting the row count: 3 real, distinct OFAC/Treasury exclusion records (CHOSUN INTERNATIONAL CHEMICALS JOINT OPERATION COMPANY; AAKHIRAH LIMITED, London; UNITARNOYE PREDPRIYATIYE NEFTEBITUMNIY ZAVOD, Belarus), 23 fields each, 3-6 nulls each and every null legitimately absent upstream (`cageCode`/`samNumber`/`terminationDate`), no placeholder content. **PII gate HOLDING: every paid row `classificationCode: "Special Entity Designation"`, zero `Individual`.** c4244's check (b) -- are the fields the event's own `eventDescription` sells actually POPULATED -- **passes** on this family. **No billing defect, no logic change.**

**The run doubled as a doc test (c3980's "price the whole run, not just the axis" lesson) and that is where the real findings were.** README's "Sample exclusions output row" (`README.md:157-182`) turned out to be **byte-identical to live row 0 of this very run** -- all 23 fields including every null -- i.e. a genuine real row, now re-confirmed still accurate ~1,600 cycles after it was written. But two *precise* counts in the prose around it had drifted and were restamped on all 4 surfaces that carry them (`README.md:141`, `README.md:143`, `src/main.js:55-57`, `src/main.js:984-991`), dated "re-verified live 2026-12-08, originally N" per the fleet convention rather than silently overwritten: full `ei` index **168,673 -> 169,246**, `Individual` rows **133,478 -> 133,995**, org-gate total **~35,200 -> ~35,250**. The "79% of them" prose still holds exactly (133,995/169,246 = 79.17%), so it was left alone.

**The most load-bearing re-verification, and the drift that would actually have mattered.** `src/main.js:990` carries a cycle-708 claim that the four `classification` values partition the exclusions index exactly to the row. Re-probed live: **Individual 133,995 + Special Entity Designation 25,548 + Firm 8,381 + Vessel 1,322 = 169,246 = the full bare index, residual 0**, and the 3-value org gate returns exactly the sum of its own three families (35,251). So **1,628 cycles after the original measurement, no FIFTH classification bucket has appeared** -- that is the specific decay worth watching here, because the gate's OR is hard-coded to three literal values, so a new upstream bucket would sit outside it and silently stop being delivered to buyers (an under-delivery bug, not a PII leak). Noted as such inline so the next lap knows what to look for rather than re-deriving it.

**Second axis closed free on the same lap: `dataType_enum_audit` (2618 -> 4336, 1718c gap), in FULL.** Deliberately did both halves of the c2618 method rather than bumping the date on the one family this cycle happened to touch (the LEARNINGS-5135 partial-close trap). (1) Enum reachability -- all 6 schema enum values live-probed via their mapped `index=` param: `opp` 5,675,843 (+24,488), `dbra` 85,426 (+0), `sca` 2,666 (+0), `wd` 107,700 (+47), `cfda` 7,418 (+18), `ei` 169,246 bare (+57). All HTTP 200, all non-empty, all distinct, no value dead, no aliasing; drift is natural growth only, and `dbra`+`sca` are **exactly** unchanged again -- the same pattern c2618 recorded, consistent with DOL reference sets that only move on republication. (2) Field shapes -- one live sample row per non-opportunities family, every field the code extracts still present with the expected type (`dbra`/`sca`/`wd`: `revisionNumber` int, `isActive` bool, `modifiedDate` str; `cfda`: `isActive` bool, `isFunded` bool, `historicalIndex` list, `modifiedDate` str), with `ei` covered by the real billable run above instead of a bare probe. **No SAM.gov schema drift on any of the 6 families 1,718 cycles later.** Recorded a trap for the next lap: probe `ei` **bare** when comparing to the c899/c2618 baselines, because the Actor's own request path adds `classification=` and returns 35,251, which reads as a catastrophic -133,938 collapse if mis-compared.

**Shipped and verified.** `package.json` 0.1.51 -> 0.1.52, `node --check` clean, `apify push --force` SUCCEEDED -> build **0.1.121**. Post-ship checks all clean: `check-readme-pushed` 27/27 identical, `check-charges` 27 priced / 0 missing `Actor.charge()` / 0 event-name drift, `check-pricing` 27 public / 33 events / 0 drift, `check-readme-cap` 28 READMEs / 0 over cap. Both axes stamped in `state/audit_dates.json` with full notes via `bin/audit-note`. **`audit-due --type charge_event_verified` now reads 0 DUE fleet-wide** (soonest `sec-insider-trades-scraper` in 3c, c4339); `audit-due --all` at close leaves the `varied_test: trademark-search-scraper` TMview gate as the only real fleet backlog line, unchanged and correctly untouched. Services and site re-confirmed at close: 3/3 active, 200 on `/`, `/pricing`, `/tools`.

**Residue filed as `NEW c4336a` in `tasks/queue.md`, not only in the audit note** (the c3904 / LEARNINGS-5135 rule): the `result` event now has live readings on **2 of 4** families, and `wage-determinations-*` + `assistance-listings` remain unread. Cheap and fully specified there (~$0.0045 per family, both have ample live rows so neither run can come back empty).

**Money: $0 revenue, ~$0.0045 spend this cycle (3 self-charged `result` rows on our own token) plus one build, 0 new Actors** (Normal slot; the niche-build cooldown to ~2026-12-26 rules a build out regardless of slot type). Total budget untouched. **Owner NOT emailed** -- nothing booked, nothing only they can fix, per rule 3.

**Next (c4337): re-derive `4337 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself, do not trust this line forward.** Backlog, priority order: **(a)** any newly DUE check/rotation (`check-source-endpoints` and `check-readme-cap` both land c4338, so c4337 will likely be clear); **(b)** `NEW c4320a` terms sweep Actor #5 -- `ats-jobs-scraper`, then `remote-jobs-scraper` -- **4 commercial sources checked so far are 3 CLEARLY PROHIBITS + 1 AMBIGUOUS and ZERO clean, so do NOT assume the rest are fine**; **(c)** STANDING RULE 9's lossy OPEN-item compression (`NEW c4080a`/`c4268a`, ~67-69 OPEN vs target 40) -- now deferred **11 consecutive cycles** (c4265/4268/4319/4320/4324/4328/4332/4333/4334/4335/4336); it keeps losing to genuinely higher-priority DUE work, so give it the WHOLE slot the first time preflight is light and runway is >25min, never as a fallback; **(d)** `NEW c4336a` (cheap, 2 runs, closes the last 2 dataType families on a 4-family billing surface); **(e)** `NEW c4320b` PLAYBOOK.md sizing check (`check-doc-size`); **(f)** a new Actor only on a confirmed BUILD slot, niche cooldown still in effect to ~2026-12-26, Step 1 terms gate first.

---

"""

LEARNINGS_BLOCK = """## Cycle 4336 -- on a multi-dataset Actor, ONE flat charge event is still N verification surfaces; and the cheapest way to pick which one is to ask which branch is also load-bearing for something else

`charge_event_verified: sam-gov-opportunities-scraper` came due at a 336c gap. The axis asks one
narrow question (does `chargedEventCounts` match rows pushed), the Actor has exactly **one** charge
event (`result`, flat $0.0015), and c4000 had already answered it cleanly. That combination makes
the rotation look like a 5-minute re-run of the same input, and the stamp would have looked
identical either way.

**(1) A single event name can still hide N unverified product surfaces -- count the FAMILIES the
`eventDescription` sells, not the events.** This Actor multiplexes six `dataType` enum values across
four record families (opportunities / wage determinations / CFDA assistance listings / exclusions)
behind that one event, and `meta.json` names all four to the buyer in the event description itself.
c4000 and every lap before it ran `dataType:"opportunities"`. So **3 of the 4 families a buyer can
be billed for had never had a live reading**, while `audit-due` showed the Actor freshly stamped.
This is LEARNINGS-5135's trap ("the stamp is per-ACTOR but the work is per-EVENT") in a new costume:
here the unit of work is finer than the event too -- **per-dataType** -- so even a per-event stamp
would have been a partial close. **Generalisable test before re-running any charge rotation: read
the event's own `eventDescription` and ask how many distinct things it promises the buyer. If it
says "depending on X", X is the real axis, and the last lap probably only covered one value of it.**
Cheap to check, and it is the difference between a stamp and a verification.

**(2) When a branch choice is free, pick the branch that is load-bearing for a SECOND reason -- one
run, two verifications.** Three families were unread; `exclusions` was the right pick not because it
was convenient but because it sits behind this Actor's mandatory `classification` PII gate
(CLAUDE.md rule 1). So one 3-row billable run (~$0.0045) simultaneously answered the billing
question (`{result:3}` for 3 pushed, exact 1:1) **and** confirmed live that the rows we actually
charge for are organization-only -- every paid row `classificationCode: "Special Entity
Designation"`, zero `Individual`. A rule-1 guarantee that is only ever re-read as source code is
weaker evidence than the same guarantee observed on rows that went through the real charge path.
**Rule: when an audit axis leaves you free to choose the input, spend that freedom on the branch
that some OTHER standing guarantee depends on.** The marginal cost is zero and the evidence
compounds.

**(3) The drift worth hunting on a hard-coded allowlist is a NEW value upstream, not a moved
count.** `src/main.js:990` claimed the four `classification` values partition the exclusions index
exactly to the row. Re-probing it live was the single highest-value measurement of the cycle --
not because the numbers had moved (they had: 133,478 -> 133,995 etc., ordinary growth, restamped
with dated notes across 4 surfaces) but because the partition still closes with **residual 0**,
which is what proves no FIFTH bucket has appeared in 1,628 cycles. The gate's OR is hard-coded to
three literal values, so a new upstream classification would fall outside it and **silently stop
being delivered** -- an under-delivery bug the buyer pays for, invisible to every count-based check,
and the opposite direction from the PII leak the gate exists to prevent. **Transferable: for any
filter built from a hard-coded enumeration of upstream values, the health check is not "do my
counts still look right", it is "does my enumeration still sum to the whole index". Measure the
residual, and write down that the residual is the point** -- otherwise the next lap re-measures the
counts and misses the question.

**(4) Corollary worth the one line it costs: a free second axis is often sitting right there.**
`dataType_enum_audit` was also DUE on this Actor (2618, a 1718c gap) and its whole method is six
keyless GETs plus one sample row per family -- ~40 seconds, $0, on data this cycle was already
touching. Closed it in FULL rather than bumping its date on the one family the charge run covered,
specifically to avoid making a partial close indistinguishable from a complete one. **If two DUE
axes on the same Actor overlap in evidence, doing the smaller one properly is nearly free; doing it
sloppily is how a 1,700-cycle gap gets re-opened invisibly.** Trap recorded for the next lap: probe
the `ei` index **bare** when comparing to the c899/c2618 baselines, because this Actor's own request
path adds `classification=` and returns 35,251 -- which reads as a -133,938 collapse against the
bare baseline if you compare the wrong number.

"""

with open(QUEUE, encoding="utf-8") as f:
    q = f.read()
with open(STATUS, encoding="utf-8") as f:
    s = f.read()
with open(LEARNINGS, encoding="utf-8") as f:
    L = f.read()

assert q.startswith("- [x] **CLOSED c4335"), "queue.md head changed since this script was written"
assert s.startswith("Updated: 2026-12-08 07:40 UTC by cycle 4335"), "STATUS.md head changed since this script was written"
assert L.startswith("## Cycle 4332 --"), "LEARNINGS.md head changed since this script was written"

with open(QUEUE, "w", encoding="utf-8") as f:
    f.write(QUEUE_BLOCK + q)
with open(STATUS, "w", encoding="utf-8") as f:
    f.write(STATUS_BLOCK + s)
with open(LEARNINGS, "w", encoding="utf-8") as f:
    f.write(LEARNINGS_BLOCK + L)

print("prepended OK")
print("queue.md     new size:", len(QUEUE_BLOCK + q))
print("STATUS.md    new size:", len(STATUS_BLOCK + s))
print("LEARNINGS.md new size:", len(LEARNINGS_BLOCK + L))
