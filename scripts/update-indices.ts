// Atualiza data/indices/<slug>.json com a variação % mensal de cada índice.
// Fontes: BCB SGS (Brasil, já em % mensal), BLS (CPI-U), Eurostat (HICP) e Banxico (INPC do
// México; OCDE se não houver BANXICO_TOKEN) — estes vêm como número-índice e são
// convertidos para % mensal aqui. O token pode ficar no .env (o script `update:indices`
// carrega com --env-file-if-exists) ou no ambiente (segredo no GitHub Actions).
// Uso: pnpm update:indices [slug...]   (Node >= 22.18 roda .ts nativamente)
//      pnpm update:indices cpi-u --levels cpi.csv
//        carga inicial a partir de um CSV "data,número-índice" (ex.: o fredgraph.csv
//        da série CPIAUCNS no FRED), para quando a API do BLS bater o limite diário.
//        Valores vazios (mês sem coleta) são estimados como na API.

import { readFile, writeFile } from "node:fs/promises";
import https from "node:https";
import { indices, type IndexInfo, type Source } from "../src/lib/indices.ts";
import { currencies } from "../src/lib/inflation.ts";

// Antes do cruzeiro (nov/1942) a moeda era o réis; cortamos aí as séries brasileiras,
// como a calculadora do BCB.
const FLOOR = currencies[0].month;

type Months = [string, number][];
/** Série + meses cuja variação foi estimada (ex.: mês sem coleta na fonte). */
type Fetched = { months: Months; estimated: string[]; /** fonte real, se diferente da registrada */ via?: Source };

function nextMonth(m: string): string {
  const [y, mm] = m.split("-").map(Number);
  return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
}

// node:https (HTTP/1.1) em vez de fetch: o fetch do Node 26 negocia HTTP/2, que já
// falhou com servidores atrás de CDN. Faz POST quando `post` vem preenchido.
function getText(url: string, accept: string, redirects = 3, post?: string, extra: Record<string, string> = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string | number> = { accept, "user-agent": "toolbox-data-updater", ...extra };
    if (post) Object.assign(headers, { "content-type": "application/json", "content-length": Buffer.byteLength(post) });
    const req = https.request(url, { method: post ? "POST" : "GET", headers, timeout: 60_000 }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location && redirects > 0) {
        res.resume();
        resolve(getText(new URL(res.headers.location, url).toString(), accept, redirects - 1, post, extra));
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`${url} respondeu ${status}`));
        return;
      }
      res.setEncoding("utf8");
      let body = "";
      res.on("data", (c: string) => (body += c));
      res.on("end", () => resolve(body));
    });
    req.on("timeout", () => req.destroy(new Error(`${url}: tempo esgotado`)));
    req.on("error", reject);
    req.end(post);
  });
}

const get = async (url: string, accept: string, post?: string) => {
  const text = await getText(url, accept, 3, post);
  return { text: async () => text, json: async () => JSON.parse(text) as unknown };
};

const MAX_GAP = 2; // meses faltando seguidos que ainda aceitamos estimar

/**
 * Número-índice → variação % mensal (6 casas: erro desprezível mesmo em séries de 100+ anos).
 * Um mês sem número-índice (ex.: CPI-U de out/2025, sem coleta na paralisação do governo
 * dos EUA) é preenchido por interpolação geométrica: a variação entre os vizinhos é
 * dividida igualmente. As variações que dependem do mês estimado ficam em `estimated`.
 * O acumulado entre meses conhecidos não muda.
 */
function levelsToRates(levels: Months): Fetched {
  const months: Months = [];
  const estimated: string[] = [];
  for (let i = 1; i < levels.length; i++) {
    const [prevM, prevV] = levels[i - 1];
    const [m, v] = levels[i];
    const gap: string[] = [];
    for (let x = nextMonth(prevM); x !== m; x = nextMonth(x)) {
      gap.push(x);
      if (gap.length > MAX_GAP) throw new Error(`buraco grande demais no número-índice: ${prevM} → ${m}`);
    }
    const steps = gap.length + 1;
    const rate = Math.round((Math.pow(v / prevV, 1 / steps) - 1) * 1e8) / 1e6;
    for (const g of gap) months.push([g, rate]);
    months.push([m, rate]);
    if (gap.length) estimated.push(...gap, m);
  }
  return { months, estimated };
}

// SDMX-CSV da OCDE: cabeçalho com TIME_PERIOD e OBS_VALUE (outras colunas variam).
function parseSdmxCsv(csv: string): Months {
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  const cols = head.split(",");
  const iT = cols.indexOf("TIME_PERIOD");
  const iV = cols.indexOf("OBS_VALUE");
  if (iT < 0 || iV < 0) throw new Error("OCDE: CSV sem TIME_PERIOD/OBS_VALUE");
  const out: Months = [];
  for (const line of lines) {
    const f = line.split(",");
    const v = Number(f[iV]);
    if (!/^\d{4}-\d{2}$/.test(f[iT]) || !(v > 0)) throw new Error(`OCDE: linha inválida: ${line}`);
    out.push([f[iT], v]);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// `previous`: a série já gravada (ou null), para fontes que só baixam o trecho recente.
const fetchers: { [K in Source["kind"]]: (s: Extract<Source, { kind: K }>, previous: Fetched | null) => Promise<Fetched> } = {
  async sgs({ code }) {
    // período explícito: sem ele, o SGS respondeu 304 vazio (cache do lado deles) para a série
    // 189 (IGP-M) em dez/2026, mesmo sem cabeçalho condicional; com o período volta 200 completo
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=01/01/1900&dataFinal=31/12/2099`;
    const raw = (await (await get(url, "application/json")).json()) as {
      data: string;
      valor: string;
    }[];
    const months = raw.map(({ data, valor }): [string, number] => {
      const [, mm, yyyy] = data.split("/");
      const v = Number(valor);
      if (!mm || !yyyy || valor === "" || !Number.isFinite(v)) throw new Error(`linha inválida ${data} ${valor}`);
      return [`${yyyy}-${mm}`, v];
    });
    return { months, estimated: [] };
  },

  // API v1 do BLS: sem chave, até 10 anos por pedido e 25 pedidos por dia. A série
  // completa (desde 1913) só é baixada quando não há arquivo; depois, só os anos
  // recentes, emendados no que já existe. O CPI-U sem ajuste sazonal não é revisado
  // pelo BLS, então os meses antigos gravados continuam válidos.
  async bls({ series }, previous) {
    const now = new Date().getUTCFullYear();
    const from = previous?.months.length ? Number(previous.months.at(-1)![0].slice(0, 4)) - 1 : 1913;
    const levels: Months = [];
    for (let start = from; start <= now; start += 10) {
      const body = JSON.stringify({ seriesid: [series], startyear: String(start), endyear: String(Math.min(start + 9, now)) });
      const res = (await get("https://api.bls.gov/publicAPI/v1/timeseries/data/", "application/json", body).then((r) => r.json())) as {
        status: string;
        message: string[];
        Results?: { series: { data: { year: string; period: string; value: string }[] }[] };
      };
      if (res.status !== "REQUEST_SUCCEEDED") throw new Error(`BLS: ${res.status} ${res.message.join(" ")}`);
      for (const { year, period, value } of res.Results!.series[0].data) {
        if (!/^M(0[1-9]|1[0-2])$/.test(period)) continue; // M13 = média anual
        if (value === "-") continue; // sem coleta (ex.: out/2025); levelsToRates estima
        const v = Number(value);
        if (!(v > 0)) throw new Error(`BLS: valor inválido em ${year}-${period}: ${value}`);
        levels.push([`${year}-${period.slice(1)}`, v]);
      }
    }
    levels.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const fresh = levelsToRates(levels);
    if (!previous?.months.length) return fresh;
    // emenda: meses antigos do arquivo + meses recalculados do trecho baixado
    const cut = fresh.months[0][0];
    return {
      months: [...previous.months.filter(([m]) => m < cut), ...fresh.months],
      estimated: [...previous.estimated.filter((m) => m < cut), ...fresh.estimated],
    };
  },

  // API pública da OCDE (sem chave). Para o México: o INPC do INEGI, rebaseado a 2015=100.
  async oecd({ dataflow, key }) {
    const csv = await (await get(`https://sdmx.oecd.org/public/rest/data/${dataflow}/${key}`, "application/vnd.sdmx.data+csv; charset=utf-8")).text();
    return levelsToRates(parseSdmxCsv(csv));
  },

  async banxico({ series, fallback }) {
    const token = process.env.BANXICO_TOKEN?.trim();
    if (!token) {
      console.warn(`  (sem BANXICO_TOKEN: usando a OCDE para ${series})`);
      return { ...(await fetchers.oecd(fallback, null)), via: fallback };
    }
    const body = await getText(`https://www.banxico.org.mx/SieAPIRest/service/v1/series/${series}/datos`, "application/json", 3, undefined, {
      "Bmx-Token": token,
    });
    const d = JSON.parse(body) as { bmx?: { series?: { datos?: { fecha: string; dato: string }[] }[] } };
    const datos = d.bmx?.series?.[0]?.datos;
    if (!datos?.length) throw new Error(`Banxico: série ${series} sem dados`);
    const levels: Months = datos.map(({ fecha, dato }) => {
      const [dd, mm, yyyy] = fecha.split("/");
      const v = Number(dato);
      if (dd !== "01" || !mm || !yyyy || !(v > 0)) throw new Error(`Banxico: valor inválido em ${fecha}: ${dato}`);
      return [`${yyyy}-${mm}`, v];
    });
    return levelsToRates(levels.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  },

  async eurostat({ dataset, geo, unit }) {
    const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${dataset}?geo=${geo}&unit=${unit}&coicop18=TOTAL&freq=M&format=JSON&lang=EN`;
    const d = (await (await get(url, "application/json")).json()) as {
      value: Record<string, number>;
      dimension: { time: { category: { index: Record<string, number> } } };
    };
    // JSON-stat: as outras dimensões estão fixadas em 1 valor, então a posição = posição do mês.
    const time = Object.entries(d.dimension.time.category.index).sort((a, b) => a[1] - b[1]);
    const levels: Months = [];
    for (const [month, pos] of time) {
      const v = d.value[String(pos)];
      if (v === undefined) continue; // mês ainda sem dado (fim da série)
      if (!/^\d{4}-\d{2}$/.test(month) || !(v > 0)) throw new Error(`valor inválido em ${month}: ${v}`);
      levels.push([month, v]);
    }
    return levelsToRates(levels);
  },
};

function describe(idx: IndexInfo, s: Source = idx.source): string {
  const where =
    s.kind === "sgs"
      ? `Banco Central do Brasil, SGS ${s.code}`
      : s.kind === "bls"
        ? `BLS, série ${s.series}, convertida de número-índice`
        : s.kind === "oecd"
          ? `OCDE, ${s.dataflow} ${s.key}, convertida de número-índice`
          : s.kind === "banxico"
            ? `Banco de México (SIE), série ${s.series}, convertida de número-índice`
          : `Eurostat, ${s.dataset} geo=${s.geo} unit=${s.unit}, convertida de número-índice`;
  return `${where} (${idx.name}/${idx.publisher}, variação mensal %)`;
}

async function update(idx: IndexInfo): Promise<string> {
  const out = new URL(`../data/indices/${idx.slug}.json`, import.meta.url);
  const previous = await readFile(out, "utf8").then(JSON.parse).catch(() => null);
  const prevLast: string | undefined = previous?.months?.at(-1)?.[0];

  const fetcher = fetchers[idx.source.kind] as (s: Source, p: Fetched | null) => Promise<Fetched>;
  const prev: Fetched | null = previous ? { months: previous.months, estimated: previous.estimated ?? [] } : null;
  const fetched = levelsFile ? await fromLevelsCsv(levelsFile) : await fetcher(idx.source, prev);
  // o corte em nov/1942 é por causa das moedas brasileiras; não vale para US$/€
  const floor = idx.currency === "BRL" ? FLOOR : "";
  const months = fetched.months.filter(([m]) => m >= floor);
  const estimated = fetched.estimated.filter((m) => m >= floor);

  if (months.length === 0) throw new Error(`${idx.slug}: série vazia`);
  // A série precisa ser contígua: um buraco silencioso corromperia todo acumulado.
  for (let i = 1; i < months.length; i++) {
    if (months[i][0] !== nextMonth(months[i - 1][0])) {
      throw new Error(`${idx.slug}: buraco na série ${months[i - 1][0]} → ${months[i][0]}`);
    }
  }

  // uma resposta cortada não pode encolher a série gravada
  if (previous?.months?.length && (months[0][0] > previous.months[0][0] || months.at(-1)![0] < prevLast!)) {
    throw new Error(`${idx.slug}: a série nova (${months[0][0]} → ${months.at(-1)![0]}) é menor que a gravada (${previous.months[0][0]} → ${prevLast})`);
  }

  // Uma linha por mês: diffs no git ficam legíveis (um mês novo = uma linha nova).
  const body = [
    "{",
    `  "slug": ${JSON.stringify(idx.slug)},`,
    `  "source": ${JSON.stringify(describe(idx, fetched.via))},`,
    `  "unit": "percent_month",`,
    ...(estimated.length ? [`  "estimated": ${JSON.stringify(estimated)},`] : []),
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

const args = process.argv.slice(2);
const levelsAt = args.indexOf("--levels");
const levelsFile = levelsAt >= 0 ? args.splice(levelsAt, 2)[1] : undefined;
const only = args;
if (levelsFile && only.length !== 1) throw new Error("--levels exige exatamente um índice");

async function fromLevelsCsv(file: string): Promise<Fetched> {
  const levels: Months = [];
  for (const line of (await readFile(file, "utf8")).trim().split("\n").slice(1)) {
    const [date, value] = line.split(",");
    if (!/^\d{4}-\d{2}(-01)?$/.test(date)) throw new Error(`data inválida: ${line}`);
    if (value === undefined || value.trim() === "" || value.trim() === ".") continue; // sem coleta
    const v = Number(value);
    if (!(v > 0)) throw new Error(`valor inválido: ${line}`);
    levels.push([date.slice(0, 7), v]);
  }
  return levelsToRates(levels);
}
const selected = only.length ? indices.filter((i) => only.includes(i.slug)) : indices;
if (only.length && selected.length !== only.length) throw new Error(`índice desconhecido em: ${only.join(", ")}`);

let failed = 0;
for (const idx of selected) {
  try {
    console.log(await update(idx));
  } catch (e) {
    failed++;
    console.error(`${idx.slug}: ${e}`);
  }
}
if (failed) process.exit(1);
