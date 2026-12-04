#!/root/agent/venv/bin/python
"""Cycle 4128: correct the real price drift found by the c4128 live resweep of
clinicaltrials-scraper's README competitor claims, and refresh the verification
dates on the 6 paragraphs flagged STALE by check-competitor-claims.

Never deletes a prior claim -- every correction is attached in place, dated, with
the superseded figure left visible (the page's standing convention).

Each edit asserts exactly one occurrence before substituting. Usage:
  _refresh_claims_cts6.py [--dry-run]
"""
import sys

P = "/root/agent/actors/clinicaltrials-scraper/README.md"
DRY = "--dry-run" in sys.argv
src = open(P).read()

EDITS = [
 # --- A. headline Pricing line (line 153): the Store leader repriced 2026-11-12
 ("`parseforge/clinicaltrials-scraper` (47 users), charges $0.16 to start plus $0.012/result on its free tier — about 8x more per row, with a start fee we don't charge at all. 1,000 studies costs $1.50 here vs. $12.16 there. All prices on this page were read from each Actor's live in-effect pricing record, verified 2026-10-03.",
  "`parseforge/clinicaltrials-scraper` (50 users), charges $0.05 to start plus a tiered $0.0195/result on its free tier (down to $0.0104 at DIAMOND) — about 13x more per row, with a start fee we don't charge at all. 1,000 studies costs $1.50 here vs. $19.55 there. (Those were $0.16 to start plus $0.012/result when first published here on 2026-10-03; a pricing entry `parseforge` filed on **2026-11-12** cut the start fee to a flat $0.05 — it is no longer tiered — and raised the per-result rate, so the leader is now dearer per row than this page used to say, not cheaper. Re-read live 2026-12-04.) All prices on this page were read from each Actor's live in-effect pricing record, verified 2026-10-03, headline rivals re-read live 2026-12-04."),

 # --- B. line 155: pink_comic and devilscrapes both drifted off a flat $0.002
 ("`ryanclinton/clinical-trial-tracker` and `pink_comic/clinicaltrials-gov-search` at $0.002;",
  "`ryanclinton/clinical-trial-tracker` at $0.002; `pink_comic/clinicaltrials-gov-search` at a tiered $0.002 (FREE) down to $0.0016 (GOLD+) plus a $0.0001 start fee (published here as a flat $0.002 from the 2026-10-03 read; re-read live 2026-12-04);"),
 ("`devilscrapes/clinicaltrials-gov-scraper` at $0.002 plus a $0.20 start fee;",
  "`devilscrapes/clinicaltrials-gov-scraper` at a tiered $0.002 (FREE) down to $0.00176 (GOLD+) with **no start fee at all** — the $0.20 start fee published here from the 2026-10-03 read is gone as of the 2026-12-04 re-read, which makes it cheaper than we previously said, though still dearer than our $0.0015 at every tier;"),

 # --- C. :159 copious_atoll filed an explicit FREE record on 2026-11-22
 ("At $0.0005/result plus a $0.00005 start fee: `copious_atoll/clinical-trials-scraper`.",
  "At $0.0005/result plus a $0.00005 start fee: `copious_atoll/clinical-trials-scraper` — **cheaper still now: on 2026-11-22 it superseded that entry with an explicit FREE pricing record, so it charges $0 per row as of the 2026-12-04 re-read, joining the genuine $0 rivals named in the paragraph above**."),

 # --- D. :163 cynix_dev repriced ~10x upward on 2026-11-07
 ("`cynix_dev/clinicaltrials-scraper` at $0.005 (FREE) crossing under at $0.001 (GOLD+);",
  "`cynix_dev/clinicaltrials-scraper` at $0.005 (FREE) crossing under at $0.001 (GOLD+) — **no longer true: a pricing entry it filed on 2026-11-07 raised every rung about tenfold, to $0.05 (FREE), $0.0367 (BRONZE), $0.0233 (SILVER) and $0.01 (GOLD+), so it is now dearer than our $0.0015 at every tier and crosses under us nowhere; re-read live 2026-12-04**;"),

 # --- E. :173 fayoussef cut its per-result event to $0.000475 on 2026-10-10
 ("`fayoussef/clinical-trials-intelligence` at $0.002 down to $0.0018, with `smilemask/clinical-trials-search` at a flat $0.0018 — all dearer than us at every rung, most of them several times over ($0.002–$0.5/row).",
  "`fayoussef/clinical-trials-intelligence` at $0.002 down to $0.0018, with `smilemask/clinical-trials-search` at a flat $0.0018 — all dearer than us at every rung on the day of this sweep, most of them several times over ($0.002–$0.5/row). **One of those three has since become a real undercutter and we are correcting it here rather than leaving the sentence above to imply otherwise: `fayoussef/clinical-trials-intelligence` filed a new pricing entry on 2026-10-10 — the day after this sweep — cutting its per-result event from $0.002 to a flat, untiered $0.000475, about 3.2x under our $0.0015 at every tier (it still bills a $0.00005 start fee and a separate $0.005 per investigator contact, which is the contact-reselling shape we deliberately do not ship). Re-read live 2026-12-04.**"),

 # --- date refresh on the 6 STALE paragraphs (:159 :163 :165 :169 :171 :173)
 ("All eleven of these prices were read from each Actor's own live pricing record and verified 2026-10-03.",
  "All eleven of these prices were read from each Actor's own live pricing record and verified 2026-10-03, and all eleven were re-read live and re-verified on 2026-12-04 — zero drift except `copious_atoll`'s move to FREE, noted above."),
 ("All nine prices above were read from each Actor's own live pricing record, and the two shape-excluded listings were ruled out from their own description, not their title; all verified 2026-10-05.",
  "All nine prices above were read from each Actor's own live pricing record, and the two shape-excluded listings were ruled out from their own description, not their title; all verified 2026-10-05 and re-read live on 2026-12-04 — zero drift except `cynix_dev`'s tenfold rise, noted above."),
 ("All prices above re-read live and verified 2026-10-06.",
  "All prices above re-read live and verified 2026-10-06, and re-read live again on 2026-12-04 — zero drift, except that `parseforge` has since repriced (see the Pricing headline above) and now stands at 50 users."),
 ("All figures above re-read live and verified 2026-10-07.",
  "All figures above re-read live and verified 2026-10-07, and re-read live again on 2026-12-04 — zero drift in any price named in this paragraph."),
 ("but every count left standing was re-verified against the live Store records on 2026-10-07, and none of them is stale.",
  "but every count left standing was re-verified against the live Store records on 2026-10-07. Re-read live 2026-12-04: both have since grown — `parseforge` 46 → 50 and `logiover` 24 → 27 — and the current figures are the ones published in the Pricing section above; the 46/24 pair here is left as the dated record of what the 2026-10-07 cleanup actually saw."),
 ("All previously-named headline rivals (`parseforge`, `logiover`, `bovi`) were spot-checked live against their current in-effect pricing record and matched the figures already published here exactly. All prices above re-read live and verified 2026-10-08.",
  "All previously-named headline rivals (`parseforge`, `logiover`, `bovi`) were spot-checked live against their current in-effect pricing record and matched the figures already published here exactly. All prices above re-read live and verified 2026-10-08, and re-read live again on 2026-12-04: `fascinating_lentil` unchanged, `logiover` unchanged, `bovi` still delisted, and `parseforge` has since repriced (2026-11-12, see the Pricing headline above), so it no longer matches the figure this paragraph vouched for."),
 ("All prices above were read from each Actor's own live pricing record and verified 2026-10-09.",
  "All prices above were read from each Actor's own live pricing record and verified 2026-10-09, and every handle named in this paragraph was re-read live again on 2026-12-04: `haketa`, `smilemask`, `datalantern` (still two equal $0.005 events, still ambiguous), `velvety_bedbug`, both `fortuitous_pirate` listings and `antishock` all unchanged — the three future-dated entries this paragraph read forward have all since taken effect exactly as filed. The two changes are `fayoussef` (corrected above) and `parseforge`, whose $0.16 tiered start fee is gone, replaced on 2026-11-12 by a flat $0.05 (see the Pricing headline)."),
]

for old, new in EDITS:
    n = src.count(old)
    assert n == 1, f"expected 1 occurrence, got {n}: {old[:90]!r}"
    src = src.replace(old, new)

if DRY:
    print(f"dry-run OK: all {len(EDITS)} edits matched exactly once")
else:
    open(P, "w").write(src)
    print(f"applied {len(EDITS)} edits to {P}")
