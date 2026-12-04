# toolbox

Small, fast, ad-free tools that run entirely in the browser. Live at
**toolbox.carletti.dev**.

There's no server and no runtime API calls. Everything a tool needs, data
included, lives in this repo and is bundled at build time.

## Stack

- [Astro](https://astro.build) static output: one page per tool, zero JS unless the tool needs it.
- TypeScript for tool logic in `src/lib/`, kept pure (no DOM) and unit-tested with Vitest.
- Cloudflare Worker (assets only) serves `dist/`. Workers Builds runs the build, so `dist/` is not committed.

## Layout

```
data/                  versioned datasets (e.g. ipca.json), one entry per line for clean diffs
scripts/update-*.ts    fetch/refresh a dataset (Node runs .ts natively)
src/lib/<tool>.ts      pure logic + <tool>.test.ts
src/pages/<tool>/      the tool's page (UI + small client script)
src/tools.ts           catalog shown on the home page
public/_headers        Cloudflare cache headers
```

## Commands

```bash
pnpm install
pnpm dev            # http://localhost:4321
pnpm test
pnpm build          # → dist/
pnpm update:ipca    # refresh data/ipca.json from BCB SGS 433
```

## Adding a tool

1. Logic in `src/lib/<slug>.ts` with tests next to it.
2. Page in `src/pages/<slug>/index.astro` using `layouts/Base.astro`.
3. Entry in `src/tools.ts`.
4. If it needs data: a JSON file in `data/` and a `scripts/update-<name>.ts` to refresh it.

## Data

| Dataset | Source | Refresh |
|---|---|---|
| `data/ipca.json` | BCB SGS 433 (IPCA monthly %, IBGE) | `.github/workflows/update-ipca.yml`, daily from the 9th to the 15th of each month; commits only when something changed |

## Deploy (one-time setup)

Cloudflare → Workers & Pages → Create → Import a repository → `fernandocarletti/toolbox`:

- Build command: `pnpm build`
- Deploy command: `npx wrangler deploy`
- Custom domain: `toolbox.carletti.dev`

Every push to `main` deploys.
