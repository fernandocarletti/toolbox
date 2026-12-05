// Resumo de uso a partir do Workers Analytics Engine (dataset toolbox_events, gravado pelo
// src/worker.ts). Precisa de CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_STATS_TOKEN (token só leitura,
// permissão "Account Analytics: Read") no .env.
//
//   pnpm stats            últimos 7 dias
//   pnpm stats 30         últimos 30 dias (os dados ficam guardados por 3 meses)
//
// Contagens usam SUM(_sample_interval): com muito volume o Analytics Engine amostra.

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_STATS_TOKEN;
if (!account || !token) {
  console.error("Faltam CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_STATS_TOKEN no .env (token com Account Analytics: Read).");
  process.exit(1);
}
const days = Math.max(1, Math.min(90, Number(process.argv[2] ?? 7) || 7));
const since = `timestamp > NOW() - INTERVAL '${days}' DAY`;

type Row = Record<string, string | number>;
async function sql(query: string): Promise<Row[]> {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: `${query} FORMAT JSON`,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  return (JSON.parse(text) as { data: Row[] }).data;
}

function table(title: string, rows: Row[], cols: string[]) {
  console.log(`\n${title}`);
  if (!rows.length) return console.log("  (nada)");
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? "").length)));
  const line = (vals: string[]) => "  " + vals.map((v, i) => (i ? v.padStart(w[i]) : v.padEnd(w[i]))).join("  ");
  console.log(line(cols));
  for (const r of rows) console.log(line(cols.map((c) => String(r[c] ?? ""))));
}

const n = "SUM(_sample_interval)";
const tools = await sql(`
  SELECT blob2 AS tool,
    SUM(if(blob1 = 'view', _sample_interval, 0)) AS views,
    SUM(if(blob1 = 'use', _sample_interval, 0)) AS uses,
    SUM(if(blob1 = 'copy', _sample_interval, 0)) AS copies
  FROM toolbox_events WHERE ${since}
  GROUP BY tool ORDER BY views DESC`);
for (const r of tools) r["use %"] = Number(r.views) ? `${Math.round((Number(r.uses) / Number(r.views)) * 100)}%` : "";
table(`Ferramentas, últimos ${days} dias (use % = aberturas em que alguém mexeu)`, tools, ["tool", "views", "uses", "use %", "copies"]);

table(
  "Páginas por sub (conversores, datas)",
  await sql(`SELECT blob2 AS tool, blob3 AS sub, ${n} AS views FROM toolbox_events WHERE ${since} AND blob1 = 'view' AND blob3 != '' GROUP BY tool, sub ORDER BY views DESC LIMIT 20`),
  ["tool", "sub", "views"],
);
table(
  "Opções escolhidas",
  await sql(`SELECT blob2 AS tool, blob5 AS opt_key, blob6 AS opt_value, ${n} AS times FROM toolbox_events WHERE ${since} AND blob1 = 'option' GROUP BY tool, opt_key, opt_value ORDER BY times DESC LIMIT 25`),
  ["tool", "opt_key", "opt_value", "times"],
);
table(
  "De onde vêm (fonte conhecida, ou other = outro site)",
  await sql(`SELECT blob5 AS ref, ${n} AS views FROM toolbox_events WHERE ${since} AND blob1 = 'view' AND blob5 != '' GROUP BY ref ORDER BY views DESC LIMIT 15`),
  ["ref", "views"],
);
table(
  "Idioma, país e aparelho (aberturas; país e aparelho só são gravados no view)",
  await sql(`SELECT blob4 AS lang, blob7 AS country, blob8 AS device, ${n} AS views FROM toolbox_events WHERE ${since} AND blob1 = 'view' GROUP BY lang, country, device ORDER BY views DESC LIMIT 20`),
  ["lang", "country", "device", "views"],
);
table(
  "Outros (idioma trocado, busca Ctrl/Cmd+K)",
  await sql(`SELECT blob1 AS event, blob5 AS detail, ${n} AS times FROM toolbox_events WHERE ${since} AND blob1 IN ('lang', 'palette') GROUP BY event, detail ORDER BY times DESC`),
  ["event", "detail", "times"],
);
