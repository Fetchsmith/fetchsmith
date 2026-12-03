#!/root/agent/venv/bin/python
"""Cycle 4100: live re-read of the handles named in the CURRENT-standing-position
paragraphs of actors/eu-ted-tenders-scraper/README.md (lines 140/142/174/176/178).

These five paragraphs are flagged stale by `check-competitor-claims` but are NOT
historical sweep narrative -- they state what is true of rivals today, so the
close is live re-verification + a fresh date stamp, not the `NEW c3808a`
relocation lever (see `NEW c4099a`'s boundary note).

Prints users + the ACTIVE pricingInfos entry (startedAt <= now) with every charge
event, so prose can be checked event by event rather than against a primary-event
flag -- the `westerly_breaker` lesson already recorded in this README.
"""
import datetime
import json
import os
import sys

ROOT = "/root/agent"
sys.path.insert(0, os.path.join(ROOT, "bin"))
from _apify_get import API, ApifyGetError, get_data  # noqa: E402

HANDLES = [
    "memo23/ted-tenders-scraper",
    "jungle_synthesizer/ted-eu-procurement-full-scraper",
    "publicmoney/ted-tender-scraper",
    "bikram07/eu-tenders-feed",
    "mrprince90/tender-opportunity-matcher",
    "foxlabs/ted-tenders",
]
NOW = datetime.datetime.now(datetime.timezone.utc)


def parse_dt(s):
    if not s:
        return None
    try:
        return datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None


for h in HANDLES:
    owner, slug = h.split("/")
    print("=" * 78)
    print(h)
    try:
        d = get_data("%s/acts/%s~%s" % (API, owner, slug))
    except ApifyGetError as e:
        print("  ERROR/DELISTED: %s" % e)
        continue
    print("  users=%s  30d=%s  title=%r" % (
        d.get("stats", {}).get("totalUsers"),
        d.get("stats", {}).get("totalUsers30Days"),
        (d.get("title") or "")[:70]))
    infos = d.get("pricingInfos") or []
    active, future = None, []
    for p in infos:
        st = parse_dt(p.get("startedAt"))
        if st is None or st <= NOW:
            active = p  # array is chronological; last one <= now wins
        else:
            future.append(p)
    if active is None:
        print("  NO pricingInfos (model=%s)" % d.get("pricingModel"))
    else:
        print("  ACTIVE model=%s startedAt=%s" % (
            active.get("pricingModel"), active.get("startedAt")))
        for ev in (active.get("pricingPerEvent") or {}).get("actorChargeEvents", {}).items():
            k, v = ev
            print("    event %-34s usd=%-10s tiered=%s  primary=%s  %r" % (
                k, v.get("eventPriceUsd"), json.dumps(v.get("eventTieredPricingUsd") or {}),
                v.get("isPrimaryEvent"), (v.get("eventTitle") or "")[:48]))
        for k in ("pricePerUnitUsd", "minimalMaxTotalChargeUsd", "trialMinutes"):
            if active.get(k) is not None:
                print("    %s=%s" % (k, active.get(k)))
    for p in future:
        print("  FUTURE entry startedAt=%s model=%s" % (p.get("startedAt"), p.get("pricingModel")))
        for k, v in ((p.get("pricingPerEvent") or {}).get("actorChargeEvents", {}) or {}).items():
            print("    event %-34s usd=%-10s tiered=%s" % (
                k, v.get("eventPriceUsd"), json.dumps(v.get("eventTieredPricingUsd") or {})))
