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

export type HolidayCalendar = "weekdays" | "national" | "bank";

export interface Holiday {
  date: YMD;
  name: string;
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

// Feriados nacionais fixos (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023), com o ano
// a partir do qual valem.
const FIXED: { m: number; d: number; name: string; since?: number }[] = [
  { m: 1, d: 1, name: "Confraternização Universal" },
  { m: 4, d: 21, name: "Tiradentes" },
  { m: 5, d: 1, name: "Dia do Trabalho" },
  { m: 9, d: 7, name: "Independência do Brasil" },
  { m: 10, d: 12, name: "Nossa Senhora Aparecida", since: 1980 },
  { m: 11, d: 2, name: "Finados" },
  { m: 11, d: 15, name: "Proclamação da República" },
  { m: 11, d: 20, name: "Dia Nacional de Zumbi e da Consciência Negra", since: 2024 },
  { m: 12, d: 25, name: "Natal" },
];

const cache = new Map<string, Holiday[]>();

/**
 * Feriados de um ano.
 * - "national": os nacionais por lei + Sexta-feira Santa (observada em todo o país).
 * - "bank": os de cima + Carnaval (segunda e terça) e Corpus Christi, que são ponto
 *   facultativo no calendário oficial mas feriado bancário (calendário da ANBIMA).
 * - "weekdays": nenhum (só tira sábados e domingos).
 */
export function holidaysOf(y: number, cal: HolidayCalendar): Holiday[] {
  if (cal === "weekdays") return [];
  const key = `${y}:${cal}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const e = easter(y);
  const list: Holiday[] = FIXED.filter((h) => !h.since || y >= h.since).map((h) => ({ date: ymd(y, h.m, h.d), name: h.name }));
  list.push({ date: addDays(e, -2), name: "Sexta-feira Santa" });
  if (cal === "bank") {
    list.push({ date: addDays(e, -48), name: "Carnaval (segunda)" });
    list.push({ date: addDays(e, -47), name: "Carnaval (terça)" });
    list.push({ date: addDays(e, 60), name: "Corpus Christi" });
  }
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
