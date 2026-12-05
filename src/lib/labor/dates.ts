// Contagem de tempo das verbas trabalhistas, em datas ISO (AAAA-MM-DD) sem fuso: só o calendário.
// Sem DOM.

export interface Ymd {
  y: number;
  m: number; // 1–12
  d: number;
}

export function parseIso(s: string): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const v = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  if (v.m < 1 || v.m > 12 || v.d < 1 || v.d > daysInMonth(v.y, v.m)) return null;
  return v;
}

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const toDays = (v: Ymd) => Date.UTC(v.y, v.m - 1, v.d) / 86_400_000;
const fromDays = (n: number): Ymd => {
  const d = new Date(n * 86_400_000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
export const iso = (v: Ymd) => `${v.y}-${String(v.m).padStart(2, "0")}-${String(v.d).padStart(2, "0")}`;
export const addDays = (v: Ymd, n: number): Ymd => fromDays(toDays(v) + n);
/** Dias corridos de a até b, contando os dois. */
export const daysInclusive = (a: Ymd, b: Ymd) => toDays(b) - toDays(a) + 1;
export const cmp = (a: Ymd, b: Ymd) => toDays(a) - toDays(b);

/** a + n meses, no mesmo dia (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(v: Ymd, n: number): Ymd {
  const total = v.y * 12 + (v.m - 1) + n;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return { y, m, d: Math.min(v.d, daysInMonth(y, m)) };
}

/** Anos completos de serviço entre a admissão e o fim (o aniversário conta no próprio dia). */
export function fullYears(admission: Ymd, end: Ymd): number {
  let y = end.y - admission.y;
  if (end.m < admission.m || (end.m === admission.m && end.d < admission.d)) y--;
  return Math.max(0, y);
}

/**
 * Avos do 13º de um ano: um por mês do ano com 15 dias ou mais trabalhados (Lei 4.090/1962
 * art. 1º §2º), entre a admissão e o fim (contando os dois).
 */
export function thirteenthMonthsIn(year: number, admission: Ymd, end: Ymd): number {
  let n = 0;
  for (let m = 1; m <= 12; m++) {
    const first = year === admission.y && m === admission.m ? admission.d : 1;
    const last = year === end.y && m === end.m ? end.d : daysInMonth(year, m);
    const before = year < admission.y || (year === admission.y && m < admission.m);
    const after = year > end.y || (year === end.y && m > end.m);
    if (!before && !after && last - first + 1 >= 15) n++;
  }
  return n;
}

/**
 * Avos do 13º devidos na saída: os do ano do último dia trabalhado e, se o aviso indenizado
 * projetar o contrato para o ano seguinte, os desse ano também.
 */
export function thirteenthMonths(admission: Ymd, workEnd: Ymd, projectedEnd: Ymd = workEnd): number {
  let n = 0;
  for (let y = workEnd.y; y <= projectedEnd.y; y++) n += thirteenthMonthsIn(y, admission, projectedEnd);
  return n;
}

/**
 * Avos de férias proporcionais: meses desde o início do período aquisitivo em que estava o último
 * dia trabalhado (o último aniversário da admissão) até o fim projetado, mais um se a fração
 * final tiver 15 dias ou mais (CLT art. 146 parágrafo único). Passa de 12 quando a projeção do
 * aviso completa o período: os 12 primeiros avos são esse período inteiro.
 */
export function vacationMonths(admission: Ymd, workEnd: Ymd, projectedEnd: Ymd = workEnd): number {
  const start = addMonths(admission, 12 * fullYears(admission, workEnd));
  let n = 0;
  while (cmp(addDays(addMonths(start, n + 1), -1), projectedEnd) <= 0) n++;
  const from = addMonths(start, n);
  if (cmp(from, projectedEnd) <= 0 && daysInclusive(from, projectedEnd) >= 15) n++;
  return n;
}

/** Meses de serviço entre a admissão e o fim: os completos, mais um se a fração final tiver 15 dias ou mais. */
export function serviceMonths(admission: Ymd, end: Ymd): number {
  if (cmp(end, admission) < 0) return 0;
  let n = 0;
  while (cmp(addDays(addMonths(admission, n + 1), -1), end) <= 0) n++;
  return daysInclusive(addMonths(admission, n), end) >= 15 ? n + 1 : n;
}
