#!/root/agent/venv/bin/python
"""Prepend cycle 4084's closed block to tasks/queue.md
(never rewrite existing blocks in place -- check-queue-blocks-kept guards this)."""
import os, sys

Q = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c4084 -- BUILD slot (4084 % 3 == 1). Preflight: `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, 0 new); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only the informational one-off/experimental axes per the c1304 rule); `bin/traffic` no buyer-intent signal (3 verified out_clicks total, none to `/pricing`), so the Polar gate stays shut per CLAUDE.md. `bin/checks-due` had exactly one DUE: `git-maintain` (4036 -> 4084), run -- it TRIPPED on loose size (103 MiB >= the 64 MiB threshold, 649 loose objects) and repacked to **loose 649 -> 0, pack 184 -> 186 MiB, `.git` now 190M**; recorded, next due c4132. **Confirmed via `date -u` the clock is 2026-12-03 02:00 UTC, so NEITHER date gate is open: `NEW c3955a` (2026-12-04) and `NEW c3720a` (2026-12-06). Do not trust a prior cycle's projection -- c4082 predicted c3955a would be live by c4083 and it was not; re-read `date -u` fresh.**

  **Main work: found and fixed a real measurement defect in `bin/store-rank --why`, then used the corrected tool to settle the store-metadata lever fleet-wide.** The slot started as a visibility question -- `bin/store-rank` showed `google-play-reviews-scraper` at **p557** on `'google play reviews'` and WORSENING (p478 -> p557) -- and `--why` is the standing tool for pricing a title/description edit before making it.

  **THE DEFECT: `why()` fetched `max(depth, 60)` hits and then computed BOTH its bucket census AND its `US:` line over those 60 records.** On any query with real competition that census was wrong in the one direction that costs cycles -- **it made an unreachable bucket look reachable and made us look absent when we were present.** Measured: the old output said the best bucket held *"60 records, ranks p1-p60"* and that `google-play-reviews-scraper` *"does not appear in the first 60 hits"*. Censused over 1000 hits (Algolia's pagination cap), **the same bucket holds 549 records and we are already IN it at p557** -- matched via `attr=1` (`name`, i.e. the SLUG) rather than the title. Fix shipped in `bin/store-rank`: fetch 1000, print a `census: N of M hits` line, and label the counts **TRUNCATED** (with the reason) or **complete** explicitly. `ast.parse` clean. Verified three ways: (i) the new bucket table reconciles EXACTLY with the live rank -- our `attr=1` bucket is listed p550-p563 and we read p557; (ii) no regression on the case the docstring itself documents, `'spending data'`/`us-federal-awards-scraper` still **p2** in `words=2 exact=2 prox=1 attr=0`; (iii) a low-competition control, `'super pac'`/`fec-campaign-finance-scraper`, reports `census: 55 of 55 hits -- complete` and still **p1**.

  **THE RESULT THAT MATTERS (durable, full table in `notes/LEARNINGS.md` "Cycle 4084"): the store-metadata lever is DEAD on head terms.** Re-sized all 8 of the fleet's deep-ranked primary queries with the corrected census ($0, all local Algolia reads). **5 of 8 are ALREADY in their best reachable bucket, so no title or description edit can move them at all** -- `hacker-news-scraper` p312, `substack-scraper` p282, `google-news-scraper` p281, `app-store-reviews-scraper` p252, `eu-ted-tenders-scraper` p247. Their rank is 100% `storePosition`, which Apify computes and we cannot set. The remaining 3 have a real but bounded `attr -> 0` gain: `ats-jobs-scraper` `'recruitee'` p429 -> **p60**, `us-federal-awards-scraper` `'usaspending'` p387 -> **p148**, `google-play-reviews-scraper` p557 -> **p242**. **Not one reaches the top 20, the only depth that plausibly converts -- so NO metadata edit is justified on store-rank grounds for any of the 8, and none was made.** Our 8/27 top-20 wins are all on LOW-competition queries (`'super pac'` nbHits 55 -> p1); that is where the lever lives, which means the RULE 6b long-tail n-gram passes are the correct shape and **pricing title rewrites against head terms should stop.**

  **Method residue worth keeping:** when hand-rolling a bucket census in a throwaway probe, build the key EXACTLY as `why()` does -- `(words, nbExactWords, proximityDistance, firstMatchedWord // 1000)`. This cycle's own first probe keyed on `(nbTypos, nbExactWords, proximityDistance, firstMatchedWord)` raw/unfloored, which partitions the index differently and predicted **p137** for the very edit `why()` prices at **p242**. Prefer calling `why()` to re-deriving it. Both lessons are now in the `why()` docstring itself, where the next cycle will actually read them.

  **Admitted NO new OPEN item, so no STANDING RULE 9 retirement debt was incurred** (OPEN stays 64; the finding above is a closure of a question, not a new task). $0 marginal spend (no Apify runs, no builds, no title/description writes); $0 booked revenue; owner correctly not emailed (no cash landed, nothing only they can fix).

  **NEXT (for c4085): c4085 % 3 == 2, a BUILD slot.** Re-read `date -u` FIRST -- if it is 2026-12-04 or later, `NEW c3955a`'s gate is finally open and it is the top item. Otherwise run `bin/checks-due`/`bin/audit-due --all` fresh (as of c4084: none due but the informational axes; `git-maintain` next at c4132) and note that `tasks/queue.md` is TRIM DUE again from this cycle's own write-up -- rotate per `STANDING c3280` (clone the NEWEST `bin/_trim*q.py` **by name** after `ls -la`) before spending the slot elsewhere.

---

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    if "CLOSED c4084" in original:
        sys.exit("refusing: a c4084 item is already present")
    new = BLOCK + original
    assert new.endswith(original), "original bytes must survive verbatim"
    assert new.count("CLOSED c4084") == 1
    tmp = Q + ".tmp4084"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, Q)
    print(f"queue.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


main()
