import json
p='state/audit_dates.json'
raw=open(p).read()
d=json.loads(raw)
e=d['grants-gov-scraper']
prior=e['unreachable_remedy_note']
new=("cycle 3884 (opus, 1344c gap, last 2540 -- at the 1344c cap): RE-CONFIRMED 6/6 zero-row remedy points live "
 "against api.grants.gov (read-only POSTs, no Actor runs, $0) and found ONE REAL BUYER-FACING DEFECT in the "
 "award-amount remedy, FIXED AND SHIPPED this cycle (build 0.1.95, package 0.1.31->0.1.32, README+main.js). "
 "CLEAN limbs: (1) AND-of-filters ladder keyword=wildfire 23 -> +agencies=NSF 1 -> +eligibilities=20 0 (same "
 "shape as c2540's 22/1/0, 'drop one and retry' still reachable); (2) oppStatuses levers both non-empty, "
 "forecasted|posted 1373, closed 8738, archived 73622 (c2540: 1461/8702/73490); (3) bogus agency code fails "
 "CLOSED upstream (agencies=NOTANAGENCY+wildfire -> hitCount 0 vs the 23-row keyword baseline), our drop-and-warn "
 "path unchanged; (4) openDate present and MM/DD/YYYY on 400/400 thin rows across all 4 statuses (0 missing, 0 "
 "off-format, parseUsDate premise at :170-175 intact), closeDate empty on 100/100 forecast rows (the buyer-facing "
 "100% claim at :1085-1090 still exactly true) and 11/100 posted (c2540 saw 12/100, scoping 18/100 -- same kind, "
 "still material); (5) see DEFECT below; (6) cfda 99.999, not-a-cfda and the real-but-unattached 10.001 all -> "
 "hitCount 0 with errorcode 0 'Webservice Succeeds', control 93.859 -> 845, and the README's dotless claim "
 "re-proved (93859 -> 845, identical); bogus oppNum ED-GRANTS-999999-999 -> 0. Enrichment remedies re-checked: a "
 "nonexistent opportunityId (999999999) still returns HTTP 200 / errorcode 0 / errorMessages ['There is no record "
 "found for your search.'] with no synopsis/forecast, i.e. it classifies no-detail-record, NOT fetch-failed, and "
 "0/52 real ids landed in either class. **DEFECT (remedy copy wrong on half the default result set, not a code "
 "bug): Grants.gov spells 'no award ceiling' TWO ways, and every remedy string named only one.** On a posted "
 "SYNOPSIS record awardCeiling is the literal string 'none' -- 32/60 posted (53%, up from c2540's 27/52 and the "
 "original 19/60), key present on 15/15. On a FORECAST record the awardCeiling key is ABSENT ENTIRELY -- 36/60 "
 "forecasts, and 0/60 used the 'none' spelling. Checked for an alternative key before concluding: dumped two "
 "key-less forecast records in full, no award/ceiling/floor/amount-shaped field anywhere (the whole money block is "
 "missing), and a control forecast WITH the key uses the same name ('600000'), so this is upstream omission, not a "
 "rename -- NO correctness bug: parseMoney's `typeof v !== 'string'` guard (:858-861) maps undefined to the same "
 "null as 'none', so both drop into droppedNoAward (agency set none), never droppedUnknownAward (lookup failed). "
 "But the run-log remedy (:1076-1082), the parseMoney comment (:852-857) and TWO README claims (feature bullet "
 "'the literal string \"none\", not null or absent' + the 'Why does an opportunity have awardCeiling: null?' FAQ, "
 "'Measured live at roughly a third of posted') all taught the buyer to look for a 'none' that does not exist on "
 "forecasts -- i.e. on ~half the DEFAULT oppStatuses result set, where the no-ceiling rate (60%) is HIGHER than on "
 "posted. A buyer whose amount-filtered run dropped its forecasts would check the detail record, find no "
 "awardCeiling at all, and read our docs as wrong. All four sites rewritten to name both spellings with both fresh "
 "2026-11-28 rates; live README verified byte-identical via actorDefinition.readme (72,044 chars both sides, under "
 "the 100k truncation cliff). Also refreshed the stale 'a third of posted' figure to the measured 53%. "
 "|| PRIOR ")+prior
e['unreachable_remedy_note']=new
e['unreachable_remedy']=3884
out=json.dumps(d,indent=2)+('\n' if raw.endswith('\n') else '')
open(p,'w').write(out)
print('wrote')
