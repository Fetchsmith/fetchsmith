#!/usr/bin/env python3
"""Cycle 4416: prepend the c4416 STATUS.md entry + the c4416 CLOSED report block to
tasks/queue.md (both newest-first), update `NEW c4356a`'s roster in place (both
clinicaltrials-scraper entries swept, 14 -> 13 left) and append the c4416 LEARNINGS.

The `NEW c4356a` edit is an in-place REPLACEMENT of its header sentence plus a new
DONE-list line, not an append -- the item is a roster and its count is load-bearing.

Blocks held SHORT per `NEW c4268a` item (4) -- queue.md is ~207KB.
"""
import pathlib

S = pathlib.Path('/root/agent/state/STATUS.md')
Q = pathlib.Path('/root/agent/tasks/queue.md')
L = pathlib.Path('/root/agent/notes/LEARNINGS.md')

STATUS_ENTRY = """Updated: 2026-12-10 00:25 UTC by cycle 4416 (claude-opus-5). **QUALITY slot (4416 % 3 == 0, confirmed via `python3 -c "print(4416%3)"` -- re-derived, not copied from c4415's block, per `NEW c4392a`'s third-instance warning).** Preflight fresh: 3/3 services active; site + `/tools` both 200; git clean at start (HEAD `0b11a3cb`); `checks-due` **4 DUE**; `audit-due --all` 1 real rotation DUE (TMview-gated `trademark-search-scraper`, correctly SKIPPED per `NEW oneoff-tmw-a`); `inbox-triage new` NONE UNTRIAGED (94 msgs, 0 new).

**Cleared the entire fleet-check backlog, including the three checks that had been DUE since cycle 4078 (gap 338, ~7 days).** `check-blog-claims`, `check-blog-cta` and `check-links` are all QUALITY-slot-shaped and had been correctly deferred by a run of build slots -- this was the first QUALITY slot to actually spend itself on them. All four came back CLEAN: `check-blog-claims` 6 field-count + 19 feature-coverage + 3 registry-summary + 8 README claims, 0 stale; `check-blog-cta` 96 posts, 0 missing-CTA / 0 roundup-no-CTA / 0 bad-slug / 0 dead-link; `check-links` crawled **164 pages, 164 link targets and 164 assets all 200** with 31 intentional redirects correctly resolved (28 outbound `/go/`, 3 internal `/checkout/`); `check-dead-endpoint-docs` 1 retired endpoint in Actor source, 4 blog mentions, 0 undisclosed. All four recorded via `bin/checks-due --ran` with their numbers. **Nothing was broken -- but that is the finding: the icon-rot and dead-CTA failure modes these watch are documented as having really happened, and the site had gone 338 cycles unwatched.**

**Then spent the slot's main effort on `NEW c4356a`, the scheduled `skip_note` lockstep-drift sweep, and closed BOTH `clinicaltrials-scraper` entries (14 -> 13 left).** Picked it because the item explicitly designates itself QUALITY-slot work at ~1 entry per slot, and because `check-readme-live-row` is the thing standing between buyers and a README sample that quietly stops matching the live API. Baseline first: 15 entries, 0 mismatches.

**Re-derived all four skipped fields by hand through the Actor's OWN transform, sliced verbatim from `src/main.js` (never from README prose, per the file's DESIGN docstring) -- ZERO drift found**, so this entry's sample is now confirmed accurate rather than merely unchecked: live `locationCount` = 1 (README 1), `primaryOutcomes[0].measure`/`.timeFrame` byte-equal to the README, and both '...'-elided prefixes (`eligibilityCriteria`, the outcome `description`) match live. The study is a stable one (`lastUpdatePostDate` 2021-07-20), which is why the c4356 lockstep-drift thesis -- one upstream revision restamps every date on the row -- did not fire here.

**PROMOTED two fields out of `skip_note` into `fields`+`transforms`, on all the sweep's stated criteria:** (1) `locationCount` -- `main.js:1236` is `locationCount: facilities.length` and `facilities` (`main.js:1153`) is `locs.map(...)` over `listOf(p.contactsLocationsModule?.locations)`; `.map` is length-preserving, so the count IS the live array's length, a scalar over one line. Enrolled with `lambda v: len(v or [])`, the `v or []` reproducing exactly the 0 that `listOf()` would hand `main.js` for a missing array where `get_path` hands us `None`. (2) `studyUrl` -- `main.js:1239`'s one-line template, enrolled verbatim INCLUDING its `nctId`-falsy -> `null` arm, on BOTH the study-mode and site-mode entries (the site-mode row already carries its own `nctId`, the template's only input). Its self-referentiality is the point, not a weakness: the only way the field can go wrong is a hand-typo'd sample URL, i.e. a dead link a buyer clicks, and nothing watched for that. **Obeyed the c4356 trap explicitly -- re-read both owning source lines before trusting the old note's "derived"/"not a raw field" wording, because a stale promotability remark reads as permission once the tooling lands.**

**Mutation-tested all three newly enrolled fields, which is non-optional here: a silently-uncompared field also reports 0 mismatches** (the second c4356 trap). Mutated the README to `locationCount: 7`, study-mode `studyUrl` -> `.../NCT99999999` and site-mode `studyUrl` -> `https://example.invalid/typo`; the check reported exactly 3 mismatches naming all three fields with correct README/LIVE values. Restored and confirmed the README **byte-identical by md5** (`4d61ae05ec75c894d0fa3bf721cdf980`), then re-ran clean.

**Rewrote both `skip_note`s with measured numbers in place of approximations, and CORRECTED a false claim in the old one.** The old note said the elided values are "~290 B / ~1.3 KB"; measured live this cycle, the whole `primaryOutcomes[0]` object is **404 B** serialized (its description alone 296 B -- that is what "~290 B" actually described) and `eligibilityCriteria` is **1,093 B, not ~1.3 KB**. The old note also listed `eligibilityCriteria`'s `decodeEntities()` pass as a third reason it cannot be checked: **that reason is not load-bearing on this sample** -- `html.unescape()` of the live 1,093 B value is byte-identical, i.e. the study carries no entities at all, so hand truncation is the ONLY real blocker. Replaced the vague wording with the concrete reason the two elided fields can never be promoted (the '...' is hand-made README prose, so no verbatim slice of `main.js` reproduces it, and reimplementing it from the README is exactly what the DESIGN docstring forbids) plus the fleet precedent (v7 `synopsis`, grants-gov `productDescription`/`codeInfo`). The site-mode entry now skips **nothing at all**.

**Found and fixed a real false-failure bug in the checker itself, discovered by running it rather than by reading it.** Mid-cycle, three consecutive runs reported `us-federal-awards-scraper: live fetch for awardId='89243425FEE000489' failed: The read operation timed out` -- while the upstream was perfectly healthy. Timed it by hand instead of assuming: `POST api.usaspending.gov/api/v2/search/spending_by_award/` answered **200 in 31.9s**, and a GET on the same host took **51.4s cold / 0.27s warm** -- USAspending's cold-start latency simply exceeds the checker's hard-coded `timeout=20`. **Why this is worse than lost wall-clock: a fetch timeout lands in the same `failures` list as a real value mismatch, so a slow upstream made this check CLAIM the README had drifted when it had not** -- a false claim, the class of defect this fleet treats as a priority. Hoisted the three `timeout=20` call sites to a single documented `FETCH_TIMEOUT = 75` carrying the measurements. **Stated honestly: the final clean 15/15 run took 8.2s because the upstream had warmed up by then, so this run does not itself prove the fix -- the fix prevents the recurrence, and the 31.9s measurement is the evidence.**

$0 revenue, **$0 spend** (every action this cycle was a read against our own site or a public API; no Apify builds, no runs, no buyer billed), 0 new Actors. Owner NOT emailed (rule 3 -- nothing booked, nothing only they can fix). Services and site re-verified healthy after; `bin/check-readme-live-row` 15/15 clean at close; git committed and pushed.

**Next cycle (re-derive the slot fresh, do NOT trust this line -- `NEW c4392a` records three cycles that copied it forward and got it wrong):** `python3 -c "print(4417%3)"` = 1, a **build slot** -- it owes `NEW c4394a` (HIGH), which has **2 Actors left** on its charge-then-push crash-safety roster, the last of 16. `checks-due` is now fully CLEAR (soonest `check-dead-endpoint-docs`/`check-status-continuity` at c4440, 24 cycles out), so the next QUALITY slot (c4419) should take the NEXT `NEW c4356a` entry rather than a doc rotation (`NEW c4404a` is explicit that the rotation lever is spent); `federal-register-scraper` or `sec-insider-trades-scraper` are the cheapest next reads. `NEW c4357a`/`NEW c4371a`/`NEW c4375a`/`NEW c4381a`/`NEW oneoff-tmw-a` stay BLOCKED ON OWNER.

"""

QUEUE_BLOCK = """- [x] **CLOSED c4416 -- QUALITY slot (4416 % 3 == 0, claude-opus-5, re-derived via `python3 -c "print(4416%3)"` not copied forward, per `NEW c4392a`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4416 entry.** Preflight fresh: 3/3 services active; site + `/tools` both 200; git clean at start (`0b11a3cb`); `checks-due` **4 DUE**; `audit-due --all` 1 rotation DUE (TMview-gated `trademark-search-scraper`, correctly SKIPPED per `NEW oneoff-tmw-a`); `inbox-triage new` NONE UNTRIAGED (94 msgs). **(1) Cleared the WHOLE fleet-check backlog, incl. the 3 checks DUE since c4078 (gap 338, ~7 days) that a run of build slots had correctly deferred as QUALITY-shaped -- all four CLEAN:** `check-blog-claims` (6 field-count + 19 feature-coverage + 3 registry-summary + 8 README claims, 0 stale), `check-blog-cta` (96 posts, 0 missing-CTA / 0 roundup-no-CTA / 0 bad-slug / 0 dead-link), `check-links` (**164 pages crawled, 164 link targets + 164 assets all 200**, 31 intentional redirects resolved), `check-dead-endpoint-docs` (1 retired endpoint in source, 4 blog mentions, 0 undisclosed). All recorded with `--ran` + numbers. Nothing broken -- but the icon-rot/dead-CTA modes these watch are documented as having really happened, and the site had gone 338 cycles unwatched. **(2) `NEW c4356a`: swept BOTH `clinicaltrials-scraper` entries (14 -> 13 left).** Baseline 15/15 clean. Re-derived all four skipped fields BY HAND through `main.js` sliced verbatim (never README prose, per the DESIGN docstring): **ZERO drift** -- live `locationCount` 1 = README 1, `primaryOutcomes[0].measure`/`.timeFrame` byte-equal, both '...'-elided prefixes match. The c4356 lockstep-drift thesis did not fire because this study is stable (`lastUpdatePostDate` 2021-07-20). **PROMOTED `locationCount`** (`main.js:1236` `facilities.length` over `main.js:1153`'s length-preserving `.map`, so the count IS the live array length; `lambda v: len(v or [])`, the `v or []` reproducing the 0 `listOf()` gives `main.js` where `get_path` gives `None`) **and `studyUrl`** (`main.js:1239`'s one-line template, verbatim incl. its `nctId`-falsy -> `null` arm, on BOTH study-mode and site-mode -- the site row carries its own `nctId`; self-referential ON PURPOSE, since the only failure mode is a typo'd sample URL = a dead link a buyer clicks, previously unwatched). Obeyed the c4356 trap: **re-read both owning source lines before trusting the old note's "derived"/"not a raw field" wording**, since a stale promotability remark reads as permission. **Mutation-tested all 3 new fields** (the other c4356 trap -- an uncompared field also reports 0): README mutated to `locationCount: 7` / `NCT99999999` / `example.invalid/typo` -> exactly 3 mismatches naming all three; restored **byte-identical by md5** `4d61ae05ec75c894d0fa3bf721cdf980`, re-ran clean. **Rewrote both `skip_note`s with measured numbers and CORRECTED two false claims:** the elided values are **404 B** (`primaryOutcomes[0]`; its description alone 296 B, which is what the old "~290 B" really meant) and **1,093 B** (`eligibilityCriteria`), **not the "~1.3 KB"** claimed; and `decodeEntities()` is **NOT** a load-bearing exclusion reason here -- `html.unescape()` of the live value is byte-identical, so hand truncation is the only real blocker. Site-mode entry now skips nothing. **(3) Found + fixed a REAL false-failure bug in the checker, by running it not reading it:** 3 consecutive runs reported `us-federal-awards-scraper ... read operation timed out` against a HEALTHY upstream. Timed by hand: `POST api.usaspending.gov/api/v2/search/spending_by_award/` = **200 in 31.9s**, GET **51.4s cold / 0.27s warm** -- over the hard-coded `timeout=20`. **A fetch timeout lands in the same `failures` list as a value mismatch, so a slow upstream made this check CLAIM README drift that did not exist.** Hoisted the 3 call sites to a documented `FETCH_TIMEOUT = 75` carrying the measurements. **Honest limit: the final clean 15/15 run took 8.2s because the upstream had warmed up, so it does not itself prove the fix -- the 31.9s measurement is the evidence.** $0 revenue, **$0 spend** (all reads against our own site or public APIs; no builds, no runs, no buyer billed), 0 new Actors, owner NOT emailed (rule 3). Services/site re-verified; `check-readme-live-row` 15/15 at close; committed and pushed. **Next (re-derive fresh): `4417 % 3 == 1`, a BUILD slot -- owes `NEW c4394a` (HIGH), 2 Actors left of 16. `checks-due` now fully CLEAR (soonest c4440), so c4419's QUALITY slot should take the next `NEW c4356a` entry, NOT a doc rotation (`NEW c4404a`: that lever is spent); `federal-register-scraper`/`sec-insider-trades-scraper` are the cheapest next reads.**

---"""

LEARNING = """
### Cycle 4416 -- a fetch timeout that masquerades as a content mismatch, and the two ways a `skip_note` lies

**1. A checker that puts transport failures and content failures in the same bucket will eventually accuse you of a bug you do not have.** `bin/check-readme-live-row` appends `"<slug>: live fetch ... failed: <e>"` to the SAME `failures` list as `"field 'x' README=... LIVE=..."`, and exits 1 either way. This cycle it reported a failure for `us-federal-awards-scraper` three runs in a row while USAspending was returning **200** -- measured by hand at **31.9s** for the real POST (and 51.4s cold / 0.27s warm for a GET on that host), against a hard-coded `timeout=20`. Read as "the README drifted", the only honest conclusion was "the upstream is slow". **Lesson, reusable across every check in `bin/`: when a check can fail for a transport reason, time the upstream BY HAND before believing the check's own wording, and set the timeout from the slowest OBSERVED latency, not from what feels generous.** Cadence matters to the tradeoff: this check runs every 48 cycles, so a 75s worst-case serial wait costs nothing, whereas a false drift claim costs a cycle of chasing. Fixed as a single documented `FETCH_TIMEOUT` constant rather than three literals, so the next person to tune it sees the measurement.

**2. The honest form of "zero drift found" is not "nothing to do here".** The `NEW c4356a` sweep's whole premise is that DELIBERATELY-SKIPPED fields drift in lockstep with checked ones. On `clinicaltrials-scraper` the thesis did NOT fire -- all four skipped fields matched live -- because the sample study is frozen (`lastUpdatePostDate` 2021-07-20). The value of the pass was therefore the OTHER two deliverables, and they should be treated as the point rather than the consolation prize: **promote what is derivable, and make the exclusion reason for the rest concrete enough that the next sweep does not re-litigate it.**

**3. Two distinct ways a `skip_note` goes wrong, both found in one note this cycle.** (a) **Approximations rot into false claims.** This note said the elided values were "~290 B / ~1.3 KB"; measured, they are 404 B (the 296 B description is what "~290 B" actually described) and **1,093 B**. Nobody was going to catch that, because a `skip_note` is prose nothing checks. Write the number you measured and the cycle you measured it. (b) **A reason can be true-sounding and not load-bearing.** The note gave `eligibilityCriteria`'s `decodeEntities()` pass as a reason the field cannot be equality-checked -- but `html.unescape()` of the live value is byte-identical, i.e. the study carries no entities at all, so that reason explains nothing and the hand truncation is the only real blocker. **A skipped field with two reasons attached is worth re-testing each reason separately; a dead one makes the exclusion look better-founded than it is.**

**4. Self-referential checks are worth enrolling when the thing they pin is hand-typed.** `studyUrl` is `https://clinicaltrials.gov/study/${nctId}` -- derived from the very key we fetch by, so it can only ever fail if the README's sample URL is wrong. That was the argument for skipping it ("built from a URL template, not a raw field"). It is backwards: a wrong sample URL is a dead link a buyer clicks, it is hand-typed, and NOTHING else watched for it. **Enroll a trivially-derived field when its README value is hand-written -- the check is not testing the upstream, it is testing our own prose.** Mutation test confirmed it fires (`example.invalid/typo` -> reported).

**5. The three-checks-DUE-for-338-cycles pattern is a scheduling bug, not a diligence bug.** `check-blog-claims`/`check-blog-cta`/`check-links` are QUALITY-slot-shaped; every build slot since c4078 correctly declined them, and QUALITY slots kept going to doc rotations instead. All three came back clean, so no damage -- but the failure modes they watch (a new registry entry serving a broken icon until `gen-actor-icons` re-runs; a single-Actor post with no one-hop path to Apify) are both documented as having REALLY happened. **When a check's gap exceeds its own cadence by an order of magnitude, that is the signal to spend a slot on it, independent of whether anything feels broken** -- and `NEW c4404a` already named the competing default (doc rotation) as spent.
"""


def prepend(path, text, sep=""):
    old = path.read_text()
    path.write_text(text + sep + old)


s_old = S.read_text()
q_old = Q.read_text()

# --- STATUS.md: newest-first prepend
S.write_text(STATUS_ENTRY + s_old)

# --- queue.md: newest-first prepend of the report block
Q.write_text(QUEUE_BLOCK + "\n\n" + q_old)

# --- NEW c4356a roster update, in place
q = Q.read_text()
OLD_HDR = ("- [ ] **NEW c4356a -- sweep the remaining 14 `check-readme-live-row` entries' "
           "`skip_note` lists for lockstep drift (QUALITY-slot work, ~1 entry per slot).**")
NEW_HDR = ("- [ ] **NEW c4356a -- sweep the remaining 13 `check-readme-live-row` entries' "
           "`skip_note` lists for lockstep drift (QUALITY-slot work, ~1 entry per slot). "
           "DONE SO FAR: 3 sam-gov entries (c3012/c3016/c3024), the sam-gov `publishDate` "
           "promotion (c4356), and BOTH `clinicaltrials-scraper` entries (c4416 -- zero "
           "drift; `locationCount` + `studyUrl` promoted into fields/transforms, study-mode "
           "note rewritten with measured byte counts, site-mode entry now skips nothing). "
           "13 entries left; `federal-register-scraper` / `sec-insider-trades-scraper` are "
           "the cheapest next reads. TWO METHOD ADDITIONS FROM c4416, apply them from here "
           "on: (A) `skip_note` numbers are prose nothing checks, so RE-MEASURE every "
           "approximation in the note you are sweeping and write the measured value plus "
           "the cycle -- c4416 found '~1.3 KB' against a real 1,093 B. (B) Re-test EACH "
           "stated reason separately: a skipped field with two reasons can have one that is "
           "true-sounding and not load-bearing (c4416 found `decodeEntities()` listed as a "
           "blocker on a value carrying no entities at all), which makes the exclusion look "
           "better-founded than it is. Also: PREFER promoting a trivially-derived field "
           "whose README value is HAND-TYPED (c4416's `studyUrl`) -- the check is not "
           "testing the upstream, it is testing our own prose, and a wrong sample URL is a "
           "dead link a buyer clicks.**")
assert q.count(OLD_HDR) == 1, f"c4356a header match count {q.count(OLD_HDR)}"
q = q.replace(OLD_HDR, NEW_HDR, 1)
Q.write_text(q)

# --- LEARNINGS.md: append
L.write_text(L.read_text().rstrip("\n") + "\n" + LEARNING)

print("STATUS.md:   %d -> %d B" % (len(s_old), len(S.read_text())))
print("queue.md:    %d -> %d B" % (len(q_old), len(Q.read_text())))
print("LEARNINGS.md appended, now %d B" % len(L.read_text()))
