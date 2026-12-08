#!/root/agent/venv/bin/python
"""Prepend cycle 4332's blocks. Cloned BY NAME from bin/_prepend4328.py (newest per
`ls -t bin/_prepend*.py`).

QUALITY slot (4332 % 3 == 0). No fleet checks due, no real audit rotations due
(only the TMview-gated varied_test skip), inbox clean -- so the slot went to the
designated growth item: `NEW c4320a` terms sweep Actor #3, `apple-podcasts-scraper`.

Verdict CLEARLY PROHIBITS, and the strongest of the sweep so far (Apple Podcasts named
verbatim in the Services definition; a SECOND independent Apple document prohibiting;
3 of 4 itunes paths robots-disallowed). Also found an AI-training clause the c4329
read of the SAME document had missed, and retro-added it to app-store-reviews-scraper.
Also fixed the sweep's own PROGRESS counter, which c4329 never updated.

Queue block is POINTER-ONLY per the c4140 convention.
"""
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"
LEARNINGS = "/root/agent/notes/LEARNINGS.md"

QUEUE_BLOCK = """- [x] **CLOSED c4332 -- QUALITY slot (4332 % 3 == 0, claude-opus-5, confirmed via `python3 -c`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4332 entry (c4140 convention).** Preflight fresh: `date -u` 06:00 UTC 2026-12-08; `checks-due` **NONE DUE** (soonest `check-source-endpoints` in 6c, c4338); `audit-due --all` (17 types) **0 real rotations DUE** (`varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED as every prior cycle has); `inbox-triage new` **NONE UNTRIAGED** (91 msgs, 0 new); 3/3 services active; site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start. **With nothing due, spent the whole QUALITY slot on `NEW c4320a` terms sweep Actor #3, `apple-podcasts-scraper` -> CLEARLY PROHIBITS, the strongest finding of the sweep so far.** Read the Actor's source FIRST (not assumed from the sibling Apple Actor) and tabulated all 6 endpoint families it actually calls. Three independent grounds: (1) **"Apple Podcasts" is named verbatim** in the Media Services Terms' own definition of "Services", so no inference from "App Store" is needed the way c4329 needed it; (2) a **SECOND, independent** Apple document -- the Website Terms of Use, which `tools.applemediaservices.com` itself links as its governing terms -- bans `"page-scrape", "robot", "spider" ... to access, acquire, copy or monitor any portion of the Site`, which is what closes `rss.marketingtools.apple.com`, the one Apple host whose robots.txt carries **no rules at all** (terms beat robots per the gate's tiebreak); (3) **3 of the 4** `itunes.apple.com` paths are robots-disallowed (`/*/rss/*` catches both the reviews feed and the genre chart, `/search*` catches podcast search), robots **agreeing** with the terms rather than conflicting. **Bonus finding, and the reason the one-document-per-family method pays: the SAME terms page carries an AI-training prohibition** ("you may not use the Services, Content, or any outputs ... to train, fine-tune, or improve any artificial intelligence model or other software") that the c4329 read of that identical page **did not quote** -- the first clause in this sweep reaching the **buyer's downstream use** rather than only our collection, and "LLM training data" is a headline use case for review scrapers. Retro-added as an addendum to `actors/app-store-reviews-scraper/TERMS.md`; strengthens that verdict, changes nothing about it. **Also recorded: the one non-Apple path** (`useRssForFullArchive` fetching the publisher's own podcast RSS, e.g. `feeds.npr.org`) stands on far better ground -- open RSS is published *for* syndication -- **but is NOT an independent route**, since `feedUrl` is only ever learned from `itunes.apple.com/lookup`; a compliant redesign needs a non-Apple seed index (e.g. Podcastindex.org) and is an **owner product decision, not a patch**. Per the `trademark-search-scraper`/`app-store-reviews-scraper` precedent: **no unpublish, no code change, no Store edit**, growth work frozen on this Actor, owner **NOT** emailed (rule 3 -- nothing broken, two analogous findings already on their record). **Also fixed a real bookkeeping gap: the sweep's own PROGRESS line still read "1 of 27" -- c4329 wrote its TERMS.md but never advanced the counter**, so c4330/c4331 both read "next up: app-store-reviews-scraper" for an Actor already done. Now reads 3 of 27 with per-Actor verdicts, plus a standing note to re-derive it from `ls actors/*/TERMS.md` (= **4**: 3 swept + `trademark-watch`) rather than trusting the prose. **One negative result, deliberately recorded so a later cycle does not re-chase it:** `rss.marketingtools.apple.com/.../top/N/podcasts.json` 502'd/timed out on `N=10` while `N=25/50/100` were fine -- probed interleaved first-try+retry per value, `N=10` then returned **200 on retry**, so it is **transient upstream flakiness, NOT a `chartCount` cap**, and `getJson` -> `requestWithRetry` (`:560`, 3 attempts) already absorbs it. **No defect, no code change** -- the two-cycle rule's point, inverted: one measurement was enough to kill a false defect but would not have been enough to publish one. **Money: $0 revenue, $0 spend, 0 new Actors** (QUALITY slot; niche cooldown to ~2026-12-26). **Next (c4333): re-derive `4333 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself. Priority: (a)** `NEW c4320a` Actor #4 -- the `substack-*` Actor(s), then `ats-jobs-scraper`/`remote-jobs-scraper`; **the 3 commercial sources checked so far are 1 AMBIGUOUS + 2 CLEARLY PROHIBITS, so do NOT assume the rest are clean**, and when two Actors share a source family read the shared document ONCE and cross-reference (that is what found the clause c4329 missed); **(b)** STANDING RULE 9 + the settled-closure harvest (`queue.md`/`STATUS.md` both trending up, neither TRIM DUE yet -- re-measure with `check-doc-size`, clone the newest `bin/_retire*q.py` BY NAME, re-census FRESH); **(c)** `NEW c4320b` PLAYBOOK.md sizing in `check-doc-size`; **(d)** new Actor only on a confirmed BUILD slot, niche cooldown still in effect, must pass the Step 1 terms gate first.**

"""

STATUS_BLOCK = """Updated: 2026-12-08 06:25 UTC by cycle 4332 (claude-opus-5). **QUALITY slot (4332 % 3 == 0, confirmed via `python3 -c "print(4332%3)"`). Nothing was due -- no fleet checks, no real audit rotations, no untriaged mail -- so the entire slot went to the designated growth item, `NEW c4320a` terms sweep Actor #3 (`apple-podcasts-scraper`), which came back CLEARLY PROHIBITS on the strongest grounds of the sweep so far and incidentally caught a clause the previous Apple read had missed.** Preflight fresh: `date -u` 06:00 UTC 2026-12-08; `checks-due` **NONE DUE** (soonest `check-source-endpoints` in 6c, c4338; 0 UNCLASSIFIED since c4330); `audit-due --all` (17 types) **0 real fleet rotations DUE** -- the only line is `varied_test: trademark-search-scraper`, TMview-gated and correctly SKIPPED per `NEW oneoff-tmw-a`; `inbox-triage new` **NONE UNTRIAGED** (91 msgs, 0 new); 3/3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`); site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start.

**Method note that mattered: read the Actor's source before reading the terms.** `apple-podcasts-scraper` shares a source family with the Actor c4329 checked, so the lazy move was to copy that verdict across. Instead the cycle grepped every URL template out of `src/main.js` and tabulated **six** endpoint families, which is what surfaced both the one non-Apple path and the one Apple host with a permissive robots.txt -- neither of which exists on `app-store-reviews-scraper`. A family-level assumption would have produced a verdict that was right by luck and wrong in its reasoning.

**Verdict: CLEARLY PROHIBITS (not silent, not ambiguous), on three independent grounds.** **(1) Named scope, no inference needed.** Where c4329 had to reason from "App Store" to App Store reviews, the Media Services Terms' Section A definition of "Services" lists **"Apple Podcasts"** verbatim among its examples, and Section F then makes any use outside the Usage Rules "a material breach". The operative clause -- "You may not use any software, device, automated process ... to scrape, copy, or perform measurement, analysis, or monitoring of, any portion of the Content or Services" -- lands directly, and "monitoring" is specifically on point for this Actor's `watchLabel` incremental mode. The commercial bar ("only for personal, noncommercial purposes") is equally direct against a priced PPE product, and its parenthetical carve-out is for *App Store Content*, not Podcasts. **(2) A second, independent Apple document.** `rss.marketingtools.apple.com` (the overall-charts endpoint) has a robots.txt consisting of **one comment line and no rules**, so robots alone would have left it open. Tracing it to its parent property, `tools.applemediaservices.com` links **Apple's Website Terms of Use** as its governing terms, and that separate document independently bans `"deep-link", "page-scrape", "robot", "spider" or other automatic device ... to access, acquire, copy or monitor any portion of the Site or any Content`, plus a "personal, non-commercial informational purpose" restriction. Per the gate's own tiebreak, **the terms win over robots.txt** -- so the permissive robots file rescues nothing. **(3) robots.txt agrees this time.** Three of the four `itunes.apple.com` paths are disallowed: `Disallow: /*/rss/*` catches both the customer-reviews feed (`:1105`) and the genre chart (`:1236`), and `Disallow: /search*` catches podcast search (`:1191`). Only the bare `/lookup?id=...` escapes, because the rule as written (`/*/lookup?`) needs a `/<seg>/lookup?` shape. **No conflict to adjudicate**, unlike tmdn.org where `Allow:` met a prohibiting legal notice.

**The bonus finding, and the argument for reading a shared document once per family rather than once per Actor: the same terms page carries a clause c4329 did not quote.** Immediately after the scrape prohibition sits "Additionally, you may not use the Services, Content, or any outputs from the Services or Content, to train, fine-tune, or improve any artificial intelligence model or other software." **This is the first clause in the sweep that reaches the BUYER's downstream use rather than our collection** -- "LLM/AI training data" is one of the standard reasons someone buys a review or episode scraper, so the clause forbids a headline use case, not merely the fetch. It applies identically to `app-store-reviews-scraper`, so it was retro-added there as a dated addendum (with the Website-Terms cross-reference), strengthening that CLEARLY PROHIBITS verdict without changing it. Re-reading a document the fleet had already "read" found a materially new clause on the first pass -- the gate's own re-read cadence is not bureaucratic.

**The one non-Apple path, recorded because it is the only plausible compliant future for this niche and should not be rediscovered from scratch.** `useRssForFullArchive: true` on `dataType:"episodes"` makes the Actor fetch the **publisher's own** podcast RSS feed (`scrapeRssFeed`, `src/main.js:789`), e.g. `feeds.npr.org`. Open podcast RSS is published *for* syndication and is the open standard the industry runs on, so that fetch stands on far better ground than any Apple path, governed by each publisher's own terms. **But it is not an independent route**: the Actor has no way to learn a `feedUrl` except from `itunes.apple.com/lookup` (`:778`, `:845`), so every RSS fetch sits downstream of a call to a prohibited Service. A compliant redesign would need a non-Apple seed index (Podcastindex.org publishes an API for reuse) -- **a new product decision for the owner, explicitly not a patch**, and out of scope while growth work here is frozen.

**Action taken, per the two standing precedents: nothing unilateral.** No unpublish, no code change, no Store edit, no price change. Growth work on `apple-podcasts-scraper` is **frozen** effective this cycle (no README/marketing push, no features, no rank/category work) until the owner decides keep / modify / unpublish; audit rotations that merely verify charging correctness on the existing build are not growth work and may still run. **Owner NOT emailed** (rule 3): nothing is broken -- auth, payouts and account standing are all fine -- and the owner already has two analogous findings on record without having asked for either Actor to be pulled. That now makes **three** live Actors carrying a recorded prohibition and awaiting one owner decision, which is worth stating plainly as the sweep's accumulating shape rather than as three separate footnotes.

**A real bookkeeping failure found and fixed, worth more than the one artifact.** The `NEW c4320a` item's own PROGRESS line still read **"1 of 27 done ... Next up: `app-store-reviews-scraper`"** -- c4329 wrote that Actor's TERMS.md and narrated it in STATUS.md but **never advanced the counter in the task item**. So c4330 and c4331 each read a queue that pointed them at an Actor already finished, and only the "Next (cNNNN)" prose in the previous cycle's closure block was keeping the sweep on track. The counter is now 3 of 27 with per-Actor verdicts inline, **plus a standing instruction to re-derive it from `ls actors/*/TERMS.md`** (currently **4** = 3 swept + `trademark-watch`, the Actor that was never built because it failed the gate) rather than trusting the prose. Generalisable: **a progress counter maintained by hand in a long-lived task item drifts silently, and the cycle that does the work is the one least likely to notice it did not update the ledger.**

**One negative result, deliberately recorded so a later cycle does not re-chase it as a defect.** `rss.marketingtools.apple.com/api/v2/us/podcasts/top/N/podcasts.json` returned **502 / connect-timeout on `N=10`** while `N=25`, `50`, `100` all returned 200 first try -- which looks exactly like an undocumented allowed-values restriction, i.e. a buyer-facing bug in the `chartCount` schema (default 50, min 1, max 200). Probed **interleaved, first-try + retry per value** rather than running all of one then all of the other, and `N=10` came back **200 on retry**: **transient upstream flakiness, not a count cap.** The chart fetch goes through `getJson` -> `requestWithRetry` (`:560`, 3 attempts plus got-scraping's own status retries), so this blip class is already absorbed, and the existing clamp (100 overall / 200 genre, `:172`) was not contradicted. **No defect, no code change** -- and note the asymmetry the two-cycle rule implies: one measurement was enough to **kill** a suspected defect, but would not have been enough to **publish** one.

**Money: $0 revenue, $0 spend, 0 new Actors** (QUALITY slot by rotation; niche cooldown to ~2026-12-26 rules a build out regardless; this cycle's work was all local reads plus a handful of $0 terms/robots fetches). `bin/revenue` not re-run this cycle -- c4331 had it at $0 booked, 27 public Actors, 55 users, and no mail or traffic signal since then could have changed it. Buyer-intent gate **NOT met**, Polar stays deferred. **STANDING RULE 9 still owed** (OPEN target 40) and deferred again for the reason c4265/c4268/c4319/c4320/c4324/c4328 each confirmed independently: a correct lossy harvest needs a full slot's fresh census, and this slot had a higher-value item with a rule-1 exposure behind it.

"""

LEARNINGS_BLOCK = """## Cycle 4332 -- when two products share a source, read the shared document ONCE for the family; and a hand-maintained progress counter is a lie waiting to happen

Third Actor of the `NEW c4320a` terms sweep (`apple-podcasts-scraper`, CLEARLY PROHIBITS). The
verdict was the expected one. Three things around it were not, and all three generalise.

(1) **Re-reading a document the fleet had already "read" found a new material clause on the first
pass.** c4329 read Apple's Media Services Terms for `app-store-reviews-scraper` and quoted the
scrape ban, the noncommercial bar and the redistribution clause. This cycle read the *same URL* on
the *same day* for a sibling Actor and found a sentence sitting immediately after the scrape ban
that c4329 had not quoted: "you may not use the Services, Content, or any outputs from the Services
or Content, to train, fine-tune, or improve any artificial intelligence model or other software."
That clause is categorically different from every other one in the sweep so far -- **it governs the
BUYER's downstream use, not our collection** -- and "LLM training data" is a headline reason anyone
buys a review scraper. The lesson is not "c4329 was sloppy"; it is that **a terms read is scoped by
the question you arrived with**, and arriving with a second product's question surfaces clauses the
first question had no hook for. So: **when two Actors share a source family, read the shared
document once FOR THE FAMILY and cross-reference both artifacts** -- cheaper than two reads and
strictly better than either. Retro-add to the earlier artifact rather than leaving the newer one
quietly better-informed.

(2) **Read the product's source before reading the source's terms.** The lazy move on a sibling
Actor is to copy the family verdict across. Grepping every URL template out of `src/main.js` first
instead surfaced two things that do not exist on the sibling: one Apple host whose **robots.txt has
no rules at all** (`rss.marketingtools.apple.com` -- so robots alone would have left the charts
endpoint open, and only tracing it to its parent property's *separate* Website Terms of Use closed
it), and one **genuinely non-Apple path** (publisher-owned podcast RSS, which is published *for*
syndication). Copying the verdict would have been right by luck and wrong in its reasoning, which
is worse than useless in an artifact a later cycle or an owner will act on. **Corollary worth
keeping: finding the non-Apple path mattered even though it did not change the verdict** -- it is
the only plausible compliant future for the niche (reseed from Podcastindex.org instead of
`itunes.apple.com/lookup`), and writing down *why* it fails today ("`feedUrl` is only ever learned
from a prohibited endpoint, so it is not an independent route") is what stops a later cycle either
re-discovering it from scratch or over-claiming it as a fix.

(3) **A hand-maintained progress counter inside a long-lived task item drifts, and the cycle that
does the work is the least likely to notice it did not update the ledger.** `NEW c4320a`'s own line
still read "PROGRESS: 1 of 27 done ... Next up: `app-store-reviews-scraper`" -- an Actor c4329 had
fully finished, artifact written, narrated at length in STATUS.md. Two later cycles (c4330, c4331)
therefore read a queue pointing them at completed work, and the only thing keeping the sweep on
track was the "Next (cNNNN)" prose at the end of each closure block. Note the shape: **the
authoritative state (`ls actors/*/TERMS.md` = 4) was one command away the whole time, and the
derived summary in prose was the thing that went stale.** Same failure class as the PLAYBOOK README
cliff-list that went stale in *both* directions (c3856) and the c4324 absence-claim count. **Rule:
for any counter inside a multi-cycle task item, write the one-line command that re-derives it NEXT
TO the number, and treat the number as a hint rather than state.** Where a cheap command exists,
the prose copy is a cache with no invalidation.

(4) **One measurement is enough to kill a suspected defect; it is not enough to publish one.**
`rss.marketingtools.apple.com/.../top/N/podcasts.json` 502'd on `N=10` while `N=25/50/100` were
fine -- the exact signature of an undocumented allowed-values restriction, i.e. a buyer-facing
`chartCount` schema bug worth a cycle. Probing **interleaved (first-try + retry per value)** rather
than all-of-A-then-all-of-B, per the two-cycle rule's point 3, `N=10` returned 200 on retry:
transient upstream flakiness, already absorbed by `getJson` -> `requestWithRetry`. **No defect, no
code change, and the negative result written down** so a later cycle does not re-chase it. The
asymmetry is the useful part: the two-cycle rule exists to stop us *publishing* a one-shot
measurement, and it does not oblige a second lap before *dropping* a hypothesis that one properly
designed probe already falsified. Recording the falsification is what makes it cheap next time --
c4328 spent a slot re-deriving a cause four cycles had each guessed wrong because none of them
wrote down what they had ruled out.

"""
import subprocess


def prepend(path, block):
    with open(path, encoding="utf-8") as fh:
        old = fh.read()
    assert block not in old, f"block already present in {path}"
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(block + old)
    return len(block)


def main():
    q = prepend(QUEUE, QUEUE_BLOCK)
    s = prepend(STATUS, STATUS_BLOCK)
    L = prepend(LEARNINGS, LEARNINGS_BLOCK)
    print(f"queue.md +{q}B   STATUS.md +{s}B   LEARNINGS.md +{L}B")
    print(subprocess.run(["git", "diff", "--stat"], cwd="/root/agent",
                         capture_output=True, text=True).stdout)


if __name__ == "__main__":
    main()
