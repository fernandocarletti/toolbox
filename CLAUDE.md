# toolbox: agent notes

See README.md for layout and commands.

- UI copy is pt-BR. Code identifiers and README are English. Comments can be either.
- Everything runs client-side. Never add a runtime fetch to a third-party API; data goes in `data/` and is imported at build time.
- Tool logic stays in `src/lib/` with no DOM access and has Vitest tests. Pages only wire inputs to it.
- Run `pnpm test && pnpm build` before calling a change done.
- Inflation convention: correcting from A to B applies every month from A through B, both included (same as BCB's Calculadora do Cidadão).
- Currency: before jul/1994 amounts are converted at each currency reform (`currencies` in `src/lib/inflation.ts`). A month's currency is the one in effect on its 1st day. Series are cut at nov/1942 (start of the cruzeiro; earlier IPC-Fipe months were in réis), matching the BCB calculator.
- Indices: registry in `src/lib/indices.ts` (slug, SGS code). To add one, add an entry, run `pnpm update:indices <slug>`, and add its published annual figure to the tests so a wrong SGS code gets caught. SGS 192 is INCC-DI and 7456 is INCC-M; SGS 10764 (IPCA-E) carries the monthly IPCA-15 values and is published quarterly, so it lags.
- Index texts (`measures`, `coverage`, `collection`, `release`, `uses` in `src/lib/indices.ts`) were checked against IBGE/FGV/Fipe in dec/2026. When unsure of a detail, write it generically rather than guess. `description` is the one-liner in the picker; keep it at 45 chars or less (tested).
- `src/components/Picker.astro` is a generic custom select-only combobox (WAI-ARIA APG pattern) because a native `<select>` can't show a description per option. Takes `options` ({value, name, description, group}); it's a custom element `<option-picker>` with `.value` and a `change` event. Used by the inflation page and the converters.
- Converters (`/conversores/<slug>/`): one static page per converter from `src/pages/conversores/[slug].astro`, switching client-side with `history.pushState`. Metadata in `src/lib/converters/registry.ts`; implementations (`Converter` with `toB`/`toA` returning `Result`) are lazy-loaded via `src/lib/converters/load.ts` so `yaml` only downloads for JSON ↔ YAML. Side A is always the human side (JSON, text). To add one: registry entry + implementation + loader line + tests.
- Converter privacy rule: typed content never goes to the URL, localStorage or anywhere else; the URL holds only the converter and non-default options.
- JSON errors: `json-error.ts` re-parses to give the same line/column and pt-BR message in every browser (JSON.parse messages and positions differ; Safari gives none).
- Date tools (`/data-hora/<slug>/`: timestamp, diferenca, fusos): one page, three components in `src/components/datetime/`, each owning its URL params (no overlap between tools) and listening for `tool-activate` (`detail.restore` = re-read the URL after back/forward). Logic in `src/lib/datetime/` (tz, calendar, timestamp, meeting), all tested.
- Time zones use only `Intl` (the browser's IANA data, with DST): no tz database in the repo. `wallToEpoch` follows Temporal's "compatible": repeated hour → first occurrence, skipped hour → moves forward. Meeting-grid columns follow the first city's day, so DST days have 23 or 25 columns.
- Holidays: national ones by law (Consciência Negra only from 2024, N. S. Aparecida from 1980) + Sexta-feira Santa; "bank" adds Carnaval (Mon/Tue) and Corpus Christi. No state/city holidays. Business days exclude the start date and include the end date (deadline convention); `addBusinessDays` and `businessDaysBetween` are inverses (tested).
- Date difference with time (`src/lib/datetime/span.ts`): Temporal.ZonedDateTime semantics. Years/months/days are calendar units (1 day = same wall time next day, even if 23 or 25 real hours passed); hours/minutes and all totals are real elapsed time. Adding days/months keeps the wall time (a skipped DST hour moves forward and is flagged); adding hours/minutes adds real time. Offset changes in the period are found by weekly sampling + binary search and shown as a note.
- Unix timestamps: unit by digit count (≤11 s, 12–14 ms, 15–17 µs, 18–20 ns). Dates without an offset in the text are read in the chosen zone; English dates are accepted only with an explicit zone, so the result never depends on the browser's zone.
- `data/cities.json`: curated city list in pt-BR (name, country, IANA zone), tested for valid zones. The fusos tool remembers the viewer's city list in localStorage (convenience only); the link carries cities, hours, date and slot.
- Global CSS has `[hidden] { display: none !important }`: component `display: grid/flex` would otherwise override `hidden`. Tool grids use `grid-template-columns: minmax(0, 1fr)` so wide content (the hour grid) scrolls inside its card instead of widening the page.
- Conversion runs synchronously on each input event; don't move it to requestAnimationFrame (it stalls in background tabs, which also breaks scripted checks in the preview).
- Preview: `wrangler dev` (in `.claude/launch.json`) serves `dist/`, but stops finding it after `pnpm build` recreates the folder (404 everywhere). Restart the preview after each build.
- Two conventions (`convention` per index): Brazilian indices are "inclusive" (BCB rule); CPI-U and HICP are "level" (BLS calculator: level of B ÷ level of A, month A not applied, A may be the base month before the first stored rate). Only BRL indices get currency reforms and the nov/1942 cut.
- CPI-U comes from the BLS public API v1: no key, but 25 requests/day and 10 years per request. A full download is 12 requests, so the script only fetches the last couple of years and appends to the existing file (CPI-U NSA is never revised). If the limit is hit, `pnpm update:indices cpi-u --levels <csv>` reloads from a "date,level" CSV (e.g. FRED's fredgraph.csv for CPIAUCNS, same data). FRED itself can't be scripted without a key: its CDN stalls any non-browser/non-curl User-Agent, and we don't spoof one.
- CPI-U has no data for out/2025 (US government shutdown). The updater fills gaps of up to 2 months by geometric interpolation and lists the affected months in the JSON's `estimated`; the page marks them. Results between published months are unaffected.
- The updater uses `node:https` instead of `fetch`: Node 26's fetch negotiates HTTP/2 and failed against FRED's CDN.
- Eurostat HICP: the old `prc_hicp_midx` stopped at 2025-12; `prc_hicp_minr` (ECOICOP v2, `coicop18=TOTAL`, `unit=I25`) is current.
- `src/lib/inflation.ts` and `src/lib/indices.ts` must stay free of JSON/data imports: `scripts/update-indices.ts` imports them under plain Node.

## Memory

Anything worth remembering about this project (conventions, decisions, gotchas) goes in this file, not in the agent's private memory, so it's versioned and visible to every agent and contributor.
