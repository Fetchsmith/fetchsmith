#!/root/agent/venv/bin/python
"""Cycle 3936: dump the google-play-reviews-scraper 15-term FULL-COHORT handle list.

WHY. `NEW c3464` item (a): the published undercutter total (79, from the c2792 /
2026-11-06 sweep) can only move on a real 15-term full-cohort pass. c3464 ran a
single-term 20-listing query and said so in writing; the expensive part was filed
and left. This dumps the cohort so `bin/_batch_price_gprs.py` can price it live.

METHOD. Reuses `bin/niche-size`'s OWN query list, fetch and match logic by
importing it as a module (same SourceFileLoader trick `_batch_price_gprs.py` uses
on `check-price-superiority`) -- the terms, the limit=1000 call, the stemmed
name+title+description match and MATCH_SYNONYMS are not re-implemented here, so
this cannot drift from the number `niche-size google-play-reviews-scraper` prints.

Aborts rather than writing a partial cohort if any search term fails after
retries or lands truncated -- an undercounted cohort priced "cleanly" is exactly
the silent-undercount failure c1404/c3001 documented on this same loop.

Writes /tmp/gprs_ge3.txt (one `owner/slug` per line, our own listing excluded)
and /tmp/gprs_cohort_meta.json (seen/matched counts + per-handle store users, for
the write-up). Read-only against Apify: one GET /v2/store per term.
"""
import importlib.machinery
import importlib.util
import json
import re
import sys
import time

ROOT = "/root/agent"
sys.path.insert(0, ROOT + "/bin")

_p = ROOT + "/bin/niche-size"
_spec = importlib.util.spec_from_loader("ns", importlib.machinery.SourceFileLoader("ns", _p))
ns = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ns)

from _apify_get import get_json  # noqa: E402

SLUG = "google-play-reviews-scraper"
SELF = "fetchsmith/" + SLUG

base = ns.NICHE_TERMS[SLUG]
terms = ns.TERM_VARIANTS.get(SLUG) or ns.auto_variants(base)
assert SLUG in ns.TERM_VARIANTS, "expected a hand-curated term list for this slug"

seen = {}
failed, truncated = [], []
for term in terms:
    try:
        body, _st = get_json(f"{ns.API}/store", params={"search": term, "limit": 1000},
                             timeout=60)
        data = (body or {}).get("data") or {}
        items = data.get("items") or []
        total = data.get("total")
        if (total is not None and total > len(items)) or (total is None and len(items) >= 90):
            truncated.append((term, total, len(items)))
    except Exception as e:  # noqa: BLE001 -- one dead term must not kill the sweep
        failed.append((term, str(e)))
        continue
    for it in items:
        seen[f"{it['username']}/{it['name']}"] = it
    time.sleep(0.2)

if failed or truncated:
    print(f"ABORT -- incomplete sweep. failed={failed} truncated={truncated}", file=sys.stderr)
    print("Not writing a partial cohort; an undercount priced cleanly reads as an audit "
          "result and is worse than no result.", file=sys.stderr)
    sys.exit(1)


def stem(w):
    return w[:-1] if len(w) > 3 and w.endswith("s") else w


match_words = [base] + ns.MATCH_SYNONYMS.get(SLUG, [])
match_res = [re.compile(r"\b" + r"\s+".join(re.escape(stem(w)) + "s?" for w in phrase.split()) + r"\b")
             for phrase in match_words]

matched = []
for ident, it in seen.items():
    blob = f"{it.get('name', '')} {it.get('title', '')} {it.get('description') or ''}".lower()
    if any(p.search(blob) for p in match_res):
        matched.append((ident, it))
matched.sort(key=lambda kv: -(kv[1].get("stats", {}).get("totalUsers", 0)))

handles = [i for i, _ in matched if i != SELF]
with open("/tmp/gprs_ge3.txt", "w") as f:
    f.write("\n".join(handles) + "\n")

meta = {
    "cycle": 3936,
    "slug": SLUG,
    "terms": terms,
    "match_words": match_words,
    "distinct_seen": len(seen),
    "matched": len(matched),
    "non_self_handles": len(handles),
    "self_present": SELF in dict(matched),
    "store_users": {i: (it.get("stats", {}) or {}).get("totalUsers", 0) for i, it in matched},
    "store_users30d": {i: (it.get("stats", {}) or {}).get("totalUsers30Days", 0) for i, it in matched},
}
with open("/tmp/gprs_cohort_meta.json", "w") as f:
    json.dump(meta, f, indent=1)

print(f"terms={len(terms)} distinct_seen={len(seen)} matched={len(matched)} "
      f"non_self={len(handles)} self_in_cohort={meta['self_present']}")
print("wrote /tmp/gprs_ge3.txt /tmp/gprs_cohort_meta.json")
