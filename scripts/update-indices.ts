// Atualiza data/indices/<slug>.json com a variação % mensal de cada índice.
// Fonte: Banco Central, SGS (espelha IBGE, FGV e Fipe).
// Uso: pnpm update:indices [slug...]   (Node >= 22.18 roda .ts nativamente)

import { readFile, writeFile } from "node:fs/promises";
import { indices, type IndexInfo } from "../src/lib/indices.ts";
import { currencies } from "../src/lib/inflation.ts";

// Antes do cruzeiro (nov/1942) a moeda era o réis; cortamos aí, como a calculadora do BCB.
const FLOOR = currencies[0].month;

type Raw = { data: string; valor: string };

function nextMonth(m: string): string {
  const [y, mm] = m.split("-").map(Number);
  return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
}

async function update(idx: IndexInfo): Promise<string> {
  const api = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${idx.sgs}/dados?formato=json`;
  const res = await fetch(api, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${idx.slug}: BCB SGS respondeu ${res.status}`);
  const raw = (await res.json()) as Raw[];

  const months: [string, number][] = raw
    .map(({ data, valor }): [string, number] => {
      const [, mm, yyyy] = data.split("/");
      const v = Number(valor);
      if (!mm || !yyyy || valor === "" || !Number.isFinite(v)) throw new Error(`${idx.slug}: linha inválida ${data} ${valor}`);
      return [`${yyyy}-${mm}`, v];
    })
    .filter(([m]) => m >= FLOOR);

  if (months.length === 0) throw new Error(`${idx.slug}: série vazia`);
  // A série precisa ser contígua: um buraco silencioso corromperia todo acumulado.
  for (let i = 1; i < months.length; i++) {
    if (months[i][0] !== nextMonth(months[i - 1][0])) {
      throw new Error(`${idx.slug}: buraco na série ${months[i - 1][0]} → ${months[i][0]}`);
    }
  }

  const out = new URL(`../data/indices/${idx.slug}.json`, import.meta.url);
  const previous = await readFile(out, "utf8").then(JSON.parse).catch(() => null);
  const prevLast: string | undefined = previous?.months?.at(-1)?.[0];

  // Uma linha por mês: diffs no git ficam legíveis (um mês novo = uma linha nova).
  const body = [
    "{",
    `  "slug": ${JSON.stringify(idx.slug)},`,
    `  "source": ${JSON.stringify(`Banco Central do Brasil, SGS ${idx.sgs} (${idx.name}/${idx.publisher}, variação mensal %)`)},`,
    `  "unit": "percent_month",`,
    `  "months": [`,
    months.map(([m, v]) => `    ["${m}", ${v}]`).join(",\n"),
    "  ]",
    "}",
    "",
  ].join("\n");
  await writeFile(out, body);

  const last = months.at(-1)![0];
  const note = !prevLast ? "novo" : prevLast === last ? "sem novidade" : `antes: ${prevLast}`;
  return `${idx.slug.padEnd(9)} ${months.length} meses, ${months[0][0]} → ${last} (${note})`;
}

const only = process.argv.slice(2);
const selected = only.length ? indices.filter((i) => only.includes(i.slug)) : indices;
if (only.length && selected.length !== only.length) throw new Error(`índice desconhecido em: ${only.join(", ")}`);

let failed = 0;
for (const idx of selected) {
  try {
    console.log(await update(idx));
  } catch (e) {
    failed++;
    console.error(String(e));
  }
}
if (failed) process.exit(1);
