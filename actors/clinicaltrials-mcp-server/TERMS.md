# Terms check -- clinicaltrials-mcp-server (NEW c4320a terms sweep, ride-along #1 of 2, sweep now complete)

**Status: RIDE-ALONG, not a fresh read -- carries the sibling Actor's verdict.** `clinicaltrials-mcp-server/src/main.js` calls exactly `https://clinicaltrials.gov/api/v2/studies` plus the static output-only `clinicaltrials.gov/study/<nctId>` link template (confirmed by enumeration: `grep -oE 'https?://[a-zA-Z0-9._/-]+' src/*.js` returns only those two, a strict subset of `clinicaltrials-scraper`'s own three -- the scraper's extra `clinicaltrials.gov/search?...` output template is absent here and immaterial either way since it is never fetched). Same host, same single documented keyless JSON REST endpoint, same client shape (plain GET, no auth), no extra surface this Actor touches that the sibling read didn't already cover.

**Verdict: AMBIGUOUS leaning PERMITS -- identical to `clinicaltrials-scraper` (Actor #20), full reasoning in `actors/clinicaltrials-scraper/TERMS.md`.** That file found `robots.txt` literally disallows `/api/` with no explicit carve-out for `/api/v2/studies`, but the file's own comment scopes its `Allow` exceptions to internal SPA/SEO machinery rather than third-party API reuse, and no ToS clause ties robots.txt to a contract breach. Nothing about calling the endpoint through an MCP tool wrapper instead of a scraper's own input schema changes that analysis -- the host, the endpoint, and the access method (keyless HTTP GET) are the thing the terms speak to, not the calling Actor's UI shape.

**No growth freeze change.** The sibling `clinicaltrials-scraper` was never added to `NEW c4320a`'s PROHIBITS/growth-frozen roster (AMBIGUOUS-leaning-PERMITS Actors stay unfrozen), so this Actor doesn't need adding either.

## Limit of this check

This file intentionally does not re-fetch clinicaltrials.gov's Terms or robots.txt -- `clinicaltrials-scraper/TERMS.md` already did that live on 2026-12-09 (the same sweep, days apart) and nothing about the source has changed in the interim. Re-read live only if that sibling file's own re-read trigger fires (a visible rewrite of the Terms page or `robots.txt`), not independently for this Actor.

## Sweep status

With this ride-along, `NEW c4320a`'s fleet terms sweep has 1 ride-along left: `google-news-mcp-server` (sibling `google-news-scraper` is CLEARLY PROHIBITS -- needs its own growth-freeze bookkeeping, not a rubber-stamp pointer, written separately in `actors/google-news-mcp-server/TERMS.md`).
