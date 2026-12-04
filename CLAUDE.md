# toolbox: agent notes

See README.md for layout and commands.

- UI copy is pt-BR. Code identifiers and README are English. Comments can be either.
- Everything runs client-side. Never add a runtime fetch to a third-party API; data goes in `data/` and is imported at build time.
- Tool logic stays in `src/lib/` with no DOM access and has Vitest tests. Pages only wire inputs to it.
- Run `pnpm test && pnpm build` before calling a change done.
- IPCA convention: correcting from A to B applies every month from A through B, both included (same as BCB's Calculadora do Cidadão).
- Currency: before jul/1994 amounts are converted at each currency reform (`currencies` in `src/lib/ipca.ts`). A month's currency is the one in effect on its 1st day.

## Memory

Anything worth remembering about this project (conventions, decisions, gotchas) goes in this file, not in the agent's private memory, so it's versioned and visible to every agent and contributor.
