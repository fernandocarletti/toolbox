// Formatação que depende do idioma (números, meses). Usa o idioma atual por padrão.
import { getLocale, tag, type Locale } from "./index";

const monthNames = new Map<string, string[]>();
function shortMonths(l: Locale): string[] {
  let m = monthNames.get(l);
  if (!m) {
    const f = new Intl.DateTimeFormat(tag(l), { month: "short", timeZone: "UTC" });
    m = Array.from({ length: 12 }, (_, i) => f.format(Date.UTC(2001, i, 1)).replace(/\.$/, ""));
    monthNames.set(l, m);
  }
  return m;
}

/** Nomes curtos dos meses no idioma (jan, fev… / Jan, Feb… / ene, feb…). */
export const monthsShort = (l: Locale = getLocale()) => shortMonths(l);

/** "2026-10" → "out/2026" (pt), "Oct 2026" (en), "oct 2026" (es). */
export function formatMonth(m: string, l: Locale = getLocale()): string {
  const [y, mm] = m.split("-");
  const name = shortMonths(l)[Number(mm) - 1];
  return l === "pt" ? `${name}/${y}` : `${name} ${y}`;
}

export const nf = (opts: Intl.NumberFormatOptions = {}, l: Locale = getLocale()) => new Intl.NumberFormat(tag(l), opts);

/** Separador decimal do idioma ("," em pt, "." em en/es). */
export const decimalSep = (l: Locale = getLocale()): "," | "." => (l === "pt" ? "," : ".");
