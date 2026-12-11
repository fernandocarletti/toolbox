// Atualiza data/rates.json com as taxas de referência da renda fixa, todas do BCB SGS:
//   4389  CDI anualizado (base 252), % a.a.
//   1178  Selic over anualizada (base 252), % a.a.
//   432   meta da Selic (Copom), % a.a. — decide a regra da poupança
//   7811  TR mensal (período que começa no dia 1º), % a.m.
//   1     dólar (PTAX venda), R$
//   21619 euro (PTAX venda), R$
//   25471 taxa média de juros PF, aquisição de veículos (recursos livres), % a.m.
//   25464 taxa média de juros PF, crédito pessoal não consignado (recursos livres), % a.m.
//   25499 taxa média de juros PF, financiamento imobiliário (recursos direcionados, total), % a.m.
//   4391  CDI acumulado no mês, % a.m. — média dos últimos 10 anos (juros compostos)
//   196   poupança, rentabilidade do mês (aniversário no dia 1º, regra desde 2012), % a.m. — idem
// e o IPCA acumulado em 12 meses e a média anual dos últimos 10 anos, calculados de
// data/indices/ipca.json, e a média de 10 anos do INCC-M (data/indices/incc-m.json; reajuste
// do consórcio de imóvel). Rode update:indices antes.
// São só valores padrão da calculadora: a pessoa pode trocar qualquer um.
// Uso: pnpm update:rates

import { readFile, writeFile } from "node:fs/promises";
import https from "node:https";

// node:https (HTTP/1.1) em vez de fetch, como em update-indices.ts.
function getJson<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { accept: "application/json", "user-agent": "toolbox-data-updater" }, timeout: 60_000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`${url} respondeu ${res.statusCode}`));
        return;
      }
      res.setEncoding("utf8");
      let body = "";
      res.on("data", (c: string) => (body += c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body) as T);
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on("timeout", () => req.destroy(new Error(`${url}: tempo esgotado`)));
    req.on("error", reject);
  });
}

type Point = { data: string; valor: string };
const iso = (br: string) => br.split("/").reverse().join("-"); // dd/mm/aaaa → aaaa-mm-dd

async function last(code: number, n: number): Promise<{ date: string; value: number }[]> {
  const rows = await getJson<Point[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados/ultimos/${n}?formato=json`);
  // a API nem sempre devolve em ordem: ordena, e descarta datas futuras
  const today = new Date().toISOString().slice(0, 10);
  return rows
    .map((r) => ({ date: iso(r.data), value: Number(r.valor) }))
    .filter((r) => Number.isFinite(r.value) && r.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

const latest = async (code: number) => {
  const rows = await last(code, 10);
  const r = rows.at(-1);
  if (!r) throw new Error(`série ${code} sem dados`);
  return r;
};

const br = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/"); // → dd/mm/aaaa

/**
 * Último valor até hoje de uma série diária que já traz datas futuras. A meta da Selic (432) é
 * publicada dia a dia até a reunião seguinte do Copom: logo depois de uma reunião, "últimos 10"
 * são todos de dias que ainda não chegaram, e por isso ela é pedida por intervalo de datas.
 */
const latestUntilToday = async (code: number) => {
  const now = new Date();
  const from = new Date(now.getTime() - 30 * 86_400_000);
  const raw = await getJson<Point[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${br(from)}&dataFinal=${br(now)}`);
  const today = now.toISOString().slice(0, 10);
  const r = raw
    .map((x) => ({ date: iso(x.data), value: Number(x.valor) }))
    .filter((x) => Number.isFinite(x.value) && x.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  if (!r) throw new Error(`série ${code} sem dados`);
  return r;
};

/**
 * Média anual composta dos últimos 120 meses completos de uma série mensal em % a.m. (o mês
 * corrente fica de fora: o CDI dele ainda está acumulando).
 */
async function avg10(code: number) {
  const now = new Date();
  const thisMonth = now.toISOString().slice(0, 7);
  // "últimos N" só aceita até 20 valores: pede os últimos 11 anos por data
  const from = `01/01/${now.getFullYear() - 11}`;
  const to = `31/12/${now.getFullYear()}`;
  const raw = await getJson<Point[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${from}&dataFinal=${to}`);
  const rows = raw
    .map((r) => ({ date: iso(r.data), value: Number(r.valor) }))
    .filter((r) => Number.isFinite(r.value) && r.date.slice(0, 7) < thisMonth)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-120);
  if (rows.length < 120) throw new Error(`série ${code}: menos de 120 meses`);
  const factor = rows.reduce((f, r) => f * (1 + r.value / 100), 1);
  return { from: rows[0].date.slice(0, 7), until: rows.at(-1)!.date.slice(0, 7), rate: Math.round((Math.pow(factor, 1 / 10) - 1) * 10000) / 100 };
}

/** Série mensal inteira desde `from` (dd/mm/aaaa), como [["AAAA-MM", valor], …]. */
async function monthly(code: number, from: string): Promise<[string, number][]> {
  const raw = await getJson<Point[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${from}&dataFinal=31/12/2099`);
  return raw
    .map((r) => [iso(r.data).slice(0, 7), Number(r.valor)] as [string, number])
    .filter(([, v]) => Number.isFinite(v))
    .sort((a, b) => a[0].localeCompare(b[0]));
}

const [cdi, selicOver, selicTarget, trRows, usd, eur, vehicle, personal, property, cdiAvg10, savingsAvg10, vehicleHistory, propertyHistory] = await Promise.all([
  latest(4389),
  latest(1178),
  latestUntilToday(432),
  last(7811, 12),
  latest(1),
  latest(21619),
  latest(25471),
  latest(25464),
  latest(25499),
  avg10(4391),
  avg10(196),
  // histórico mensal das taxas de financiamento (consórcio com adesão no passado)
  monthly(25471, "01/03/2011"),
  monthly(25499, "01/03/2011"),
]);
if (trRows.length < 12) throw new Error("TR: menos de 12 meses");

const ipca = JSON.parse(await readFile("data/indices/ipca.json", "utf8")) as { months: [string, number][] };
const last12 = ipca.months.slice(-12);
const ipca12 = (last12.reduce((f, [, p]) => f * (1 + p / 100), 1) - 1) * 100;
// média dos últimos 10 anos (120 meses), composta: padrão para projetar o IPCA em prazos longos
const last120 = ipca.months.slice(-120);
const ipca10 = (Math.pow(last120.reduce((f, [, p]) => f * (1 + p / 100), 1), 1 / 10) - 1) * 100;
const incc = JSON.parse(await readFile("data/indices/incc-m.json", "utf8")) as { months: [string, number][] };
const incc120 = incc.months.slice(-120);
const incc10 = (Math.pow(incc120.reduce((f, [, p]) => f * (1 + p / 100), 1), 1 / 10) - 1) * 100;

const out = {
  source: "BCB SGS: 4389 (CDI), 1178 (Selic over), 432 (Selic target), 7811 (TR), 1 (USD PTAX), 21619 (EUR PTAX), 25471 (PF vehicle loans, % a.m.), 25464 (PF non-payroll personal loans, % a.m.), 25499 (PF real-estate financing, total, % a.m.), 4391 (CDI per month, 10-year average), 196 (poupança per month, 10-year average); IPCA and INCC-M from data/indices",
  cdi: { date: cdi.date, rate: cdi.value },
  selicOver: { date: selicOver.date, rate: selicOver.value },
  selicTarget: { date: selicTarget.date, rate: selicTarget.value },
  tr: { months: trRows.map((r) => [r.date.slice(0, 7), r.value]) },
  ipca12: { until: last12.at(-1)![0], rate: Math.round(ipca12 * 100) / 100 },
  usd: { date: usd.date, rate: usd.value },
  eur: { date: eur.date, rate: eur.value },
  // taxas médias mensais de novas operações com recursos livres, pessoa física (% a.m.; o mês sai com 1–2 meses de atraso)
  loans: {
    vehicle: { date: vehicle.date, rate: vehicle.value },
    personal: { date: personal.date, rate: personal.value },
    property: { date: property.date, rate: property.value },
  },
  // as mesmas taxas mês a mês desde 2011 (% a.m.), para comparar com o financiamento na data da adesão
  loanHistory: { vehicle: vehicleHistory, property: propertyHistory },
  ipcaAvg10: { from: last120[0][0], until: last120.at(-1)![0], rate: Math.round(ipca10 * 100) / 100 },
  inccAvg10: { from: incc120[0][0], until: incc120.at(-1)![0], rate: Math.round(incc10 * 100) / 100 },
  // médias anuais compostas dos últimos 10 anos (padrão dos juros compostos, como o IPCA médio)
  cdiAvg10,
  savingsAvg10,
};
await writeFile("data/rates.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(`rates: CDI ${cdi.value}% (${cdi.date}), Selic meta ${selicTarget.value}%, IPCA 12m ${out.ipca12.rate}%, média 10 anos ${out.ipcaAvg10.rate}% até ${out.ipca12.until}`);
