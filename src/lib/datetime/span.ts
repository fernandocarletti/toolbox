// Diferença e soma com data E hora, num fuso (com horário de verão). Mesma semântica
// do Temporal.ZonedDateTime: anos, meses e dias contam no calendário ("1 dia" é o mesmo
// horário no dia seguinte, mesmo que tenham passado 23 ou 25 horas); horas e minutos
// contam tempo real. Os totais (horas, minutos) são sempre tempo real.
import { addBusinessDays, addDays, addMonths, compare, dayNumber, type HolidayCalendar, type YMD } from "./calendar";
import { offsetMinutes, wallAt, wallToEpoch } from "./tz";

export interface DateTime {
  date: YMD;
  hour: number;
  minute: number;
}

export const toEpoch = (x: DateTime, tz: string) =>
  wallToEpoch({ year: x.date.y, month: x.date.m, day: x.date.d, hour: x.hour, minute: x.minute, second: 0 }, tz);

export function fromEpoch(t: number, tz: string): DateTime {
  const w = wallAt(t, tz);
  return { date: { y: w.year, m: w.month, d: w.day }, hour: w.hour, minute: w.minute };
}

export interface OffsetChange {
  /** Primeiro instante com o novo offset. */
  at: number;
  /** Novo offset − antigo, em minutos (+60 = adiantou o relógio, perdeu-se uma hora). */
  delta: number;
}

/** Mudanças de offset (horário de verão etc.) em (from, to]. */
export function offsetChanges(from: number, to: number, tz: string, limit = 50): OffsetChange[] {
  const out: OffsetChange[] = [];
  const STEP = 7 * 86_400_000; // nenhum fuso muda de offset duas vezes na mesma semana
  let t = from;
  let off = offsetMinutes(t, tz);
  while (t < to && out.length < limit) {
    const next = Math.min(t + STEP, to);
    const o = offsetMinutes(next, tz);
    if (o !== off) {
      // busca binária pelo minuto da troca
      let lo = t;
      let hi = next;
      while (hi - lo > 60_000) {
        const mid = Math.floor((lo + hi) / 2 / 60_000) * 60_000;
        if (offsetMinutes(mid, tz) === off) lo = mid;
        else hi = mid;
      }
      out.push({ at: hi, delta: o - off });
      off = o;
    }
    t = next;
  }
  return out;
}

export interface Span {
  sign: 1 | -1;
  years: number;
  months: number;
  days: number;
  hours: number;
  minutes: number;
  /** Tempo real decorrido, em minutos (sempre ≥ 0). */
  totalMinutes: number;
  changes: OffsetChange[];
}

/** Diferença entre dois instantes de parede num fuso. */
export function spanBetween(a: DateTime, b: DateTime, tz: string): Span {
  const ea = toEpoch(a, tz);
  const eb = toEpoch(b, tz);
  const sign = eb < ea ? -1 : 1;
  const [from, to] = sign === 1 ? [a, b] : [b, a];
  const [eFrom, eTo] = sign === 1 ? [ea, eb] : [eb, ea];
  const at = (date: YMD) => toEpoch({ date, hour: from.hour, minute: from.minute }, tz);

  let months = (to.date.y - from.date.y) * 12 + (to.date.m - from.date.m);
  while (months > 0 && at(addMonths(from.date, months)) > eTo) months--;
  const mAnchor = addMonths(from.date, months);
  let days = dayNumber(to.date) - dayNumber(mAnchor);
  while (days > 0 && at(addDays(mAnchor, days)) > eTo) days--;
  const rest = Math.max(0, eTo - at(addDays(mAnchor, days)));
  const restMin = Math.floor(rest / 60_000);

  return {
    sign,
    years: Math.floor(months / 12),
    months: months % 12,
    days,
    hours: Math.floor(restMin / 60),
    minutes: restMin % 60,
    totalMinutes: Math.floor((eTo - eFrom) / 60_000),
    changes: offsetChanges(eFrom, eTo, tz),
  };
}

export type Unit = "min" | "h" | "d" | "bd" | "w" | "m" | "y";

export interface Added {
  result: DateTime;
  epochMs: number;
  /** A hora caiu num buraco do horário de verão e foi empurrada para frente. */
  shifted: boolean;
  changes: OffsetChange[];
}

/**
 * Soma N unidades. Minutos e horas são tempo real; dias, semanas, meses e anos mantêm
 * o horário de parede (19:30 + 1 dia = 19:30 do dia seguinte, mesmo na troca de horário).
 */
export function addSpan(start: DateTime, n: number, unit: Unit, tz: string, cal: HolidayCalendar): Added {
  const e0 = toEpoch(start, tz);
  let epochMs: number;
  let shifted = false;
  if (unit === "min" || unit === "h") {
    epochMs = e0 + n * (unit === "h" ? 3_600_000 : 60_000);
  } else {
    const date =
      unit === "d"
        ? addDays(start.date, n)
        : unit === "w"
          ? addDays(start.date, 7 * n)
          : unit === "bd"
            ? addBusinessDays(start.date, n, cal)
            : addMonths(start.date, unit === "m" ? n : 12 * n);
    epochMs = toEpoch({ date, hour: start.hour, minute: start.minute }, tz);
    const back = fromEpoch(epochMs, tz);
    shifted = back.hour !== start.hour || back.minute !== start.minute || compare(back.date, date) !== 0;
  }
  const [lo, hi] = epochMs >= e0 ? [e0, epochMs] : [epochMs, e0];
  return { result: fromEpoch(epochMs, tz), epochMs, shifted, changes: offsetChanges(lo, hi, tz) };
}

/** "19:30" → {hour, minute}; null se inválido. */
export function parseHM(s: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}
