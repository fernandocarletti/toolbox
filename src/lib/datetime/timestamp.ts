// Lê um instante em quase qualquer formato e mostra em vários. Sem DOM.
import { isoOffset, offsetMinutes, pad2, wallAt, wallToEpoch, type Wall } from "./tz";

export type Kind = "unix-s" | "unix-ms" | "unix-us" | "unix-ns" | "iso" | "slash" | "rfc" | "now";

// Rótulos dos tipos ficam no dicionário ("ts.kind.<kind>"); aqui só o código.

export interface Parsed {
  epochMs: number;
  kind: Kind;
  /** true quando o texto não dizia o fuso e usamos o fuso escolhido. */
  usedZone: boolean;
}

/** Códigos de erro (a interface traduz: "ts.err.<code>"). */
export type ParseError = "empty" | "tooBig" | "outOfRange" | "badDate" | "unknown";
export type ParseResult = { ok: true; value: Parsed } | { ok: false; error: ParseError };

// Limite do Date do JavaScript: ±8,64e15 ms (cerca de ±275 mil anos).
const MAX_MS = 8.64e15;

/** "Z", "-03", "-0300", "-03:00" → minutos. */
function parseOffset(off: string): number {
  if (off.toUpperCase() === "Z") return 0;
  const m = /^([+-])(\d{2}):?(\d{2})?$/.exec(off)!;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

function validWall(w: Wall): boolean {
  if (w.month < 1 || w.month > 12 || w.day < 1 || w.hour > 23 || w.minute > 59 || w.second > 59) return false;
  const dim = [31, (w.year % 4 === 0 && w.year % 100 !== 0) || w.year % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return w.day <= dim[w.month - 1];
}

/**
 * `dayFirst`: como ler "04/12/2026" — dia/mês (Brasil, México: padrão) ou mês/dia (EUA).
 */
export function parseInstant(input: string, tz: string, now = Date.now(), dayFirst = true): ParseResult {
  const s = input.trim();
  if (!s) return { ok: false, error: "empty" };
  if (/^(agora|now|ahora)$/i.test(s)) return { ok: true, value: { epochMs: now, kind: "now", usedZone: false } };

  // Unix: o número de dígitos da parte inteira diz a unidade
  const num = /^([+-]?)(\d+)(?:[.,](\d+))?$/.exec(s);
  if (num) {
    const digits = num[2].replace(/^0+(?=\d)/, "").length;
    const sign = num[1] === "-" ? -1 : 1;
    let kind: Kind;
    let ms: number;
    if (digits <= 11) {
      kind = "unix-s";
      ms = Number(`${num[2]}.${num[3] ?? "0"}`) * 1000;
    } else if (digits <= 14) {
      kind = "unix-ms";
      ms = Number(`${num[2]}.${num[3] ?? "0"}`);
    } else if (digits <= 17) {
      kind = "unix-us";
      ms = Number(num[2]) / 1000;
    } else if (digits <= 20) {
      kind = "unix-ns";
      ms = Number(BigInt(num[2]) / 1_000_000n);
    } else {
      return { ok: false, error: "tooBig" };
    }
    ms = Math.round(sign * ms);
    if (Math.abs(ms) > MAX_MS) return { ok: false, error: "outOfRange" };
    return { ok: true, value: { epochMs: ms, kind, usedZone: false } };
  }

  // ISO 8601: 2026-12-04, 2026-12-04T19:30, 2026-12-04 19:30:00.123-03:00, …Z
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(s);
  if (iso) {
    const w: Wall = {
      year: Number(iso[1]),
      month: Number(iso[2]),
      day: Number(iso[3]),
      hour: Number(iso[4] ?? 0),
      minute: Number(iso[5] ?? 0),
      second: Number(iso[6] ?? 0),
    };
    if (!validWall(w)) return { ok: false, error: "badDate" };
    const frac = iso[7] ? Math.round(Number(`0.${iso[7]}`) * 1000) : 0;
    const off = iso[8];
    if (off) {
      const offMin = parseOffset(off);
      const utc = Date.UTC(2000, w.month - 1, w.day, w.hour, w.minute, w.second, frac);
      const d = new Date(utc);
      d.setUTCFullYear(w.year);
      return { ok: true, value: { epochMs: d.getTime() - offMin * 60000, kind: "iso", usedZone: false } };
    }
    return { ok: true, value: { epochMs: wallToEpoch(w, tz) + frac, kind: "iso", usedZone: true } };
  }

  // Com barras: 04/12/2026, 4/12/2026 19:30, 04/12/2026 19:30:15 (dia/mês ou mês/dia)
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2})[:h](\d{2})(?::(\d{2}))?)?$/i.exec(s);
  if (br) {
    const w: Wall = {
      year: Number(br[3]),
      month: Number(dayFirst ? br[2] : br[1]),
      day: Number(dayFirst ? br[1] : br[2]),
      hour: Number(br[4] ?? 0),
      minute: Number(br[5] ?? 0),
      second: Number(br[6] ?? 0),
    };
    if (!validWall(w)) return { ok: false, error: "badDate" };
    return { ok: true, value: { epochMs: wallToEpoch(w, tz), kind: "slash", usedZone: true } };
  }

  // Em inglês com nome de mês (RFC 2822, toString do JS, logs): deixa o Date.parse ler,
  // mas só aceita se o texto trouxer o fuso, para não depender do fuso do navegador.
  if (/[a-z]{3}/i.test(s) && /(GMT|UTC|Z\b|[+-]\d{4}\b|[+-]\d{2}:\d{2}\b)/i.test(s)) {
    const t = Date.parse(s);
    if (!Number.isNaN(t)) return { ok: true, value: { epochMs: t, kind: "rfc", usedZone: false } };
  }

  return { ok: false, error: "unknown" };
}

// ---------------------------------------------------------------------------
// Saída

/** Uma linha de saída; o rótulo vem do dicionário ("ts.fmt.<key>"). */
export interface FormatRow {
  key: string;
  value: string;
}

/** Semana ISO 8601 (segunda a domingo; a semana 1 é a que tem a primeira quinta do ano). */
export function isoWeek(year: number, month: number, day: number): { year: number; week: number } {
  const DAY = 86_400_000;
  const t = Date.UTC(year, month - 1, day);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // segunda = 0
  const thursday = t + (3 - dow) * DAY;
  const wy = new Date(thursday).getUTCFullYear();
  return { year: wy, week: 1 + Math.floor((thursday - Date.UTC(wy, 0, 1)) / DAY / 7) };
}

/** "há 3 dias", "in 2 hours", "hace 3 días" — no idioma `locale` (etiqueta BCP 47). */
export function relative(epochMs: number, now: number, locale = "en-US"): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const diff = (epochMs - now) / 1000;
  const a = Math.abs(diff);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["second", 1],
    ["minute", 60],
    ["hour", 3600],
    ["day", 86400],
    ["month", 2629800],
    ["year", 31557600],
  ];
  let [unit, size] = units[0];
  for (const u of units) if (a >= u[1]) [unit, size] = u;
  if (unit === "second" && a < 5) return rtf.format(0, "second");
  return rtf.format(Math.round(diff / size), unit);
}

function isoIn(epochMs: number, tz: string): string {
  const w = wallAt(epochMs, tz);
  const ms = ((epochMs % 1000) + 1000) % 1000;
  return `${String(w.year).padStart(4, "0")}-${pad2(w.month)}-${pad2(w.day)}T${pad2(w.hour)}:${pad2(w.minute)}:${pad2(w.second)}${ms ? `.${String(ms).padStart(3, "0")}` : ""}${isoOffset(offsetMinutes(epochMs, tz))}`;
}

const longFmt = (tz: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { timeZone: tz, dateStyle: "full", timeStyle: "long" });

export function formatsFor(epochMs: number, tz: string, now: number, locale = "en-US"): FormatRow[] {
  const w = wallAt(epochMs, tz);
  const week = isoWeek(w.year, w.month, w.day);
  const start = Date.UTC(w.year, 0, 1);
  const dayOfYear = Math.round((Date.UTC(w.year, w.month - 1, w.day) - start) / 86_400_000) + 1;
  return [
    { key: "unix-s", value: String(Math.floor(epochMs / 1000)) },
    { key: "unix-ms", value: String(epochMs) },
    { key: "iso-zone", value: isoIn(epochMs, tz) },
    { key: "iso-utc", value: new Date(epochMs).toISOString() },
    { key: "long-zone", value: longFmt(tz, locale).format(epochMs) },
    { key: "long-utc", value: longFmt("UTC", locale).format(epochMs) },
    { key: "rfc", value: new Date(epochMs).toUTCString() },
    { key: "week", value: `${week.year}-W${pad2(week.week)}` },
    { key: "day-of-year", value: String(dayOfYear) },
    { key: "relative", value: relative(epochMs, now, locale) },
  ];
}

/** Uma linha do modo lista: ISO no fuso, ou o código do erro. Linha vazia → texto vazio. */
export function convertLine(line: string, tz: string, now: number, dayFirst = true): { text: string } | { error: ParseError } {
  if (!line.trim()) return { text: "" };
  const r = parseInstant(line, tz, now, dayFirst);
  return r.ok ? { text: isoIn(r.value.epochMs, tz) } : { error: r.error };
}
