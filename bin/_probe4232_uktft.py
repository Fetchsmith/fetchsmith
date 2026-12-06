#!/usr/bin/env python3
"""c4232 unreachable_remedy lap on uk-find-a-tender-scraper.

Re-measures the three portal-volume numbers that zero-row cause (5)'s remedy rests on
(last measured c3896 / 2026-11-29), and re-probes the c3561 suspectEarlyStop guard on
the same window SHAPE that reproduced the c3560 cursor-drop defect 3x.

Free OCDS GETs only -- no platform run, $0. Paces itself under the shared 10-req/60s
rate limit both portals enforce.
"""
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

FTS = 'https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages'
CF = 'https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search'
UA = 'FetchSmith-audit/1.0 (+https://fetchsmith.com)'

_times = []


def get(url):
    """One paced GET. Shared limiter: both portals allow 10 per 60s window."""
    global _times
    now = time.time()
    _times = [t for t in _times if now - t < 60]
    if len(_times) >= 9:
        wait = 60 - (now - _times[0]) + 1
        print(f'   [rate-limit pause {wait:.0f}s]', flush=True)
        time.sleep(wait)
        now = time.time()
        _times = [t for t in _times if now - t < 60]
    _times.append(time.time())
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.status, json.loads(r.read().decode('utf-8'))


def iso(dt):
    return dt.strftime('%Y-%m-%dT%H:%M:%S')


def walk(label, first_url, max_pages=40):
    """Walk links.next to natural exhaustion. Returns (rows, ocids, pages, span, exhausted)."""
    url, pages, rows, ocids, dates = first_url, 0, 0, set(), []
    cursor_last_seen = 0
    page_sizes = []
    while url and pages < max_pages:
        status, body = get(url)
        pages += 1
        rels = body.get('releases') or []
        rows += len(rels)
        page_sizes.append(len(rels))
        for rel in rels:
            if rel.get('ocid'):
                ocids.add(rel['ocid'])
            d = rel.get('date')
            if d:
                dates.append(d)
        nxt = (body.get('links') or {}).get('next')
        print(f'   {label} page {pages}: status {status}, {len(rels)} releases, '
              f'next={"yes" if nxt else "NO"}', flush=True)
        if nxt:
            cursor_last_seen = pages
        url = nxt
    exhausted = url is None
    span = (min(dates), max(dates)) if dates else (None, None)
    print(f'   => {label}: {rows} releases / {len(ocids)} distinct ocids over {pages} page(s), '
          f'cursor present through page {cursor_last_seen}, page sizes {page_sizes}, '
          f'span {span[0]}..{span[1]}, exhausted={exhausted}', flush=True)
    return rows, len(ocids), pages, span, exhausted


def main():
    now = datetime.now(timezone.utc).replace(microsecond=0)
    w28 = now - timedelta(days=28)
    w14 = now - timedelta(days=14)
    print(f'c4232 uk-find-a-tender unreachable_remedy lap, now={iso(now)}Z')
    print(f'28d window {iso(w28)}..{iso(now)}; 14d window {iso(w14)}..{iso(now)}\n')

    out = {}

    print('(1) FTS tender-stage, 28d  [cause (5) numerator: claimed ~5/day, 150/28d at c3896]')
    u = (f'{FTS}?limit=100&updatedFrom={iso(w28)}&updatedTo={iso(now)}&stages=tender')
    out['fts_tender_28d'] = walk('fts/tender/28d', u)

    print('\n(2) CF tender-stage, 28d  [claimed ~7/day, 185/28d at c3896]')
    u = (f'{CF}?limit=100&publishedFrom={iso(w28)}&publishedTo={iso(now)}&stages=tender')
    out['cf_tender_28d'] = walk('cf/tender/28d', u)

    print('\n(3) FTS tender-stage, 14d  [cross-check: ratio must agree with the 28d one]')
    u = (f'{FTS}?limit=100&updatedFrom={iso(w14)}&updatedTo={iso(now)}&stages=tender')
    out['fts_tender_14d'] = walk('fts/tender/14d', u)

    print('\n(4) CF tender-stage, 14d  [cross-check]')
    u = (f'{CF}?limit=100&publishedFrom={iso(w14)}&publishedTo={iso(now)}&stages=tender')
    out['cf_tender_14d'] = walk('cf/tender/14d', u)

    print('\n(5) CF award-stage, 14d -- the c3560 repro SHAPE; guard re-probe '
          '[claimed ~65/day, 933 rows at c3896]')
    u = (f'{CF}?limit=100&publishedFrom={iso(w14)}&publishedTo={iso(now)}&stages=award')
    out['cf_award_14d'] = walk('cf/award/14d', u)

    print('\n===== SUMMARY =====')
    for k, (rows, ocids, pages, span, ex) in out.items():
        days = 28 if '28d' in k else 14
        print(f'{k:18s} rows={rows:5d} ocids={ocids:5d} pages={pages:3d} '
              f'per_day={rows / days:6.2f} exhausted={ex}')
    ft28 = out['fts_tender_28d'][0]
    cf28 = out['cf_tender_28d'][0]
    ft14 = out['fts_tender_14d'][0]
    cf14 = out['cf_tender_14d'][0]
    print(f'\ntender-stage CF/FTS ratio: 28d {cf28 / ft28:.2f}x, 14d {cf14 / ft14:.2f}x '
          '(c3896 read 1.23x / 1.24x)')
    aw = out['cf_award_14d']
    print(f'CF award 14d: {aw[0]} rows, exhausted={aw[4]}; '
          f'suspectEarlyStop legs -> rows%500=={aw[0] % 500} '
          f'(fires only if ==0 AND short delivered span)')


if __name__ == '__main__':
    sys.exit(main())
