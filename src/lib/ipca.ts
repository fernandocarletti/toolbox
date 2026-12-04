// Correção monetária pelo IPCA — lógica pura, sem DOM (testada em ipca.test.ts).
//
// Convenção (a mesma da Calculadora do Cidadão do BCB): corrigir de A até B
// aplica as variações de TODOS os meses entre A e B, inclusive os dois.
// Ex.: jan/2020 → dez/2020 = IPCA cheio de 2020 (4,52%).

import data from "../../data/ipca.json";

export type Month = string; // "AAAA-MM"
export type Series = readonly (readonly [Month, number])[];

export const series: Series = data.months as unknown as Series;
export const firstMonth: Month = series[0][0];
export const lastMonth: Month = series[series.length - 1][0];

/** Mês em que o Real entrou em circulação; antes disso os valores são de outras moedas. */
export const REAL_START: Month = "1994-07";

export interface Row {
  month: Month;
  rate: number; // % no mês
  factor: number; // fator acumulado desde o início até este mês (inclusive)
}

export interface Correction {
  from: Month;
  to: Month;
  value: number;
  corrected: number;
  factor: number;
  percent: number;
  months: number;
  rows: Row[];
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonth(s: string): s is Month {
  return MONTH_RE.test(s);
}

export class IpcaError extends Error {}

export function correct(value: number, from: Month, to: Month, s: Series = series): Correction {
  if (!Number.isFinite(value)) throw new IpcaError("Valor inválido.");
  if (!isMonth(from) || !isMonth(to)) throw new IpcaError("Mês inválido.");
  if (from > to) throw new IpcaError("O mês inicial deve ser anterior ou igual ao final.");

  const first = s[0][0];
  const last = s[s.length - 1][0];
  if (from < first) throw new IpcaError(`A série começa em ${formatMonth(first)}.`);
  if (to > last) throw new IpcaError(`Último IPCA divulgado: ${formatMonth(last)}.`);

  const start = s.findIndex(([m]) => m === from);
  const end = s.findIndex(([m]) => m === to);

  const rows: Row[] = [];
  let factor = 1;
  for (let i = start; i <= end; i++) {
    const [month, rate] = s[i];
    factor *= 1 + rate / 100;
    rows.push({ month, rate, factor });
  }

  return {
    from,
    to,
    value,
    corrected: value * factor,
    factor,
    percent: (factor - 1) * 100,
    months: rows.length,
    rows,
  };
}

/** Aceita "1.234,56", "1234,56", "1234.56", "R$ 1.234". */
export function parseAmount(input: string): number {
  let s = input.replace(/[R$\s]/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^-?\d*\.?\d+$/.test(s) ? Number(s) : NaN;
}

const MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function formatMonth(m: Month): string {
  const [y, mm] = m.split("-");
  return `${MONTHS_PT[Number(mm) - 1]}/${y}`;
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
