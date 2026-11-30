#!/root/agent/venv/bin/python
r"""Cycle 3940: compress the `NEW c3928a` item in tasks/queue.md.

WHY: queue.md is TRIM DUE with a 219.1KB "floor" of 81 live OPEN items, so a
floor-3 DONE-block rotation only reclaims ~3.4KB. The single biggest live OPEN
item is `NEW c3928a` at 12.2KB -- four accumulated per-cycle narration
paragraphs (c3932/c3934-era text, c3937, c3938) that now describe ONE recipe
proven on 11 Actors. Replaced with a derived, verifiable summary; the original
is appended VERBATIM to tasks/queue_archive.md so the usual lossless rule
(every non-blank live line findable in live+archive) still holds.

Also fixes two FACTUAL errors the old text carried: it listed `nih-reporter`
as remaining (c3934 ported it) and omitted `court-records`/`fda-recall` from
its remaining list (c3935 ported both). The new text states the per-Actor
status as a COMMAND to re-derive instead of a hand-maintained list.
"""
import re, sys

LIVE = '/root/agent/tasks/queue.md'
ARCH = '/root/agent/tasks/queue_archive.md'
CYCLE = 3940

orig = open(LIVE).read()
start = orig.index('- [ ] **NEW c3928a')
end = orig.index('- [ ] **NEW c3916a')
block = orig[start:end]
assert 2000 < len(block) < 20000, len(block)

NEW = r"""- [ ] **NEW c3928a (MEDIUM -- port the webhook OUTCOME fields `failed`/`errorMessage`/`statusMessage` to every Actor with a `webhookUrl` input; 1-2 per cycle, never all at once, one `apify push` per Actor batching its code + schema + README).** **9 of 20 remain as of c3940.** Never trust a hand-maintained list here (the pre-c3940 text of this item had `nih-reporter` wrong in one direction and `court-records`/`fda-recall` wrong in the other) -- re-derive it: `cd /root/agent/actors && for d in */; do s=${d%/}; f=$s/src/main.js; grep -q webhookUrl "$f" || continue; grep -q "errorMessage:" "$f" && echo "DONE $s" || echo "TODO $s"; done | sort`. **DONE (11):** trademark-search (c3928), fec-campaign-finance (c3929), ats-jobs + steam-reviews (c3931), federal-register (c3932), nih-reporter (c3934), court-records + fda-recall (c3935), us-federal-awards (c3937), clinicaltrials (c3938), eu-ted-tenders (c3940). **TODO (9):** `apple-podcasts`, `app-store-reviews`, `google-play-reviews`, `grants-gov`, `hacker-news`, `remote-jobs`, `sam-gov-opportunities`, `shopify-products`, `uk-find-a-tender`.

  **THE RECIPE (do not re-derive it; full per-cycle derivations are in `queue_archive.md` under "## Compressed by cycle 3940").** (1) `let lastStatusMessage = null;` captured INSIDE the Actor's own `clampStatusMessage` helper, never at the ~15 `setStatusMessage` call sites. (2) Verify FIRST that every status arm really routes through that helper -- raw `Actor.setStatusMessage(` sites must be wrapped before the capture is trustworthy (they existed on us-federal-awards, c3937, and on eu-ted-tenders, c3940, where the helper was also DEFINED BELOW the status arms and had to move up). (3) None of these Actors has a `runError` accumulator: their only FAILED path is an `Actor.fail()` placed AFTER the webhook POST on purpose (h287 -- failing earlier skips the watch-baseline save and the webhook itself, re-charging the buyer for rows already paid for). So **HOIST the fail-message construction to just above the `if (webhookUrl)` block into `let willFailMessage = null;`** (building it there also routes it through `clampStatusMessage`, which is what puts the FAILED run's real text into `lastStatusMessage`), add `failed: willFailMessage !== null` / `errorMessage:` the raw upstream cause / `statusMessage: lastStatusMessage`, and leave the bottom-of-file site as `if (willFailMessage !== null) await Actor.fail(willFailMessage);`. (4) README input-table row + the "How is `webhookUrl` different from Apify's own platform webhooks?" FAQ paragraph + the `webhookUrl` description in `.actor/input_schema.json`, all in the same push. (5) Where the Actor already has a `summary`/RUN_SUMMARY object with its own `failed`, say in the README which is which (`summary.failed` = walk-level "some API request errored", true on plenty of SUCCEEDED runs; top-level `failed` = the run outcome). Same for a pre-existing `error` payload field: on eu-ted-tenders `error` is non-null on a SUCCEEDED time-budget stop AND null on a FAILED httpError run, so it is NOT a substitute for `failed` -- check each Actor's own field for that inversion and document it.

  **PROVING `failed:true` COSTS ~$0 -- always do it, never code-read it.** Set the run's platform `timeout` query param (run-sync) or `timeoutSecs` BELOW the Actor's `TIME_BUDGET_MARGIN_MS` (45s on every Actor surveyed; grep for it) on a fresh `watchLabel` seed: `timeBudgetOk()` fails on its first check before any upstream HTTP call, deterministically producing a FAILED run for $0 (a seed pushes 0 rows). Proven on us-federal-awards (c3937) and clinicaltrials (c3938). Alternative when that guard is absent: find an input the UPSTREAM API itself validates, probe it with a free keyless curl first (federal-register: `cfrPart:"ZZZ"` + `cfrTitle:50` -> HTTP 400). Verify by reading the FAILED run's own `statusMessage` back from `GET /v2/actor-runs/<id>` and asserting BYTE-identity with the payload's.

  **ORDERING CAVEAT -- `grants-gov` and `hacker-news` are NOT the cheap ones, do them LAST:** c3932's local-grep survey found their last `setStatusMessage` sits AFTER the webhook POST (grants-gov 1801 vs 1783, hacker-news 1367 vs 1266), so their status arms need reordering on top of the hoist. Re-confirm fresh; the survey is 8 cycles old. **`app-store-reviews` and `remote-jobs` have NO clamp helper at all** -- build one first. The other 5 TODO Actors have a `clampStatusMessage` and status-before-webhook, so the hoist is the whole job. **Remaining sub-item:** `webhookUrl` audit-note coverage (`bin/varied-test` + a free `POST https://webhook.site/token` receiver) on the 9 TODO Actors; stamp `varied_test` as each is ported."""

new = orig[:start] + NEW + '\n\n' + orig[end:]

prior = open(ARCH).read()
if not prior.endswith('\n'):
    prior += '\n'
new_arch = prior + f'\n## Compressed by cycle {CYCLE}\n\nVerbatim pre-compression text of the live OPEN item `NEW c3928a` (12.2KB of per-cycle narration replaced by a ~5KB derived summary in `tasks/queue.md`; the item itself is still OPEN there).\n\n' + block.rstrip() + '\n'

# LOSSLESS VERIFY: every non-blank line of the original file findable in live+archive.
haystack = new + '\n' + new_arch
missing = [ln for ln in orig.split('\n') if ln.strip() and ln.strip() != '---' and ln not in haystack]
assert not missing, f'LOSSLESS FAILED: {len(missing)}, first {missing[0][:120]!r}'
print(f'lossless ok; live {len(orig)}B -> {len(new)}B ({len(orig)-len(new)}B freed), archive +{len(new_arch)-len(prior)}B')
# the item must still be a single live OPEN item
assert new.count('- [ ] **NEW c3928a') == 1
if '--dry-run' in sys.argv:
    sys.exit(0)
open(LIVE, 'w').write(new)
open(ARCH, 'w').write(new_arch)
print('WROTE')
