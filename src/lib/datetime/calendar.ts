// Datas de calendário (sem hora nem fuso): diferença, soma de dias/meses e dias úteis
// com os feriados nacionais do Brasil.

export interface YMD {
  y: number;
  m: number; // 1-12
  d: number;
}

export const ymd = (y: number, m: number, d: number): YMD => ({ y, m, d });

export function parseYMD(s: string): YMD | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const r = ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  return r.m >= 1 && r.m <= 12 && r.d >= 1 && r.d <= daysInMonth(r.y, r.m) ? r : null;
}

export const formatYMD = (x: YMD) => `${String(x.y).padStart(4, "0")}-${String(x.m).padStart(2, "0")}-${String(x.d).padStart(2, "0")}`;

export function daysInMonth(y: number, m: number): number {
  return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/** Dias desde 1970-01-01 (pode ser negativo). */
export function dayNumber(x: YMD): number {
  const t = new Date(Date.UTC(2000, x.m - 1, x.d));
  t.setUTCFullYear(x.y);
  return Math.round(t.getTime() / 86_400_000);
}

export function fromDayNumber(n: number): YMD {
  const t = new Date(n * 86_400_000);
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export const addDays = (x: YMD, n: number) => fromDayNumber(dayNumber(x) + n);
/** 0 = domingo … 6 = sábado. */
export const weekday = (x: YMD) => (((dayNumber(x) + 4) % 7) + 7) % 7;
export const compare = (a: YMD, b: YMD) => dayNumber(a) - dayNumber(b);

/** Soma meses; o dia é limitado ao fim do mês (31/jan + 1 mês = 28 ou 29/fev). */
export function addMonths(x: YMD, n: number): YMD {
  const total = x.y * 12 + (x.m - 1) + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12 + 1;
  return ymd(y, m, Math.min(x.d, daysInMonth(y, m)));
}

export interface CalendarDiff {
  sign: 1 | -1;
  years: number;
  months: number;
  days: number;
  totalDays: number;
}

/** Diferença em anos, meses e dias, coerente com addMonths (31/jan → 29/fev/2024 = 1 mês). */
export function calendarDiff(a: YMD, b: YMD): CalendarDiff {
  const sign = compare(b, a) < 0 ? -1 : 1;
  const [from, to] = sign === 1 ? [a, b] : [b, a];
  let months = (to.y - from.y) * 12 + (to.m - from.m);
  while (months > 0 && compare(addMonths(from, months), to) > 0) months--;
  const anchor = addMonths(from, months);
  return {
    sign,
    years: Math.floor(months / 12),
    months: months % 12,
    days: dayNumber(to) - dayNumber(anchor),
    totalDays: dayNumber(to) - dayNumber(from),
  };
}

// ---------------------------------------------------------------------------
// Feriados

/**
 * Calendários de dias úteis:
 * - "br": feriados nacionais do Brasil + Sexta-feira Santa (observada em todo o país);
 * - "br-bank": "br" + Carnaval (seg e ter) e Corpus Christi (calendário da ANBIMA);
 * - "mx": descanso obrigatório da Lei Federal do Trabalho (art. 74), México;
 * - "mx-bank": "mx" + Quinta e Sexta-feira Santa, 2/nov e 12/dez (calendário da CNBV);
 * - "us": feriados federais dos EUA (5 U.S.C. 6103), com a regra de observância;
 * - "weekdays": nenhum feriado, só tira sábados e domingos.
 * "national" e "bank" são os nomes antigos de "br" e "br-bank".
 */
export type HolidayCalendar = "br" | "br-bank" | "mx" | "mx-bank" | "us" | "weekdays" | "national" | "bank";
export const CALENDARS = ["br", "br-bank", "mx", "mx-bank", "us", "weekdays"] as const;

export interface Holiday {
  date: YMD;
  /** Chave do nome no dicionário ("holiday.<id>"). */
  id: string;
  /** Data em que o feriado é observado (EUA: sábado → sexta, domingo → segunda). */
  observed?: boolean;
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easter(y: number): YMD {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(y, month, day);
}

/** N-ésimo dia da semana do mês (n = -1: o último). wd: 0 = domingo … 6 = sábado. */
export function nthWeekday(y: number, m: number, wd: number, n: number): YMD {
  if (n > 0) {
    const first = weekday(ymd(y, m, 1));
    return ymd(y, m, 1 + ((wd - first + 7) % 7) + 7 * (n - 1));
  }
  const lastDay = daysInMonth(y, m);
  const last = weekday(ymd(y, m, lastDay));
  return ymd(y, m, lastDay - ((last - wd + 7) % 7));
}

// Brasil: feriados nacionais fixos (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023).
const BR_FIXED: { m: number; d: number; id: string; since?: number }[] = [
  { m: 1, d: 1, id: "br.newYear" },
  { m: 4, d: 21, id: "br.tiradentes" },
  { m: 5, d: 1, id: "labour" },
  { m: 9, d: 7, id: "br.independence" },
  { m: 10, d: 12, id: "br.aparecida", since: 1980 },
  { m: 11, d: 2, id: "br.allSouls" },
  { m: 11, d: 15, id: "br.republic" },
  { m: 11, d: 20, id: "br.blackConsciousness", since: 2024 },
  { m: 12, d: 25, id: "christmas" },
];

function brazil(y: number, bank: boolean): Holiday[] {
  const e = easter(y);
  const list: Holiday[] = BR_FIXED.filter((h) => !h.since || y >= h.since).map((h) => ({ date: ymd(y, h.m, h.d), id: h.id }));
  list.push({ date: addDays(e, -2), id: "goodFriday" });
  if (bank) {
    list.push({ date: addDays(e, -48), id: "br.carnivalMon" });
    list.push({ date: addDays(e, -47), id: "br.carnivalTue" });
    list.push({ date: addDays(e, 60), id: "br.corpusChristi" });
  }
  return list;
}

// México: Lei Federal do Trabalho, art. 74 (segundas-feiras móveis desde 2006; posse
// presidencial a cada 6 anos: 1/dez até 2018, 1/out a partir de 2024).
function mexico(y: number, bank: boolean): Holiday[] {
  const mondays = y >= 2006;
  const list: Holiday[] = [
    { date: ymd(y, 1, 1), id: "newYear" },
    { date: mondays ? nthWeekday(y, 2, 1, 1) : ymd(y, 2, 5), id: "mx.constitution" },
    { date: mondays ? nthWeekday(y, 3, 1, 3) : ymd(y, 3, 21), id: "mx.juarez" },
    { date: ymd(y, 5, 1), id: "labour" },
    { date: ymd(y, 9, 16), id: "mx.independence" },
    { date: mondays ? nthWeekday(y, 11, 1, 3) : ymd(y, 11, 20), id: "mx.revolution" },
    { date: ymd(y, 12, 25), id: "christmas" },
  ];
  if (y >= 2024 && (y - 2024) % 6 === 0) list.push({ date: ymd(y, 10, 1), id: "mx.inauguration" });
  if (y < 2024 && y >= 1934 && (y - 1934) % 6 === 0) list.push({ date: ymd(y, 12, 1), id: "mx.inauguration" });
  if (bank) {
    const e = easter(y);
    list.push({ date: addDays(e, -3), id: "holyThursday" });
    list.push({ date: addDays(e, -2), id: "goodFriday" });
    list.push({ date: ymd(y, 11, 2), id: "mx.dayOfTheDead" });
    list.push({ date: ymd(y, 12, 12), id: "mx.guadalupe" });
  }
  return list;
}

// EUA: feriados federais (5 U.S.C. 6103). Caindo no sábado, folga na sexta anterior; no
// domingo, na segunda seguinte (por isso 1/jan pode ser observado em 31/dez do ano anterior).
function usActual(y: number): Holiday[] {
  const list: Holiday[] = [
    { date: ymd(y, 1, 1), id: "newYear" },
    { date: nthWeekday(y, 2, 1, 3), id: "us.washington" },
    { date: nthWeekday(y, 5, 1, -1), id: "us.memorial" },
    { date: ymd(y, 7, 4), id: "us.independence" },
    { date: nthWeekday(y, 9, 1, 1), id: "us.labor" },
    { date: nthWeekday(y, 10, 1, 2), id: "us.columbus" },
    { date: ymd(y, 11, 11), id: "us.veterans" },
    { date: nthWeekday(y, 11, 4, 4), id: "us.thanksgiving" },
    { date: ymd(y, 12, 25), id: "christmas" },
  ];
  if (y >= 1986) list.push({ date: nthWeekday(y, 1, 1, 3), id: "us.mlk" });
  if (y >= 2021) list.push({ date: ymd(y, 6, 19), id: "us.juneteenth" });
  return list;
}

function unitedStates(y: number): Holiday[] {
  const out: Holiday[] = [];
  for (const h of [...usActual(y), ...usActual(y + 1)]) {
    const w = weekday(h.date);
    const shift = w === 6 ? -1 : w === 0 ? 1 : 0;
    const date = shift ? addDays(h.date, shift) : h.date;
    if (date.y === y) out.push(shift ? { date, id: h.id, observed: true } : { date, id: h.id });
  }
  return out;
}

const cache = new Map<string, Holiday[]>();

/** Feriados de um ano no calendário escolhido, em ordem de data. */
export function holidaysOf(y: number, cal: HolidayCalendar): Holiday[] {
  const c = cal === "national" ? "br" : cal === "bank" ? "br-bank" : cal;
  if (c === "weekdays") return [];
  const key = `${y}:${c}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const list = c === "br" || c === "br-bank" ? brazil(y, c === "br-bank") : c === "us" ? unitedStates(y) : mexico(y, c === "mx-bank");
  list.sort((a, b) => compare(a.date, b.date));
  cache.set(key, list);
  return list;
}

export function holidayOn(x: YMD, cal: HolidayCalendar): Holiday | undefined {
  return holidaysOf(x.y, cal).find((h) => h.date.m === x.m && h.date.d === x.d);
}

export function isBusinessDay(x: YMD, cal: HolidayCalendar): boolean {
  const w = weekday(x);
  return w !== 0 && w !== 6 && !holidayOn(x, cal);
}

/**
 * Soma N dias úteis. Como em prazos: não conta o dia inicial; o resultado é sempre
 * dia útil. N negativo conta para trás. N = 0 devolve a própria data.
 */
export function addBusinessDays(x: YMD, n: number, cal: HolidayCalendar): YMD {
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  let cur = x;
  while (left > 0) {
    cur = addDays(cur, step);
    if (isBusinessDay(cur, cal)) left--;
  }
  return cur;
}

/** Dias úteis entre A e B: não conta A, conta B (inverso de addBusinessDays). Negativo se B < A. */
export function businessDaysBetween(a: YMD, b: YMD, cal: HolidayCalendar): number {
  const sign = compare(b, a) < 0 ? -1 : 1;
  const [from, to] = sign === 1 ? [a, b] : [b, a];
  let n = 0;
  for (let i = dayNumber(from) + 1; i <= dayNumber(to); i++) if (isBusinessDay(fromDayNumber(i), cal)) n++;
  return n * sign;
}

/** Feriados (em dia de semana ou não) dentro de [A, B]. */
export function holidaysBetween(a: YMD, b: YMD, cal: HolidayCalendar): Holiday[] {
  const [from, to] = compare(a, b) <= 0 ? [a, b] : [b, a];
  const out: Holiday[] = [];
  for (let y = from.y; y <= to.y; y++) {
    for (const h of holidaysOf(y, cal)) if (compare(h.date, from) >= 0 && compare(h.date, to) <= 0) out.push(h);
  }
  return out;
}
