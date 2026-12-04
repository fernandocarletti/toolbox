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
- `src/components/IndexPicker.astro` is a custom select-only combobox (WAI-ARIA APG pattern) because a native `<select>` can't show a description per option. It's a custom element with `.value` and a `change` event.
- Preview: `wrangler dev` (in `.claude/launch.json`) serves `dist/`, but stops finding it after `pnpm build` recreates the folder (404 everywhere). Restart the preview after each build.
- `src/lib/inflation.ts` and `src/lib/indices.ts` must stay free of JSON/data imports: `scripts/update-indices.ts` imports them under plain Node.

## Memory

Anything worth remembering about this project (conventions, decisions, gotchas) goes in this file, not in the agent's private memory, so it's versioned and visible to every agent and contributor.
