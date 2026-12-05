# Competitor pricing history — google-news-mcp-server

Dated `competitor_audit`-style sweep history for the "news MCP server" corner of the Apify Store,
relocated here from `README.md`'s Pricing section (same convention as `google-news-scraper`'s
`COMPETITORS.md`) so the README stays short and the dated trail survives price corrections.
`README.md`'s Pricing section keeps only the current state; read this file for the chronological
detail.

## First sweep (2026-11-05)

`apify-admin store` on `latest news mcp` / `news mcp server` / `google news mcp` found three direct
rivals — Actors that expose news search as an MCP tool, not plain scrapers:

- `mrbridge/latest-news-mcp-server` — much broader product (13 MCP tools over 22 public APIs:
  Reuters, AP, BBC, CNN, Al Jazeera, Bloomberg, GDELT, plus crypto/weather/earthquakes/Reddit/
  Wikipedia), no dedicated Google News tool. Its closest comparable event, `tool-read`, was
  tiered $0.008 (FREE) down to $0.005 (GOLD+), plus a second, dearer `tool-enriched` event and a
  small per-run Actor-start fee.
- `nexgendata/news-mcp-server` — closer match (AP/BBC/NPR/Google News as MCP tools), flat
  $0.02/call plus a small Actor-start fee — 4x our $0.005 flat price.
- `quodlibetical_buffalo/google-news-mcp` — the most direct name match, but at sweep time had no
  disclosed PPE pricing on its live record.

Our Actor had no competitor comparison in its README before this sweep.

## Second sweep (2026-11-19)

Re-verified live on the same three query terms. `quodlibetical_buffalo/google-news-mcp` had picked
up real PPE pricing since the first sweep — **$0.0035 per article returned** (not per call), which
only beats our flat $0.005/call on a single-article request; at our `limit` default of 10 it works
out to $0.035, 7x ours. `mrbridge/latest-news-mcp-server` and `nexgendata/news-mcp-server` pricing
unchanged. Found `mrbridge` was the clear demand leader in the corner at the time (users 121, u30d
33), second only to ESPN across every MCP listing measured to date. None of the three offered
`relatedCoverage` or a `topic` browse mode — all three were query-only. This reading is the one that
had lived in the README directly until this relocation.

## Third sweep (2026-12-05, cycle 4201)

Re-verified live via `GET /v2/acts/<owner>~<slug>` (full `pricingInfos[-1].pricingPerEvent`, not
just the Store search summary) on all three named rivals. **All pricing unchanged from the second
sweep:**

- `mrbridge/latest-news-mcp-server` — `tool-read` still $0.008 (FREE) → $0.005 (GOLD/PLATINUM/
  DIAMOND), `tool-enriched` still $0.015 (FREE) → $0.008 (GOLD+), `apify-actor-start` still
  $0.00005 (FREE) / $0.00004 (GOLD+). Users up to 124 (u30d 30) from 121 (33) — still the demand
  leader in this corner, growth roughly flat.
- `nexgendata/news-mcp-server` — still flat $0.02/call (`tool-call`, `isPrimaryEvent: true`) +
  $0.00005 Actor-start. Users 20 (u30d 4), unchanged.
- `quodlibetical_buffalo/google-news-mcp` — still flat $0.0035/article (`news-item`), no
  Actor-start event on its live record. Users 2 (u30d 1), unchanged.

No rival has added `relatedCoverage` or a `topic` browse mode since the second sweep. **No price
or README change needed** — our flat $0.005/call, no-start-fee, no-result-no-charge position still
beats `mrbridge` at every tier but its own best one (where we tie), beats `nexgendata` 4x, and beats
`quodlibetical_buffalo` past one article per call. No action taken; next sweep whenever
`competitor_audit` next rotates to this Actor or a sharper signal appears.
