#!/usr/bin/env python3
"""cycle 4196 enum_audit restamp for eu-ted-tenders-scraper.

Companion to bin/_enum3860_ted_alltime.py (which MEASURES) -- this one WRITES.
c3860 did the restamp by hand; this makes the write half repeatable too, so a
future lap of this Actor's enum_audit is `measure -> restamp -> push`.

Reads /tmp/enum3860_alltime.json (the measure script's output) and rewrites, in
.actor/input_schema.json:
  (a) every procedureType enumTitle's parenthesised all-time count
  (b) the "measured live on <date> (cycle N)" stamp in procedureType.description

METHOD NOTE -- edit the RAW TEXT, do not re-serialise. json.dumps would reflow
the whole 17.9 KB file (indent width, unicode escaping of the en/em dashes these
descriptions are full of) and bury a 17-number change in a whole-file diff. Each
enumTitle is a unique string literal, so a targeted replace is both smaller and
safer.

Safety: refuses on a missing/ERR probe (never writes a fabricated 0 -- the c3188
trap), asserts every title carries exactly one count pattern and occurs exactly
once in the file, and re-parses the result to prove the 18 titles/enum survived.
"""
import json
import re
import sys

SCHEMA = '/root/agent/actors/eu-ted-tenders-scraper/.actor/input_schema.json'
PROBES = '/tmp/enum3860_alltime.json'
CYCLE = 4196
DATE = '2026-12-05'
OLD_STAMP = 'measured live on 2026-11-28 (cycle 3860)'
COUNT_RE = re.compile(r'\(([\d,]+)( notices)?\)')


def main():
    rows = json.load(open(PROBES))
    pt = {r['value']: r['alltime'] for r in rows if r['field'] == 'procedure-type'}
    if any(v is None for v in pt.values()):
        sys.exit('refusing: at least one procedure-type probe has no count (ERR)')

    raw = open(SCHEMA).read()
    items = json.loads(raw)['properties']['procedureType']['items']
    enum, titles = items['enum'], items['enumTitles']
    assert len(enum) == len(titles) == 18, (len(enum), len(titles))
    assert set(enum) == set(pt), set(enum) ^ set(pt)

    changed, same, new_titles = [], [], []
    body = raw
    for code, title in zip(enum, titles):
        live = pt[code]
        # Take the LAST parenthesised number, not the first/only one. `comp-tend`'s title
        # is 'Competitive tendering, public passenger transport (Reg. 1370/2007 art. 5(3))
        # (3,189)' -- the legal citation's own "(3)" matches this pattern too, so a
        # count=1 sub would have rewritten the Regulation's article number and left the
        # stale count in place. The count is the last match in all 18 titles (the legacy
        # ones carry trailing prose after it, so anchoring to $ does not work either).
        hits = list(COUNT_RE.finditer(title))  # groups: (digits, ' notices'|'')
        assert 1 <= len(hits) <= 2, f'{code}: {len(hits)} count patterns in {title!r}'
        m = hits[-1]
        old = int(m.group(1).replace(',', ''))
        new = f'{title[:m.start()]}({live:,}{m.group(2) or ""}){title[m.end():]}'
        new_titles.append(new)
        (same if old == live else changed).append((code, old, live))
        if new != title:
            assert body.count(title) == 1, f'{code}: title not unique in file'
            body = body.replace(title, new, 1)

    assert body.count(OLD_STAMP) == 1, 'stamp phrasing moved -- re-read the description'
    body = body.replace(OLD_STAMP, f'measured live on {DATE} (cycle {CYCLE})', 1)

    open(SCHEMA, 'w').write(body)

    back = json.load(open(SCHEMA))['properties']['procedureType']
    assert back['items']['enum'] == enum, 'enum order changed'
    assert back['items']['enumTitles'] == new_titles, 'title readback mismatch'
    assert f'measured live on {DATE} (cycle {CYCLE})' in back['description']

    for code, old, live in changed:
        print(f'  ~ {code:11} {old:>9,} -> {live:>9,}  ({live - old:+,})')
    for code, old, live in same:
        print(f'  = {code:11} {old:>9,} unchanged')
    print(f'\n{len(changed)} count(s) restamped, {len(same)} unchanged; '
          f'stamp -> {DATE} (cycle {CYCLE})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
