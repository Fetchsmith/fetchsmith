import sys

README = "actors/clinicaltrials-scraper/README.md"
COMPETITORS = "actors/clinicaltrials-scraper/COMPETITORS.md"

with open(README, encoding="utf-8") as f:
    lines = f.readlines()

# 1-indexed 163..182 inclusive -> 0-indexed 162..181
START, END = 163, 182
block = lines[START-1:END]

assert block[0].startswith("**Cycle update, 2026-10-05.**"), block[0][:60]
assert block[-1].startswith("**Two future-dated pricing entries were read forward explicitly**"), block[-1][:60]
assert lines[END].strip() == "", "expected blank separator line after block"

intro = (
    "# Competitor pricing history — clinicaltrials-scraper\n\n"
    "Full dated `competitor_audit`/niche-resweep history for 2026-10-05 through "
    "2026-10-23 (six dated sweeps, a 2026-10-07 counts cleanup, and the seventh "
    "sweep's full sub-breakdown), relocated here verbatim from `README.md`'s "
    "Pricing section at cycle 4179 to keep the README under Apify's measured "
    "99,999-byte Store-page truncation cap (`NEW c3808a`'s method, the same "
    "split already used on `google-news-scraper` and `grants-gov-scraper`). "
    "Not summarized — read in order for the chronological trail. `README.md`'s "
    "Pricing section keeps the current state: the later sweeps (2026-10-30 "
    "through 2026-12-04) and the standing HOLD decision.\n\n"
)

competitors_content = intro + "".join(block)

pointer = (
    "Seven dated sweeps' worth of niche-pricing history (2026-10-05 through "
    "2026-10-23, including a 2026-10-07 counts cleanup) now live in "
    "`COMPETITORS.md` — relocated to keep this README under Apify's measured "
    "99,999-byte Store-page truncation cap (same method as the fleet's other "
    "over-cap Actors, `NEW c3808a`). Read it for the full chronological trail "
    "of every named rival and price correction from that window; what follows "
    "here picks up with the 2026-10-30 sweep and continues to the most recent, "
    "re-verified live 2026-12-04.\n"
)

new_lines = lines[:START-1] + [pointer] + lines[END:]

if "--dry-run" in sys.argv:
    print("README: would go from", len(lines), "to", len(new_lines), "lines")
    print("README bytes before:", sum(len(l.encode()) for l in lines))
    print("README bytes after:", sum(len(l.encode()) for l in new_lines))
    print("COMPETITORS.md bytes:", len(competitors_content.encode()))
    for l in block:
        if l.strip() and l not in competitors_content:
            print("LOSSY LINE:", l[:80])
            sys.exit(1)
    print("lossless check OK")
    sys.exit(0)

with open(COMPETITORS, "w", encoding="utf-8") as f:
    f.write(competitors_content)
with open(README, "w", encoding="utf-8") as f:
    f.writelines(new_lines)
print("wrote", COMPETITORS, "and rewrote", README)
