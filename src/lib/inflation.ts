// Correção monetária por um índice de inflação — lógica pura, sem DOM e sem
// imports de dados (testada em inflation.test.ts; também usada por scripts/).
//
// Duas convenções para contar o período de A até B (ver Convention em indices.ts):
// - "inclusive" (Calculadora do Cidadão do BCB, índices brasileiros): aplica as
//   variações de TODOS os meses entre A e B, inclusive os dois.
//   Ex.: IPCA jan/2020 → dez/2020 = IPCA cheio de 2020 (4,52%).
// - "level" (calculadora do BLS, CPI-U e HICP): índice de B ÷ índice de A, ou seja,
//   aplica os meses depois de A até B. Ex.: CPI-U dez/2019 → dez/2020 = 1,4%.

import { currencyInfo, type Convention, type CurrencyCode } from "./indices.ts";

export type Month = string; // "AAAA-MM"
export type Series = readonly (readonly [Month, number])[];

export interface Currency {
  code: string;
  /** Chave do nome no dicionário ("curname.real", "currency.USD"…). */
  name: string;
  /** Data oficial da troca (pode cair no meio do mês). */
  since: string; // "AAAA-MM-DD"
  /** Primeiro mês cujo dia 1º já estava nesta moeda (regra usada nos cálculos). */
  month: Month;
  /** Quantas unidades da moeda anterior valem 1 desta. */
  divisor: number;
}

// Padrões monetários desde o cruzeiro (1942). Convenção: a moeda de um mês é a vigente no dia 1º.
// Assim fev/1986 (cruzado a partir de 28/02) conta como Cr$ e jan/1989 (cruzado novo
// a partir de 16/01) como Cz$.
export const currencies: readonly Currency[] = [
  { code: "Cr$", name: "curname.cruzeiro", since: "1942-11-01", month: "1942-11", divisor: 1000 }, // réis → Cr$
  { code: "NCr$", name: "curname.cruzeiro-novo", since: "1967-02-13", month: "1967-03", divisor: 1000 },
  { code: "Cr$", name: "curname.cruzeiro", since: "1970-05-15", month: "1970-06", divisor: 1 },
  { code: "Cz$", name: "curname.cruzado", since: "1986-02-28", month: "1986-03", divisor: 1000 },
  { code: "NCz$", name: "curname.cruzado-novo", since: "1989-01-16", month: "1989-02", divisor: 1000 },
  { code: "Cr$", name: "curname.cruzeiro", since: "1990-03-16", month: "1990-04", divisor: 1 },
  { code: "CR$", name: "curname.cruzeiro-real", since: "1993-08-01", month: "1993-08", divisor: 1000 },
  { code: "R$", name: "curname.real", since: "1994-07-01", month: "1994-07", divisor: 2750 },
];

// Peso mexicano: o "nuevo peso" (N$) cortou três zeros em 1/1/1993; em 1/1/1996 voltou a
// se chamar só "peso" (1:1). Os nomes antigos ganham "(antigo)" para não confundir.
export const mxnCurrencies: readonly Currency[] = [
  { code: "$", name: "curname.peso-old", since: "1905-01-01", month: "1905-01", divisor: 1 },
  { code: "N$", name: "curname.nuevo-peso", since: "1993-01-01", month: "1993-01", divisor: 1000 },
  { code: "MX$", name: "curname.peso-mx", since: "1996-01-01", month: "1996-01", divisor: 1 },
];

/** Moedas com trocas de padrão monetário no período das séries; as outras são fixas. */
export const currencyHistory: Partial<Record<CurrencyCode, readonly Currency[]>> = {
  BRL: currencies,
  MXN: mxnCurrencies,
};

/** Moeda vigente no dia 1º do mês (real e antecessoras por padrão). */
export function currencyAt(m: Month, code: CurrencyCode = "BRL"): Currency {
  const list = currencyHistory[code] ?? [fixedCurrency(code)];
  let c = list[0];
  for (const x of list) if (x.month <= m) c = x;
  return c;
}

/** Trocas de moeda aplicadas ao levar um valor do mês `from` ao mês `to` (from < troca ≤ to). */
export function reformsBetween(from: Month, to: Month, code: CurrencyCode = "BRL"): Currency[] {
  return (currencyHistory[code] ?? []).filter((c) => c.month > from && c.month <= to);
}

/** Moeda fixa (US$, €): sem trocas de padrão monetário no período coberto. */
function fixedCurrency(code: CurrencyCode): Currency {
  const c = currencyInfo[code];
  return { code: c.code, name: c.nameKey, since: "", month: "", divisor: 1 };
}

export function prevMonth(m: Month): Month {
  const [y, mm] = m.split("-").map(Number);
  return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, "0")}`;
}

export interface Options {
  convention?: Convention; // padrão: "inclusive"
  currency?: CurrencyCode; // padrão: "BRL"; trocas de moeda só para quem tem histórico (BRL, MXN)
}

export interface Row {
  month: Month;
  rate: number; // % no mês
  factor: number; // fator acumulado do índice desde o início até este mês (inclusive)
  currency: Currency; // moeda vigente no mês
  value: number; // valor corrigido até este mês, já convertido para `currency`
}

export interface Correction {
  from: Month;
  to: Month;
  value: number;
  fromCurrency: Currency;
  toCurrency: Currency;
  /** Valor corrigido na moeda de `to` (já com as trocas de moeda aplicadas). */
  corrected: number;
  /** Fator do índice, sem conversão de moeda. */
  factor: number;
  percent: number;
  /** Produto dos divisores das trocas de moeda no período. */
  divisor: number;
  reforms: Currency[];
  months: number;
  rows: Row[];
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonth(s: string): s is Month {
  return MONTH_RE.test(s);
}

/** Erro com código (a interface traduz): invalidValue, invalidMonth, fromAfterTo, seriesStarts, lastPublished. */
// Campos declarados à parte (sem "public" no construtor): este arquivo roda direto no Node
// (scripts/update-indices.ts), que só remove tipos e não aceita parameter properties.
export type InflationErrorCode = "invalidValue" | "invalidMonth" | "fromAfterTo" | "seriesStarts" | "lastPublished";
export class InflationError extends Error {
  code: InflationErrorCode;
  params: Record<string, string>;
  constructor(code: InflationErrorCode, params: Record<string, string> = {}) {
    super(code);
    this.code = code;
    this.params = params;
  }
}

export function correct(value: number, from: Month, to: Month, s: Series, opts: Options = {}): Correction {
  const level = opts.convention === "level";
  const code = opts.currency ?? "BRL";
  const hasHistory = code in currencyHistory;
  if (!Number.isFinite(value)) throw new InflationError("invalidValue");
  if (!isMonth(from) || !isMonth(to)) throw new InflationError("invalidMonth");
  if (from > to) throw new InflationError("fromAfterTo");

  // Na convenção "level" o mês A é só a base: o primeiro mês aceito é o anterior ao
  // primeiro da série de variações (é o primeiro número-índice publicado).
  const first = level ? prevMonth(s[0][0]) : s[0][0];
  const last = s[s.length - 1][0];
  if (from < first) throw new InflationError("seriesStarts", { month: first });
  if (to > last) throw new InflationError("lastPublished", { month: last });

  // "level": os meses depois de A; "inclusive": a partir de A. Com A = B em "level", nenhum.
  const start = s.findIndex(([m]) => (level ? m > from : m === from));
  const end = s.findIndex(([m]) => m === to);

  const at = (m: Month) => currencyAt(m, code);
  const rows: Row[] = [];
  let factor = 1;
  let divisor = 1;
  for (let i = Math.max(start, 0); start >= 0 && i <= end; i++) {
    const [month, rate] = s[i];
    factor *= 1 + rate / 100;
    const currency = at(month);
    if (hasHistory && month > from && currency.month === month) divisor *= currency.divisor;
    rows.push({ month, rate, factor, currency, value: (value * factor) / divisor });
  }

  return {
    from,
    to,
    value,
    fromCurrency: at(from),
    toCurrency: at(to),
    corrected: (value * factor) / divisor,
    factor,
    percent: (factor - 1) * 100,
    divisor,
    reforms: reformsBetween(from, to, code),
    months: rows.length,
    rows,
  };
}

/**
 * Lê um valor digitado em qualquer formato comum: "1.234,56", "1,234.56", "1234,5",
 * "R$ 1.234", "US$ 10", "€ 5,50". Com os dois separadores, o último é o decimal. Com um
 * só, ele é milhar se agrupar de 3 em 3 e não for o separador decimal do idioma
 * (`decimal`: "," em português, "." em inglês e espanhol).
 */
export function parseAmount(input: string, decimal: "," | "." = ","): number {
  const s = input.replace(/[^\d.,-]/g, "");
  if (!s || !/\d/.test(s)) return NaN;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let dec: string | null = null;
  if (lastDot >= 0 && lastComma >= 0) dec = lastDot > lastComma ? "." : ",";
  else {
    const sep = lastDot >= 0 ? "." : lastComma >= 0 ? "," : null;
    if (sep) {
      const grouped = new RegExp(`^-?\\d{1,3}(\\${sep}\\d{3})+$`).test(s);
      const once = s.split(sep).length === 2;
      if (grouped && sep !== decimal) dec = null; // separador de milhar
      else if (once) dec = sep;
      else if (!grouped) return NaN; // ex.: "1.2.3"
    }
  }
  const thousands = dec === "." ? "," : dec === "," ? "." : /[.,]/g;
  const normalized = s.replace(typeof thousands === "string" ? new RegExp(`\\${thousands}`, "g") : thousands, "").replace(dec ?? "", dec ? "." : "");
  return /^-?\d*\.?\d+$/.test(normalized) ? Number(normalized) : NaN;
}

/** Totais por ano dentro de uma correção (para a tabela agrupada). */
export function byYear(rows: Row[]): { year: string; percent: number; rows: Row[] }[] {
  const out: { year: string; percent: number; rows: Row[] }[] = [];
  for (const r of rows) {
    const year = r.month.slice(0, 4);
    let g = out.at(-1);
    if (!g || g.year !== year) out.push((g = { year, percent: 0, rows: [] }));
    g.rows.push(r);
  }
  for (const g of out) g.percent = (g.rows.reduce((f, r) => f * (1 + r.rate / 100), 1) - 1) * 100;
  return out;
}

/** Números recentes de uma série (para a página de cada índice): último mês, no ano e em 12 meses (%). */
export interface RecentStats {
  last: Month;
  lastRate: number;
  /** Acumulado de janeiro até o último mês publicado, no ano dele. */
  ytd: number;
  /** Acumulado dos 12 últimos meses publicados (null se a série tiver menos de 12). */
  y12: number | null;
}

export function recentStats(series: Series): RecentStats {
  const [last, lastRate] = series[series.length - 1];
  const acc = (rows: readonly (readonly [Month, number])[]) => (rows.reduce((f, [, r]) => f * (1 + r / 100), 1) - 1) * 100;
  const year = last.slice(0, 4);
  return {
    last,
    lastRate,
    ytd: acc(series.filter(([m]) => m.startsWith(year))),
    y12: series.length >= 12 ? acc(series.slice(-12)) : null,
  };
}
