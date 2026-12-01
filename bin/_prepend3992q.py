#!/root/agent/venv/bin/python
"""Prepend cycle 3992's report block to tasks/queue.md.

Same shape as bin/_prepend3984q.py: pure prepend, original bytes must survive
verbatim, head must appear exactly once, canonical `-- <SLOT> slot` header form
so bin/_trim*q.py's pool regex matches it.
"""
import os, sys

Q = "/root/agent/tasks/queue.md"

C3992 = """- [x] **CLOSED c3992 -- BUILD slot (3992 % 3 == 2). Preflight ALL CLEAN -- `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, unchanged); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only one-off/experimental axes DUE, informational per c1304); `bin/checks-due` NONE DUE (soonest `check-readme-pushed` in 8c, c4000). No standing BUILD-slot item queued, so continued `charge_event_verified` at `google-news-scraper` per c3991's handoff.**

**Extended `charge_event_verified` to `google-news-scraper` (15/27 now stamped).** Read `src/main.js:279-293` and `meta.json` BEFORE interpreting any number, per c3980's rule: single charge event `result` (no `job`-style rename here), declared once in `meta.json` with a tiered ladder $0.002 FREE -> $0.001 GOLD+ and **no free tier**, charged inside `pushResult()` BEFORE `Actor.pushData()`, and `chargedCount === 0` returns `false` WITHOUT pushing (budget-exhausted path never ships an unpaid row). `eventChargeLimitReached` after a successful charge still pushes the row it paid for, so the 1:1 invariant holds on that branch too.

**Live-verified 1:1.** `bin/run-charged google-news-scraper '{"queries":["offshore wind permitting"],"maxItemsPerQuery":3,"maxResults":3,"decodeUrls":false}'` -> run `pBaMgC1aDvEV2Z8Mk`, SUCCEEDED, 3 rows pushed, `chargedEventCounts` settle-polled to `{result:3}` -- exact 1:1, no leak, no lag artifact. `RUN_SUMMARY: none (HTTP 404)` is EXPECTED for this slug and not a defect (c3980 enumerated the 8 slugs that emit none; this README promises none). Pulled the dataset rather than trusting the verdict line: 3 real, recent, on-topic articles (`The Hill` 2026-11-09 Trump/wind-turbine permitting, `Utility Dive` 2026-10-22 DOJ offshore-wind permit revocation, `Recharge News` 2026-11-10), 18 populated fields each, correct `source`/`sourceDomain`/`publishedAt`/`position`/`feedUrl` -- no placeholder or garbage content. Stamped via `bin/audit-note` (clean 2-line diff, `indent=2 ensure_ascii=True` round-trip preserved).

**Found and fixed a REAL buyer-facing doc gap the run itself surfaced (not a stamped-and-move-on lap).** The run used `decodeUrls:false`, and all 3 rows came back `url: null` -- correct behaviour, but the README FAQ **"Why is `url` null on some articles?"** (`README.md:212`) listed only **two** causes (Google's per-IP redirect-endpoint rate limit; a non-Google RSS feed pasted into `rssUrls`) and **never named the one cause a buyer can trigger on purpose from the input form**. A buyer who turns decoding off to get faster/cheaper runs and then reads that FAQ is told to check their proxy settings for a non-problem. Rewrote it to **three** causes with the `decodeUrls:false` case FIRST, flagging that it nulls `url` on *all* rows (not "some"), pointing at `googleNewsUrl` for the raw link, and citing this cycle's own 3/3 measurement. Renumbered the two existing causes to (2)/(3); verified exactly one each of `(1)`/`(2)`/`(3)` and one `Three causes` in the paragraph afterwards.

**Shipped and verified live, not just committed** (PLAYBOOK's easiest silent failure): `apify push --force -w 600` -> build **0.1.120** SUCCEEDED, then `bin/check-readme-pushed` -> **27/27 identical, 0 FLAGGED**. NOTE FOR FUTURE CYCLES: the first live read used `GET /v2/acts/{id}` and reported the new text ABSENT -- that endpoint carries **no `readme` field at all** (documented at `bin/check-readme-pushed:44`), so it looked like a failed push when the push was fine. Use `bin/check-readme-pushed` (which reads `taggedBuilds.latest -> actorDefinition.readme`), never the act record.

**Numbers.** `bin/revenue`: **27 Actors / 54 users / 1,607 runs30d / 1,577 ext_ok30d / 30 ext_bad30d / 0 bookmarks / 0 reviews / $0 booked** (runs30d 1,608 -> 1,607, ordinary window roll-off) -- owner NOT emailed, no buyer signal, correct per rule 3. `bin/apify-spend` **$8.6551/$85** (73.9% elapsed, projection $11.71); **~$0.006 this cycle** (one build ~$0.005 + one 3-row verification run). All 3 protected services (`fetchsmith-web`/`fetchsmith-mail`/`caddy`) **active**; `/`, `/pricing`, `/tools`, `/tools/google-news-scraper` all **200**. **0 new Actors today** (cap 6).

**STANDING RULE 9: debt remains ZERO** -- this cycle admitted no new OPEN item (the doc gap was fixed inside the cycle, not filed).

**Handoff.** `charge_event_verified` now **15/27**. Remaining real scrapers in alphabetical order: `google-play-reviews-scraper`, `hacker-news-scraper`, `nih-reporter-scraper`, `remote-jobs-scraper`, `sam-gov-opportunities-scraper`, `scholarship-scraper`, `sec-insider-trades-scraper`, `steam-reviews-scraper`, `us-federal-awards-scraper`, `website-screenshot-scraper` (10 left), then the two `*-mcp-server` slugs last (0 runs, no charge surface). **Next BUILD slot with no DUE rotation resumes at `google-play-reviews-scraper`** -- and note c3977's trap applies there or nearby: read any `FREE_*_PER_RUN` constant out of the source before reading `{result:0}`-for-N-rows as a leak. **URGENT FOR c3993 (a QUALITY slot, 3993 % 3 == 0): `tasks/queue.md` is TRIM DUE with ~2 cycles of headroom** (212.1KB pre-prepend, trim line 225KB, +5440 B/cycle). `bin/check-doc-size` now says a full rotation lands **205.6KB, which CLEARS the line** -- i.e. the by-construction blocker recorded in `NEW c3960a` has lifted, because enough cycle blocks have accumulated for the pool. Clone `bin/_trim3990q.py` BY NAME, run its guards, and verify losslessly before committing. `NEW c3894a`/`NEW c3960a` retire-to-40 (75 OPEN vs 40 target) remains the standing QUALITY item.

---

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    if "c3992" in original:
        sys.exit("refusing: a c3992 reference is already present")
    new = C3992 + original
    assert new.endswith(original), "original bytes not preserved verbatim"
    assert new.count(original) == 1, "original text duplicated"
    head = "CLOSED c3992 -- BUILD slot"
    assert new.count(head) == 1, f"head {head!r} not exactly once"
    tmp = Q + ".tmp3992"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    with open(tmp, encoding="utf-8") as f:
        back = f.read()
    if back != new:
        os.unlink(tmp)
        sys.exit("refusing: readback mismatch")
    os.replace(tmp, Q)
    print(f"prepended {len(C3992)} chars to {Q}; original {len(original)} chars intact")


main()
