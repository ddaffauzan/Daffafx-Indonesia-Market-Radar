# DaffaFx Indonesia Market Radar

Dark black/gold dashboard for Indonesian equities and macroeconomic monitoring.

## Current interface rebuild
- Functional navigation for Overview, All Stocks, Watchlist, Live News, Corporate Action, Sector Radar, Indonesia Economy, Global Macro, and Economic Calendar.
- Official TradingView Advanced Chart embed configured for `IDX:COMPOSITE` (Jakarta Composite Index).
- Browser-local watchlist add/remove.
- Multi-topic Google News RSS aggregator covering Indonesian equities, corporate actions, monetary/economic releases, and global macro headlines.
- Official-source directory for BI, BPS, Ministry of Finance, OJK, IDX, Federal Reserve, BLS, BEA, IMF, and World Bank.
- Reference quotes for IHSG, LQ45, IDX30 and selected liquid issuers through Yahoo Finance (delayed/reference data).
- IDX-IC sector indices and market breadth through the TradingView market scanner, subject to provider coverage.
- AI issuer discovery and analysis, with optional IDXAPI ratios, valuation metrics, growth and financial statements.
- BPS official press-release feed and keyword-based official statistics-table search/viewer when `BPS_API_KEY` is configured.
- Explicit empty states where a verified provider is unavailable. No fabricated prices or macro values.

## Important data limitations
The TradingView chart is an embedded third-party widget. Market coverage and real-time/delayed status depend on TradingView's exchange data arrangements; an upgraded TradingView profile does not grant real-time website data. For exchange-grade real-time quotes on this website, obtain the appropriate rights directly from the exchange or an authorized vendor.

The news endpoint aggregates Google News RSS. It is secondary news discovery, not an official corporate disclosure feed. Confirm corporate actions against IDX issuer disclosures and original filings.

Economic indicators have different release schedules (intraday, daily, weekly, monthly, quarterly, annual). "All data" coverage requires a maintained indicator catalog, source metadata, release calendar, revision handling, and legally usable data feeds. No single free API guarantees every Indonesian and global indicator in real time.

## Required integrations still pending
- Exchange-licensed real-time quotes, order book, market breadth, and corporate disclosures; current public reference feeds may be delayed and do not replace an IDX license.
- Normalized BI, BPS, Ministry of Finance, and OJK time-series connectors for all requested macro indicators; the BPS finder currently searches official tables but does not yet normalize every table into dashboard cards.
- Economic calendar provider for actual/forecast/previous values.
- AI uses available quote and filing data only. It must label missing source data and must not invent financial metrics or price targets.

## Environment variables
Configure these in Vercel → Project → Settings → Environment Variables (Production and Preview):
- `GEMINI_API_KEY`: required to enable AI issuer discovery and AI issuer analysis. Keep it server-side.
- `IDXAPI_API_KEY`: optional; enables AI issuer analysis to fetch ratios, valuation metrics, growth, and quarterly financial statements from IDXAPI. The free tier lists 1,000 requests/month.
- `BPS_API_KEY`: optional; adds official BPS press releases and enables the official BPS statistics-table search/viewer for inflation, poverty, economic growth, employment, and other topics. Get the key from the BPS WebAPI developer portal.
- `GEMINI_MODEL`: optional; defaults to `gemini-3.5-flash-lite`. Use a model enabled for the Google AI Studio key.


The directory tries the public IDXAPI company route and the IDX listed-company endpoint concurrently. AI issuer analysis can fetch financial ratios, key metrics, growth, and statements from IDXAPI when `IDXAPI_API_KEY` is configured. Yahoo Finance chart data is used as a reference-price fallback for IHSG, LQ45, IDX30, and selected issuers; it can be delayed and is not an official real-time BEI feed. TradingView scanner data is used for IDX-IC sector indices and market breadth; availability and delay follow TradingView coverage.

Never put secrets in browser JavaScript or commit them to GitHub. World Bank indicators currently provide annual historical macro observations, not monthly real-time releases. BPS table search/viewer and press releases are available when `BPS_API_KEY` is configured; each table must be interpreted using its own period, unit, geography, and release date.

## Official source directories
- Bank Indonesia SEKI: https://www.bi.go.id/id/statistik/ekonomi-keuangan/seki/default.aspx
- Bank Indonesia SSKI: https://www.bi.go.id/id/statistik/ekonomi-keuangan/sski/Default.aspx
- BPS: https://www.bps.go.id/
- Ministry of Finance: https://www.kemenkeu.go.id/
- OJK: https://www.ojk.go.id/
- IDX: https://www.idx.co.id/

## Deploy
Import this repository into Vercel (Framework: Other, root directory: repository root). Each commit to the connected production branch should trigger a deployment according to project settings.
