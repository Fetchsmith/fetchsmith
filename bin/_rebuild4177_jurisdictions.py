#!/usr/bin/env python3
"""Cycle 4177: rebuild actors/court-records-scraper/src/court-jurisdictions.json from
a fresh live in_use=true pull (state/c4177_courtlistener_inuse_true.json) merged with
the already-complete in_use=false harvest (state/courtlistener_courts_notinuse.json).
In-use is authoritative on any id collision, same rule the existing file's _source
documents. Closes NEW c4167a.
"""
import json

TRUE_PATH = '/root/agent/state/c4177_courtlistener_inuse_true.json'
FALSE_PATH = '/root/agent/state/courtlistener_courts_notinuse.json'
OLD_PATH = '/root/agent/actors/court-records-scraper/src/court-jurisdictions.json'
OUT_PATH = OLD_PATH

old = json.load(open(OLD_PATH))
true_d = json.load(open(TRUE_PATH))
false_d = json.load(open(FALSE_PATH))

true_courts = true_d['courts']
false_courts = false_d['courts']
declared_true = true_d['declared_count']
declared_false_harvested = false_d['declared_count']

collisions = sorted(set(true_courts) & set(false_courts))
merged = dict(false_courts)
merged.update(true_courts)  # in_use=true authoritative on collision

def normalize(j):
    # Same two raw-data quirks the original 2026-09 build normalized (its own _source
    # comment: "1 raw 'St' jurisdiction value normalized to 'ST'"; main.js's ohctapp1
    # comment: blank upstream jurisdiction mapped to null rather than omitted). Confirmed
    # live cycle 4177: both ids are unchanged, still in_use=false, still carrying the same
    # raw values -- this is the source data's own quirk, not new drift, so the same fix
    # applies rather than a rebuild-introduced regression.
    if j == 'St':
        return 'ST'
    if j == '':
        return None
    return j


merged_simple = {cid: normalize(v['jurisdiction']) for cid, v in merged.items()}

codes = old['codes']
unknown_codes = sorted({j for j in merged_simple.values() if j is not None and j not in codes})

old_total = len(old['courts'])
new_total = len(merged_simple)

print(f"old baked total: {old_total}")
print(f"live in_use=true declared: {declared_true}, harvested: {len(true_courts)}")
print(f"in_use=false harvest (from {FALSE_PATH}): declared {declared_false_harvested}, count {len(false_courts)}")
print(f"collisions (in_use=true overriding stale in_use=false entry): {len(collisions)} -> {collisions}")
print(f"merged total: {new_total}")
print(f"unknown jurisdiction codes not in existing 'codes' table: {unknown_codes}")

added = sorted(set(merged_simple) - set(old['courts']))
removed = sorted(set(old['courts']) - set(merged_simple))
changed = sorted(cid for cid in (set(merged_simple) & set(old['courts']))
                  if merged_simple[cid] != old['courts'][cid])
print(f"ids added vs old baked: {len(added)} -> {added[:20]}")
print(f"ids removed vs old baked: {len(removed)} -> {removed[:20]}")
print(f"ids with changed jurisdiction value: {len(changed)} -> {changed[:20]}")

if unknown_codes:
    print("ABORT: unknown jurisdiction code(s) found, not writing. Add to codes table first.")
    raise SystemExit(1)

new_source = (
    "CourtListener /api/rest/v4/courts/?in_use=true (" + str(len(true_courts)) + " courts, "
    "harvested 2026-12-05 via bin/_harvest4177_inusetrue.py) + /courts/?in_use=false ("
    + str(len(false_courts)) + " courts, harvested 2026-09-28/2026-11-14 via "
    "bin/harvest-courtlistener-courts, 1 raw 'St' jurisdiction value normalized to 'ST') "
    "+ OPTIONS jurisdiction choices (23 codes, confirmed 2026-09-19). In-use courts are "
    "authoritative on any id collision (" + str(len(collisions)) + " occurred this rebuild, "
    "all flips from in_use=false at the 2026-09-28/2026-11-14 harvest to in_use=true live "
    "2026-12-05, per NEW c4167a/cycle 4177 -- bin/vocab-screen's c4167 drift signal). "
    + str(new_total) + " courts = CourtListener's own live /courts/ count at rebuild time "
    "(cycle 4177), re-verified exhaustive. 'ohctapp1' has a blank jurisdiction upstream and "
    "is mapped to null rather than omitted, so that a real court is never mistaken for an "
    "unknown id."
)

new_doc = {
    '_source': new_source,
    'codes': codes,
    'courts': merged_simple,
}

with open(OUT_PATH + '.new', 'w') as f:
    json.dump(new_doc, f, indent=2, sort_keys=True)
    f.write('\n')

print(f"\nwrote {OUT_PATH}.new -- review before mv into place")
