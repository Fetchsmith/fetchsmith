#!/usr/bin/env python3
"""Cycle 4177: fresh full pull of CourtListener /courts/?in_use=true, paced at the
same 13s/req gap bin/harvest-courtlistener-courts measured. One-shot (not resumable --
~481 courts / 20 per page = ~25 pages = ~5-6 min, well inside one cycle), used once to
rebuild src/court-jurisdictions.json for NEW c4167a. Not meant to be re-run routinely;
bin/harvest-courtlistener-courts remains the resumable tool for the in_use=false side.
"""
import json
import time
import urllib.error
import urllib.request

OUT = '/root/agent/state/c4177_courtlistener_inuse_true.json'
START = 'https://www.courtlistener.com/api/rest/v4/courts/?in_use=true&page_size=20'
UA = {'User-Agent': 'FetchSmith/1.0 (+https://fetchsmith.com)'}
GAP = 13.0

_last = [0.0]


def fetch(url, tries=5):
    for i in range(tries):
        wait = GAP - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429 and i < tries - 1:
                time.sleep(40)
                continue
            if e.code in (502, 503, 504) and i < tries - 1:
                time.sleep(20)
                continue
            raise
        except Exception:
            if i < tries - 1:
                time.sleep(20)
                continue
            raise
    raise RuntimeError('unreachable')


def main():
    courts = {}
    declared = None
    url = START
    pages = 0
    while url:
        d = fetch(url)
        declared = d.get('count')
        for c in d['results']:
            courts[c['id']] = {
                'jurisdiction': c.get('jurisdiction'),
                'full_name': c.get('full_name'),
                'start_date': c.get('start_date'),
                'end_date': c.get('end_date'),
            }
        url = d.get('next')
        pages += 1
        print(f"page {pages}: {len(courts)}/{declared}", flush=True)
    with open(OUT, 'w') as f:
        json.dump({'declared_count': declared, 'courts': courts}, f, indent=0, sort_keys=True)
    print(f"COMPLETE: {len(courts)} in_use=true courts -> {OUT}")


if __name__ == '__main__':
    main()
