#!/usr/bin/env python3
"""c4180 enum_audit (sec-insider-trades-scraper): test the DERIVATIVE_ONLY_CODES claim.

README.md:608 and src/main.js:223 both assert that `C`, `X`, `O`, `E`, `H` and `K`
"only ever appear on derivative rows", and main.js turns that into a buyer-facing
status message saying such a code "can never contribute a row" while
includeDerivative is off.  That is a falsifiable population claim, and no prior
enum_audit lap (c2861/c3198/c3505/c3844) ever measured it -- they measured K/V
rarity, which is a different question.

Method: tabulate TRANS_CODE from SEC's own quarterly Form 345 structured datasets,
split by NONDERIV_TRANS.tsv vs DERIV_TRANS.tsv.  A derivative-only code is refuted
iff it appears in the NONDERIV file.

Column is resolved BY HEADER NAME, not by index -- the c4018 note records that
DERIV_TRANS.tsv carries an extra CONV_EXERCISE_PRICE column that shifts TRANS_CODE
one position right of the nonderivative layout, so a fixed `cut -f` silently reads
the wrong field.  Reading the header removes that trap entirely.

Usage: _enum4180_sit_derivonly.py <zip> [<zip> ...]
"""
import collections
import csv
import io
import sys
import zipfile

CLAIMED_DERIV_ONLY = ['C', 'X', 'O', 'E', 'H', 'K']


def tally(zf, member):
    """-> Counter of TRANS_CODE, plus the resolved column index, for one member."""
    with zf.open(member) as fh:
        text = io.TextIOWrapper(fh, encoding='utf-8', errors='replace', newline='')
        reader = csv.reader(text, delimiter='\t')
        header = next(reader)
        try:
            col = header.index('TRANS_CODE')
        except ValueError:
            sys.exit('%s: no TRANS_CODE column in header: %s' % (member, header))
        counts = collections.Counter()
        rows = 0
        for row in reader:
            if len(row) <= col:
                counts['<short row>'] += 1
                rows += 1
                continue
            counts[row[col].strip()] += 1
            rows += 1
    return counts, col, rows


def main(paths):
    nonderiv = collections.Counter()
    deriv = collections.Counter()
    totals = {}
    for path in paths:
        with zipfile.ZipFile(path) as zf:
            nd, nd_col, nd_rows = tally(zf, 'NONDERIV_TRANS.tsv')
            dv, dv_col, dv_rows = tally(zf, 'DERIV_TRANS.tsv')
        print('%s: NONDERIV_TRANS.tsv TRANS_CODE at col %d, %d rows; '
              'DERIV_TRANS.tsv TRANS_CODE at col %d, %d rows'
              % (path, nd_col, nd_rows, dv_col, dv_rows))
        nonderiv += nd
        deriv += dv
        totals[path] = (nd_rows, dv_rows)

    print('\ncode  nonderiv    deriv     total')
    for code in sorted(set(nonderiv) | set(deriv)):
        print('%-5s %8d %8d %9d'
              % (code, nonderiv[code], deriv[code], nonderiv[code] + deriv[code]))
    grand = sum(nonderiv.values()) + sum(deriv.values())
    print('%-5s %8d %8d %9d' % ('ALL', sum(nonderiv.values()), sum(deriv.values()), grand))

    print('\nCLAIM: %s appear on derivative rows ONLY.' % '/'.join(CLAIMED_DERIV_ONLY))
    refuted = []
    for code in CLAIMED_DERIV_ONLY:
        n, d = nonderiv[code], deriv[code]
        if n:
            refuted.append((code, n, d))
            print('  REFUTED %s: %d NONDERIV rows (and %d deriv)' % (code, n, d))
        else:
            print('  holds   %s: 0 NONDERIV rows (%d deriv)' % (code, d))
    print('\n%s' % ('REFUTED for: %s' % ', '.join(c for c, _, _ in refuted)
                    if refuted else 'CLAIM HOLDS for all %d codes.' % len(CLAIMED_DERIV_ONLY)))
    return 1 if refuted else 0


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1:]))
