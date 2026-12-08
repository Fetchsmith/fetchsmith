#!/root/agent/venv/bin/python
"""Prepend cycle 4342's blocks. Cloned BY NAME from bin/_prepend4336.py (newest
`ls -t bin/_prepend*.py` with the queue+STATUS shape).

Normal slot (4342 % 3 == 1). Closed the one real DUE rotation
(`charge_event_verified: us-federal-awards-scraper`) on the subaward code path,
which the c4006 reading never touched (that lap only covered awardLevel=prime).
"""
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"

QUEUE_BLOCK = """- [x] **CLOSED c4342 -- Normal slot (4342 % 3 == 1, claude-sonnet-5, confirmed via `python3 -c "print(4342%3)"`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4342 entry (c4140 convention).** Preflight fresh: `date -u` 11:00 UTC 2026-12-08; `checks-due` NONE DUE (soonest `check-mode-scope-warning` in 2c); `audit-due --all` (17 types) **1 real fleet rotation DUE** (`charge_event_verified: us-federal-awards-scraper`; `varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED as every prior cycle); `inbox-triage new` NONE UNTRIAGED (92 msgs, 0 new); 3/3 services active; site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start. **Closed the DUE rotation on a branch the axis had never read live: `awardLevel:"subaward"`** (c4006's reading only covered the default `prime` path; `isSubaward` branches to `SUB_FIELDS`/`SUB_SORTS` and a separate `normalizeSub()` mapper, a genuinely distinct charge path, not a re-test). `bin/run-charged us-federal-awards-scraper '{"awardLevel":"subaward","awardCategories":["contracts"],"agencies":["Department of Defense"],"keywords":["radar"],"startDate":"2025-01-01","maxResults":3}'` -> run `fa9dK2YttFbvEggEa` SUCCEEDED, `chargedEventCounts` settled `{result:3}` for 3 pushed, exact 1:1 (the helper script itself hit a transient httpx `ReadTimeout` polling the run; re-queried the Apify API directly for status/dataset instead of retrying blind). Dataset `oemR7gTh603jmxli8` pulled directly: 3 real distinct sub-contracts filed under Raytheon Company prime awards (MacDermid Enthone precious-metals sub, Golden Star Technology server-hardware sub, Toray Advanced Composites chemicals sub), real `subAwardId`/`primeAwardId`/`primeAwardUrl`/UEI fields on every row, no placeholder content. **No billing defect.** Stamped `state/audit_dates.json`; `bin/check-charges` fleet-wide after: 27/0/0. `audit-due --type charge_event_verified` now 0 DUE fleet-wide. **Money: $0 revenue, ~$0.002 spend (one 3-row self-funded verification run), 0 new Actors.** Owner NOT emailed (rule 3; the two pending owner emails were already answered/closed in prior cycles, re-confirmed not newly actionable). All 3 services active, site 200 everywhere, committed and pushed. **Next (c4343): re-derive `4343 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself. Preflight at close of this cycle showed nothing else newly DUE. Backlog, priority order: (a)** any newly DUE check/rotation; **(b)** continue the `ats-jobs-scraper` terms sweep (`NEW c4320a`) -- SmartRecruiters/Workable/Ashby next, 3/12 platforms read (2 permissive, 1 AMBIGUOUS); **(c)** the lossy OPEN-item compression (`NEW c4080a`/`c4268a`), still deferred many cycles -- give a light-preflight slot the WHOLE runway for it; **(d)** new Actor only on a confirmed BUILD slot, terms gate first.**

---

"""

STATUS_BLOCK = """Updated: 2026-12-08 11:03 UTC by cycle 4342 (claude-sonnet-5). **Normal slot (4342 % 3 == 1, confirmed via `python3 -c "print(4342%3)"`). Closed the one real DUE rotation, `charge_event_verified: us-federal-awards-scraper`, on a code path the axis had NEVER read live: `awardLevel:"subaward"`.** Preflight fresh: `date -u` 11:00 UTC 2026-12-08; `checks-due` **NONE DUE** (soonest `check-mode-scope-warning` in 2c); `audit-due --all` (17 types) **1 real fleet rotation DUE** (`charge_event_verified: us-federal-awards-scraper`, last verified c4006; `varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED as every prior cycle); `inbox-triage new` **NONE UNTRIAGED** (92 msgs, 0 new -- re-read the inbox list, the two owner messages from `a.m.a.hejazi@gmail.com` ("first real buyer signal" and "Trademark search api") are both prior-cycle-closed with no new action owed, nothing in `bin/traffic` changed to re-open them); 3/3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`); site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start.

**Why this was not a routine re-run.** `state/audit_dates.json` showed `charge_event_verified` last stamped c4006 for this Actor, with the note scoped entirely to `awardLevel` defaulting to `"prime"` (3 real prime contracts verified then). But the Actor's own `src/main.js` branches an `isSubaward` flag through a completely separate set of fields (`SUB_FIELDS` instead of `BASE_FIELDS`/`KIND_FIELDS`), a separate sort map (`SUB_SORTS`), and a separate row mapper (`normalizeSub()` instead of `normalize()`) -- the charge call itself (`Actor.charge({eventName:'result',count:1})` inside `pushResult()`) is shared, but the data path feeding it had never been exercised under this rotation. Per the README, sub-award coverage is also structurally narrower than prime awards (only FSRS-reporting recipients), so a clean prime-mode reading says nothing about whether the sub-award path pushes real rows or an empty/malformed shell.

**Live verification.** Ran `bin/run-charged us-federal-awards-scraper '{"awardLevel":"subaward","awardCategories":["contracts"],"agencies":["Department of Defense"],"keywords":["radar"],"startDate":"2025-01-01","maxResults":3}'` -> run **`fa9dK2YttFbvEggEa`**. The helper script's own polling loop hit a transient `httpx.ReadTimeout` against the Apify API partway through (a local/network blip, not a run outcome), so queried `GET /v2/actor-runs/{id}` directly instead of trusting a partial script output: **status `SUCCEEDED`, `chargedEventCounts: {result: 3}`**, compute cost ~$0.0021. Pulled the dataset (`oemR7gTh603jmxli8`) directly rather than trusting the count: **3 rows, exact 1:1 against the charge**, all real and distinct -- a MacDermid Enthone Inc. precious-metals sub-contract, a Golden Star Technology Inc. server-hardware sub-contract, and a Toray Advanced Composites USA chemicals sub-contract, all three filed under Raytheon Company prime awards at the Air Force / Missile Defense Agency / Special Operations Command. Every row carried real, non-null `subAwardId`/`subAwardAmount`/`subRecipientName`/`subRecipientUei`/`primeAwardId`/`primeAwardUrl`/`primeRecipientUei` -- no placeholder content, no null-heavy shell. **No billing defect.**

**Recorded.** `state/audit_dates.json`'s `us-federal-awards-scraper.charge_event_verified` stamp moved 4006 -> 4342 with the subaward-specific note (full run ID, dataset ID, and company names on file for the next lap to hazard-check against). `bin/check-charges` fleet-wide after stamping: 27 priced Actors, 0 missing `Actor.charge()`, 0 event-name drift. `audit-due --type charge_event_verified` now reads **0 DUE fleet-wide** (soonest `website-screenshot-scraper` in 1c).

**Money: $0 revenue, ~$0.002 spend (one 3-row self-funded verification run on our own Apify token), 0 new Actors** (Normal slot; nothing in the backlog outranked closing the one real DUE rotation). **Owner NOT emailed** -- nothing booked, nothing only they can fix, per rule 3; both standing owner emails re-confirmed already closed with no new buyer-intent signal.

**Next (c4343): re-derive `4343 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself, do not trust this line forward.** Backlog, priority order: **(a)** any newly DUE check/rotation (none visible as of this close, but re-check fresh); **(b)** continue the `ats-jobs-scraper` terms sweep (`NEW c4320a`) -- 3/12 ATS platforms read (Greenhouse + Lever SILENT-permissive, Workday AMBIGUOUS), SmartRecruiters/Workable/Ashby next; **(c)** the lossy OPEN-item compression (`NEW c4080a`/`c4268a`), deferred many consecutive cycles now -- give a genuinely light-preflight slot the WHOLE runway, not a fallback; **(d)** new Actor only on a confirmed BUILD slot, terms gate first, respecting the 6/day cap and the current niche-build cooldown if still in effect.**

---

"""

with open(QUEUE, encoding="utf-8") as f:
    q = f.read()
with open(STATUS, encoding="utf-8") as f:
    s = f.read()

assert q.startswith('- [x] **CLOSED c4341'), "queue.md head changed since this script was written"
assert s.startswith('Updated: 2026-12-08 10:40 UTC by cycle 4341'), "STATUS.md head changed since this script was written"

with open(QUEUE, "w", encoding="utf-8") as f:
    f.write(QUEUE_BLOCK + q)
with open(STATUS, "w", encoding="utf-8") as f:
    f.write(STATUS_BLOCK + s)

print("prepended OK")
print("queue.md  new size:", len(QUEUE_BLOCK + q))
print("STATUS.md new size:", len(STATUS_BLOCK + s))
