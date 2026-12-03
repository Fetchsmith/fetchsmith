#!/root/agent/venv/bin/python
"""Cycle 4112: live-price the full screenshot/URL-to-PDF cohort for
website-screenshot-scraper's competitor_audit (336-cycle gap, last audited c3776).

Cloned BY NAME from bin/_batch_price_wss.py (c3776) per notes/PLAYBOOK.md. Two
functional changes vs that copy:
  * `up.cheap_legs` is wired in (the `NEW c3488` one-per-competitor_audit rollout --
    4th niche after apc2/fedreg2/sgos3). The pre-existing `undercuts_tiers` field is
    derived from `unit_price`'s ONE selected event, which c3488 measured as a 3x
    under-report on split-event rivals. This niche is a good test of it: half the
    cohort bills BOTH a screenshot/page event and a separate PDF/render event.
  * `up.persist_sweep` is called, so the sweep survives reboot (c3776 wrote only
    /tmp, which is why this audit had to re-fetch all 66 listings from scratch).

Our own rate re-read live from pricingInfos at the top of this cycle:
PAY_PER_EVENT since 2026-10-19, a single `result` event at a FLAT $0.002/screenshot,
no tier ladder -- so `undercuts_tiers`/`every_tier` collapse to one comparison and
OURS_FLOOR is a scalar (unlike the tiered `uktft3` case still owed by `NEW c3488`).
"""
import datetime
import importlib.machinery
import importlib.util
import json
import os
import sys

ROOT = "/root/agent"
sys.path.insert(0, os.path.join(ROOT, "bin"))
from _apify_get import ApifyGetError, get_data  # noqa: E402

_path = os.path.join(ROOT, "bin/check-price-superiority")
spec = importlib.util.spec_from_loader("cps", importlib.machinery.SourceFileLoader("cps", _path))
cps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cps)

import _unit_price as up  # noqa: E402
tiers_of = up.tiers_of
unit_price = up.unit_price

H = {"Authorization": "Bearer " + cps.token()}
API = "https://api.apify.com/v2"
NOW = datetime.datetime.now(datetime.timezone.utc)

# our own live price: flat $0.002 per `result` (screenshot/PDF capture) event,
# re-verified live from pricingInfos at the top of cycle 4112
OURS = OURS_FLOOR = 0.002
OUT_FILE = "/tmp/wss2_prices.json"

handles = [l.strip() for l in open("/tmp/wss_unnamed_handles.txt") if l.strip()]
out = []
for i, h in enumerate(handles, 1):
    u, n = h.split("/", 1)
    try:
        d = get_data(f"{API}/acts/{u}~{n}", headers=H)
    except ApifyGetError as e:
        d = None
        print(f"ERR {h}: {e}", file=sys.stderr)
    if not d:
        out.append({"handle": h, "error": "unresolvable"})
        continue
    cur = cps.effective(d.get("pricingInfos"), NOW) or {}
    events = (cur.get("pricingPerEvent", {}) or {}).get("actorChargeEvents", {}) or {}
    model = cur.get("pricingModel")
    ut, uk, fee, note = unit_price(events)
    if not d.get("pricingInfos") or model == "FREE":
        ut, uk, note = {"FREE": 0.0}, None, "FREE model / no pricing record -- $0"
    future = [{"startedAt": p.get("startedAt"), "model": p.get("pricingModel")}
              for p in (d.get("pricingInfos") or [])
              if p.get("startedAt") and p["startedAt"] > NOW.isoformat()]
    undercuts = sorted(t for t, v in ut.items() if v < OURS)
    runfee, runfee_label = cps.runfee_price(d, NOW)
    crossover = round(runfee / OURS) if runfee else None
    out.append({
        "handle": h,
        "title": d.get("title"),
        "users": (d.get("stats") or {}).get("totalUsers"),
        "model": model,
        "unit_event": uk,
        "unit_tiers": ut,
        "start_fee": fee,
        "note": note,
        "undercuts_tiers": undercuts,
        "runfee": runfee,
        "runfee_label": runfee_label,
        "runfee_crossover_rows": crossover,
        "every_tier": bool(ut) and all(v < OURS for v in ut.values()),
        "future_pricing": future,
        # cycle 3488: the all-events sub-floor scan, NOT derived from `unit_price`.
        # `undercuts_tiers` above sees only the ONE event unit_price selects, so on
        # this niche's split-event rivals (page/screenshot event + separate PDF or
        # render event) it under-reports. See up.cheap_legs -- it issues NO verdict,
        # the unit still has to be judged by hand.
        "cheap_legs": [{"event": k, "title": t, "tiers": tt}
                       for k, t, tt in up.cheap_legs(events, OURS_FLOOR)],
        "events": {k: {"tiers": tiers_of(v), "primary": v.get("isPrimaryEvent"),
                       "onetime": v.get("isOneTimeEvent"), "title": v.get("eventTitle")}
                   for k, v in events.items()},
        "desc": (d.get("description") or "")[:500],
    })
    if i % 20 == 0:
        print(f"  ...{i}/{len(handles)}", file=sys.stderr)

json.dump(out, open(OUT_FILE, "w"), indent=1)
up.persist_sweep("wss", out)
amb = [o for o in out if "AMBIGUOUS" in (o.get("note") or "")]
rf = [o for o in out if o.get("runfee")]
uc = [o for o in out if o.get("undercuts_tiers")]
cl = [o for o in out if o.get("cheap_legs")]
print(f"priced {len(out)} listings -> {OUT_FILE} "
      f"({len(uc)} with unit_price's selected event below our ${OURS} floor, "
      f"{len(amb)} ambiguous need hand-reading, {len(rf)} pure run-fee)")
print(f"ALL-EVENTS SUB-FLOOR SCAN (c3488, the number to act on -- `undercuts_tiers` above "
      f"reads only unit_price's ONE selected event): {len(cl)} listing(s) have a per-row "
      f"event under our ${OURS_FLOOR} floor")
for o in cl:
    for leg in o["cheap_legs"]:
        print(f"  {o['handle']}  ({o['users']}u)  {leg['event']} ({leg['title']}) {leg['tiers']}")
