# toolbox

Small, fast, ad-free tools that run entirely in the browser, in English,
Portuguese (BR) and Spanish (MX). Live at **toolbox.carletti.dev**.

There's no server and no runtime API calls. Everything a tool needs, data
included, lives in this repo and is bundled at build time.

## Stack

- [Astro](https://astro.build) static output: one page per tool, zero JS unless the tool needs it.
- TypeScript for tool logic in `src/lib/`, kept pure (no DOM) and unit-tested with Vitest.
- Cloudflare Worker serves `dist/` as static assets. Its code (`src/worker.ts`) handles the `/e` route for anonymous usage counts (Workers Analytics Engine) and passes everything else to the assets. Workers Builds runs the build, so `dist/` is not committed.

## Layout

```
data/                  versioned datasets (e.g. indices/ipca.json), one entry per line for clean diffs
scripts/update-*.ts    fetch/refresh a dataset (Node runs .ts natively)
src/lib/<tool>.ts      pure logic + <tool>.test.ts
src/pages/<tool>/      the tool's page (UI + small client script)
src/lib/converters/    converters: registry (metadata), one module per converter, tests
src/lib/datetime/      time zones (Intl only), calendar + BR holidays, timestamp parsing, meeting grid
src/lib/mortgage/      Brazilian mortgage: SAC/PRICE schedule, MIP/DFI, TR, CET, extra payments and monthly budget (tested against real bank simulations in fixtures/)
src/lib/table-format.ts copy a table as tabs, fixed width, CSV or Markdown
src/lib/fixed-income.ts Brazilian fixed income: CDB, LCI/LCA, Tesouro, poupança net of IR/IOF/custody
src/lib/rent-or-buy.ts rent and invest vs buy with a mortgage, year by year
src/lib/payroll.ts     CLT take-home pay: INSS and IRRF tables per year, yearly package, employer cost
src/lib/sankey.ts      three-column Sankey layout (root → groups → leaves) and label spreading
src/lib/search.ts      tool/shortcut search shared by the home page and the Ctrl/Cmd+K palette
src/lib/net/           IPv4/CIDR maths, the VPC subnet allocator (per tier and zone, provider-reserved IPs) and the split/join tree
src/lib/cron/          cron and systemd OnCalendar: parse, describe, next runs, convert
src/lib/hash/          hashes (via @noble/hashes) and CRC32, HMAC, checksum matching
src/lib/uuid/          UUID v1–v8, nil, max (RFC 9562): generate, parse, inspect, format
src/lib/password/      passwords and passphrases (crypto.getRandomValues, exact entropy); word lists in data/wordlists/
src/lib/br-docs/       CPF and CNPJ (incl. alphanumeric): validate, format, generate test numbers
src/components/datetime/  the three date tools (timestamp, difference, time zones)
src/components/        shared UI: ToolHeader, Tabs, Picker (dropdown with descriptions), Icon (Tabler, inlined), Guide (how-it-works list)
src/styles/global.css  design tokens (light/dark, category colours) and shared classes
src/scripts/ui.ts      copy + toast, theme toggle, recently used tools
src/lib/analytics.ts   usage events: schema, closed lists and path/referrer helpers (browser and Worker)
src/lib/analytics-server.ts strict validation of /e and the stored row (Worker only)
src/scripts/track.ts   track(): sends a usage event to /e
src/worker.ts          the Worker: /e → Analytics Engine, everything else → static assets
src/i18n/              translations: core + one dictionary per area (en, pt, es)
src/tools.ts           catalog shown on the home page
public/_headers        Cloudflare cache headers
```

## Commands

```bash
pnpm install
pnpm dev            # http://localhost:4321
pnpm check          # types, including the pages' <script> blocks
pnpm test
pnpm build          # → dist/
pnpm update:indices # refresh data/indices/*.json from BCB SGS (or: pnpm update:indices ipca igp-m)
pnpm update:rates   # refresh data/rates.json (CDI, Selic, TR, IPCA 12 m) for the fixed-income defaults
pnpm stats [days]   # usage per tool from Analytics Engine (needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_STATS_TOKEN in .env)
pnpm og:images      # regenerate the 1200×630 share images in public/og/ (uses the system Chromium)
```

## Adding a tool

1. Logic in `src/lib/<slug>.ts` with tests next to it.
2. Page in `src/pages/<slug>/index.astro` using `layouts/Base.astro`.
3. Entry in `src/tools.ts`.
4. If it needs data: a JSON file in `data/` and a `scripts/update-<name>.ts` to refresh it.

## Data

| Dataset | Source | Refresh |
|---|---|---|
| `data/cities.json` | Curated list of cities (pt-BR name, country, IANA zone) for the time-zone tools | by hand |
| `data/indices/*.json` | Monthly %. Brazil from BCB SGS: IPCA, IPCA-15, INPC, IPCA-E (IBGE), IGP-M, IGP-DI, IGP-10, IPC-Brasil, INCC-DI, INCC-M (FGV), IPC-Fipe. US: CPI-U from the BLS public API (series CUUR0000SA0). Euro area: HICP from Eurostat (`prc_hicp_minr`). Mexico: INPC from Banxico SIE (series SP1, needs `BANXICO_TOKEN`; falls back to the OECD API without it). CPI-U and HICP come as index levels and are converted. Registry with sources: `src/lib/indices.ts` | `.github/workflows/update-indices.yml`, daily; commits only when something changed |

## Deploy (one-time setup)

Cloudflare → Workers & Pages → Create → Import a repository → `fernandocarletti/toolbox`:

- Build command: `pnpm build`
- Deploy command: `npx wrangler deploy`
- Custom domain: `toolbox.carletti.dev`

Every push to `main` deploys.

Usage counts: `wrangler.toml` binds the Analytics Engine dataset `toolbox_events` (created on the first write). For `pnpm stats`, create an API token with **Account → Account Analytics → Read** and put it in `.env` as `CLOUDFLARE_STATS_TOKEN`, with `CLOUDFLARE_ACCOUNT_ID`. Protect `/e` with a WAF rate-limiting rule (Security → WAF → Rate limiting rules: path equals `/e`, per IP, block).
