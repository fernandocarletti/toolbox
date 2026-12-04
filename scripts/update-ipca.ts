// Atualiza data/ipca.json com a série mensal do IPCA (variação % no mês).
// Fonte: Banco Central, SGS série 433 (espelha a divulgação do IBGE).
// Uso: pnpm update:ipca   (Node >= 22.18 roda .ts nativamente)

import { readFile, writeFile } from "node:fs/promises";

const SERIES = 433;
const API = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${SERIES}/dados?formato=json`;
const OUT = new URL("../data/ipca.json", import.meta.url);

type Raw = { data: string; valor: string };

const res = await fetch(API, { headers: { accept: "application/json" } });
if (!res.ok) throw new Error(`BCB SGS respondeu ${res.status}`);
const raw = (await res.json()) as Raw[];

const months: [string, number][] = raw.map(({ data, valor }) => {
  const [, mm, yyyy] = data.split("/");
  const v = Number(valor);
  if (!mm || !yyyy || !Number.isFinite(v)) throw new Error(`linha inválida: ${data} ${valor}`);
  return [`${yyyy}-${mm}`, v];
});

// A série precisa ser contígua: um buraco silencioso corromperia todo acumulado.
for (let i = 1; i < months.length; i++) {
  const [py, pm] = months[i - 1][0].split("-").map(Number);
  const expected = pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, "0")}`;
  if (months[i][0] !== expected) throw new Error(`buraco na série: ${months[i - 1][0]} → ${months[i][0]}`);
}

const previous = await readFile(OUT, "utf8").then(JSON.parse).catch(() => null);
const prevLast = previous?.months?.at(-1)?.[0];

// Uma linha por mês: diffs no git ficam legíveis (um mês novo = uma linha nova).
const body = [
  "{",
  `  "source": "Banco Central do Brasil, SGS ${SERIES} (IPCA, variação mensal %)",`,
  `  "url": "https://www3.bcb.gov.br/sgspub/consultarvalores/telaCvsSelecionarSeries.paint",`,
  `  "unit": "percent_month",`,
  `  "months": [`,
  months.map(([m, v]) => `    ["${m}", ${v}]`).join(",\n"),
  "  ]",
  "}",
  "",
].join("\n");

await writeFile(OUT, body);
const last = months.at(-1)![0];
console.log(`ipca: ${months.length} meses, ${months[0][0]} → ${last}` + (prevLast && prevLast !== last ? ` (antes: ${prevLast})` : prevLast ? " (sem novidade)" : ""));
