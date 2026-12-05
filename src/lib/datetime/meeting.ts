// Grade de horários para marcar reuniões entre fusos. Sem DOM; a lista de cidades
// (data/cities.json) é passada por quem chama.
import { addDays, type YMD } from "./calendar";
import { formatOffset, isValidTimeZone, offsetMinutes, pad2, wallAt, wallToEpoch } from "./tz";

type Lang = "en" | "pt" | "es";

/** Cidade da lista (data/cities.json): nome igual nos três idiomas ou um por idioma; cc = país ISO. */
export interface City {
  name: string | Partial<Record<Lang, string>>;
  cc: string | null;
  tz: string;
}

/** Nome da cidade no idioma (cai no inglês). */
export function cityName(c: City, l: Lang = "en"): string {
  return typeof c.name === "string" ? c.name : (c.name[l] ?? c.name.en ?? Object.values(c.name)[0]!);
}

const allNames = (c: City) => (typeof c.name === "string" ? [c.name] : Object.values(c.name));

const regionNames = new Map<string, Intl.DisplayNames>();
/** Nome do país no idioma, pelo código ISO (Intl.DisplayNames). */
export function countryName(cc: string | null, l: Lang = "en"): string {
  if (!cc) return "";
  let d = regionNames.get(l);
  if (!d) {
    d = new Intl.DisplayNames([{ en: "en-US", pt: "pt-BR", es: "es-MX" }[l]], { type: "region" });
    regionNames.set(l, d);
  }
  return d.of(cc) ?? cc;
}

/**
 * Nome de um lugar no idioma atual: se o nome guardado (vindo da URL ou de outro idioma)
 * for o de uma cidade da lista com o mesmo fuso, devolve o nome dessa cidade no idioma.
 */
export function localizePlaceName(name: string, tz: string, cities: City[], l: Lang): string {
  const c = cities.find((x) => x.tz === tz && allNames(x).includes(name));
  return c ? cityName(c, l) : name;
}

export interface Place {
  name: string;
  tz: string;
  /** Expediente em horas cheias, 0–24. Se end ≤ start, atravessa a meia-noite. */
  start: number;
  end: number;
}

export const DEFAULT_HOURS = { start: 9, end: 18 };
/** Quantas horas antes/depois do expediente ainda são "dá para encaixar". */
export const EDGE_HOURS = 2;

export type Kind = "work" | "edge" | "night";

export function classify(minuteOfDay: number, start: number, end: number): Kind {
  const s = start * 60;
  const e = end * 60;
  const inside = (m: number, a: number, b: number) => {
    const x = ((m % 1440) + 1440) % 1440;
    const lo = ((a % 1440) + 1440) % 1440;
    const hi = ((b % 1440) + 1440) % 1440;
    if (a === b) return false;
    if (b - a >= 1440) return true;
    return lo < hi ? x >= lo && x < hi : x >= lo || x < hi;
  };
  if (inside(minuteOfDay, s, end <= start ? e + 1440 : e)) return "work";
  if (inside(minuteOfDay, s - EDGE_HOURS * 60, s) || inside(minuteOfDay, e, e + EDGE_HOURS * 60)) return "edge";
  return "night";
}

export interface Cell {
  hour: number;
  minute: number;
  /** Diferença de dia em relação à data escolhida no fuso da 1ª cidade (-1, 0, +1). */
  dayShift: number;
  kind: Kind;
}

export interface Slot {
  epochMs: number;
  cells: Cell[];
  /** Todos dentro do expediente. */
  allWork: boolean;
  /** Ninguém de madrugada. */
  noNight: boolean;
}

/**
 * Uma coluna por hora do dia `date` no fuso da primeira cidade (23 ou 25 colunas em
 * dia de troca de horário de verão).
 */
export function dayGrid(date: YMD, places: Place[]): Slot[] {
  if (!places.length) return [];
  const base = places[0].tz;
  const start = wallToEpoch({ year: date.y, month: date.m, day: date.d, hour: 0, minute: 0, second: 0 }, base);
  const next = addDays(date, 1);
  const end = wallToEpoch({ year: next.y, month: next.m, day: next.d, hour: 0, minute: 0, second: 0 }, base);
  const baseDay = Date.UTC(date.y, date.m - 1, date.d);
  const slots: Slot[] = [];
  for (let t = start; t < end; t += 3600_000) {
    const cells = places.map((p) => {
      const w = wallAt(t, p.tz);
      return {
        hour: w.hour,
        minute: w.minute,
        dayShift: Math.round((Date.UTC(w.year, w.month - 1, w.day) - baseDay) / 86_400_000),
        kind: classify(w.hour * 60 + w.minute, p.start, p.end),
      };
    });
    slots.push({
      epochMs: t,
      cells,
      allWork: cells.every((c) => c.kind === "work"),
      noNight: cells.every((c) => c.kind !== "night"),
    });
  }
  return slots;
}

const dayFmt = (tz: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
const clean = (s: string) => s.replace(/\./g, "");

/**
 * Uma linha com o dia (no fuso da 1ª cidade) e uma linha por cidade:
 *   qua, 9 de dez
 *   11:00 São Paulo
 *   23:00 Tóquio (qui, 10 de dez)
 */
export function summary(epochMs: number, places: Place[], locale = "en-US"): string {
  if (!places.length) return "";
  const baseDay = clean(dayFmt(places[0].tz, locale).format(epochMs));
  const parts = places.map((p) => {
    const w = wallAt(epochMs, p.tz);
    const day = clean(dayFmt(p.tz, locale).format(epochMs));
    return `${pad2(w.hour)}:${pad2(w.minute)} ${p.name}${day !== baseDay ? ` (${day})` : ""}`;
  });
  return [baseDay, ...parts].join("\n");
}

export function offsetLabel(epochMs: number, tz: string): string {
  return formatOffset(offsetMinutes(epochMs, tz));
}

// ---------------------------------------------------------------------------
// URL: ?c=America/Sao_Paulo,São Paulo,9,18&c=Europe/Lisbon,Lisboa,9,18&d=2026-12-09&h=11

export function encodePlace(p: Place): string {
  return [p.tz, p.name, p.start, p.end].join(",");
}

export function decodePlace(s: string): Place | null {
  const [tz, name, start, end] = s.split(",");
  if (!tz || !isValidTimeZone(tz)) return null;
  const h = (v: string | undefined, d: number) => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isInteger(n) && n >= 0 && n <= 24 ? n : d;
  };
  return { tz, name: (name || nameFromZone(tz)).slice(0, 60), start: h(start, DEFAULT_HOURS.start), end: h(end, DEFAULT_HOURS.end) };
}

/** "America/Sao_Paulo" → "Sao Paulo" (quando a cidade não está na lista). */
export function nameFromZone(tz: string): string {
  return tz.split("/").pop()!.replace(/_/g, " ");
}

// ---------------------------------------------------------------------------
// Busca de cidade

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Cidades da lista (casando o nome em qualquer idioma, o país no idioma `l` ou o fuso) e,
 * depois, fusos IANA que casam com a busca.
 */
export function searchPlaces(query: string, cities: City[], zones: string[], limit = 8, l: Lang = "en"): City[] {
  const q = norm(query.trim());
  if (!q) return [];
  const scored: [number, City][] = [];
  for (const c of cities) {
    const names = allNames(c).map(norm);
    const score = names.some((n) => n.startsWith(q))
      ? 0
      : names.some((n) => n.includes(q))
        ? 1
        : norm(countryName(c.cc, l)).startsWith(q)
          ? 2
          : norm(c.tz).includes(q)
            ? 3
            : -1;
    if (score >= 0) scored.push([score, c]);
  }
  scored.sort((a, b) => a[0] - b[0] || cityName(a[1], l).localeCompare(cityName(b[1], l)));
  const out = scored.map((x) => x[1]);
  const known = new Set(cities.map((c) => c.tz));
  for (const z of zones) {
    if (out.length >= limit * 2) break;
    if (!known.has(z) && norm(z).includes(q.replace(/ /g, "_"))) out.push({ name: nameFromZone(z), cc: null, tz: z });
  }
  return out.slice(0, limit);
}
