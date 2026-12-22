// Agendamentos: cron (5 campos; o schedule de um CronJob do Kubernetes é o mesmo formato) e o
// OnCalendar do systemd. Lê, valida, calcula as próximas execuções num fuso e converte entre
// os formatos. Sem DOM, sem texto: erros e descrições são códigos; a página traduz.
//
// Regras do cron (Vixie/cronie; o parser robfig/cron do Kubernetes só difere no passo, ver parseCron):
// - campos: minuto (0–59), hora (0–23), dia do mês (1–31), mês (1–12 ou JAN–DEC),
//   dia da semana (0–7 ou SUN–SAT; 0 e 7 são domingo);
// - "*", listas "a,b", intervalos "a-b", passos "*/n", "a-b/n" e "a/n" (de a até o fim);
// - atalhos @yearly/@annually, @monthly, @weekly, @daily/@midnight, @hourly (@reboot não tem horário);
// - dia do mês e dia da semana: se os dois forem restritos, vale qualquer um (OU); se um for
//   "*", vale só o outro. No systemd é sempre E.

import { wallAt, wallToEpoch, type Wall } from "../datetime/tz";

export type FieldName = "minute" | "hour" | "dom" | "month" | "dow";
export const FIELDS: FieldName[] = ["minute", "hour", "dom", "month", "dow"];
const RANGE: Record<FieldName, [number, number]> = { minute: [0, 59], hour: [0, 23], dom: [1, 31], month: [1, 12], dow: [0, 6] };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export interface Schedule {
  minute: number[];
  hour: number[];
  dom: number[];
  month: number[];
  /** 0 = domingo. */
  dow: number[];
  /** Campo sem restrição ("*", "?"): todos os dias. */
  domStar: boolean;
  dowStar: boolean;
  /** "or": cron com os dois campos de dia restritos; "and": systemd, e cron quando um deles começa com "*". */
  dayRule: "or" | "and";
  /** Fuso escrito no fim do OnCalendar do systemd ("… 09:00 America/Sao_Paulo"), se houver. */
  tz?: string;
}

export type CronErrorCode = "empty" | "fields" | "value" | "range" | "step" | "reboot" | "macro" | "seconds" | "year" | "unsupported";
export class CronError extends Error {
  constructor(
    public code: CronErrorCode,
    public params: Record<string, string> = {},
  ) {
    super(code);
  }
}

const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const all = (f: FieldName) => {
  const [lo, hi] = RANGE[f];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
};
const uniqSorted = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);

function value(token: string, f: FieldName): number {
  const t = token.toLowerCase();
  if (f === "month" && MONTHS.includes(t)) return MONTHS.indexOf(t) + 1;
  if (f === "dow" && DAYS.includes(t)) return DAYS.indexOf(t);
  if (!/^\d+$/.test(t)) throw new CronError("value", { field: f, value: token });
  let n = Number(t);
  if (f === "dow" && n === 7) n = 0;
  const [lo, hi] = RANGE[f];
  if (n < lo || n > hi) throw new CronError("range", { field: f, value: token, min: String(lo), max: String(f === "dow" ? 7 : hi) });
  return n;
}

/** Um campo do cron ("*", "1-5", "*\/15", "mon,wed,fri"…) → valores. */
export function parseField(text: string, f: FieldName): number[] {
  const out: number[] = [];
  for (const part of text.split(",")) {
    if (!part) throw new CronError("value", { field: f, value: text });
    const [base, stepText] = part.split("/");
    let step = 1;
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText) || Number(stepText) < 1) throw new CronError("step", { field: f, value: part });
      step = Number(stepText);
    }
    let lo: number;
    let hi: number;
    // "?" = "*" nos dois campos de dia (Quartz; o parser do Kubernetes também aceita)
    if (base === "*" || (base === "?" && (f === "dom" || f === "dow"))) [lo, hi] = RANGE[f];
    else if (base.includes("-")) {
      const [a, b] = base.split("-");
      lo = value(a, f);
      hi = value(b, f);
      if (f === "dow" && b === "7") hi = 7; // "5-7" = sex a dom
      if (hi < lo) throw new CronError("range", { field: f, value: part, min: String(RANGE[f][0]), max: String(RANGE[f][1]) });
    } else {
      lo = value(base, f);
      hi = stepText !== undefined ? (f === "dow" ? 6 : RANGE[f][1]) : lo; // "a/n" = de a até o fim
    }
    for (let v = lo; v <= hi; v += step) out.push(f === "dow" ? v % 7 : v);
  }
  return uniqSorted(out);
}

export function parseCron(expr: string): Schedule {
  let text = expr.trim().replace(/\s+/g, " ");
  if (!text) throw new CronError("empty");
  if (text.startsWith("@")) {
    const m = text.toLowerCase();
    if (m === "@reboot") throw new CronError("reboot");
    if (!MACROS[m]) throw new CronError("macro", { value: text });
    text = MACROS[m];
  }
  const parts = text.split(" ");
  if (parts.length === 6) throw new CronError("seconds");
  if (parts.length !== 5) throw new CronError("fields", { count: String(parts.length) });
  const [minute, hour, dom, month, dow] = parts.map((p, i) => parseField(p, FIELDS[i]));
  // Regra do dia como no cronie (DOM_STAR/DOW_STAR em entry.c): o campo conta como "*" quando COMEÇA com "*" (ou "?"), passo incluído. Se um dos dois
  // começa assim, o dia tem de bater nos dois campos ("0 0 */2 * 1" = dias ímpares que caem na
  // segunda); só com os dois restritos sem "*" vale o OU.
  // No Kubernetes (robfig/cron v3, getRange) um passo maior que 1 desliga o starBit: lá "*/2" é OU
  // (kubernetesDiffers avisa a página).
  const star = (p: string) => p.startsWith("*") || p.startsWith("?");
  const and = star(parts[2]) || star(parts[4]);
  return { minute, hour, dom, month, dow, domStar: star(parts[2]) && dom.length === 31, dowStar: star(parts[4]) && dow.length === 7, dayRule: and ? "and" : "or" };
}

/** O mesmo texto cron roda em dias diferentes no Kubernetes: E por causa de um passo ("*\/2") nos campos de dia. */
export const kubernetesDiffers = (s: Schedule) => s.dayRule === "and" && !s.domStar && !s.dowStar;

// ------------------------------------------------------------------ systemd OnCalendar

const SYSTEMD_SHORT: Record<string, string> = {
  minutely: "*-*-* *:*:00",
  hourly: "*-*-* *:00:00",
  daily: "*-*-* 00:00:00",
  monthly: "*-*-01 00:00:00",
  weekly: "Mon *-*-* 00:00:00",
  yearly: "*-01-01 00:00:00",
  annually: "*-01-01 00:00:00",
  quarterly: "*-01,04,07,10-01 00:00:00",
  semiannually: "*-01,07-01 00:00:00",
};

// Componente do systemd ("*", "1,15", "1..5", "0/15", "*/15") → valores.
function systemdComponent(text: string, f: FieldName): number[] {
  const out: number[] = [];
  for (const part of text.split(",")) {
    const [base, stepText] = part.split("/");
    const step = stepText === undefined ? 1 : Number(stepText);
    if (!(step >= 1) || !Number.isInteger(step)) throw new CronError("step", { field: f, value: part });
    let lo: number;
    let hi: number;
    if (base === "*") [lo, hi] = RANGE[f];
    else if (base.includes("..")) {
      const [a, b] = base.split("..");
      lo = value(a, f);
      hi = value(b, f);
    } else {
      lo = value(base, f);
      hi = stepText !== undefined ? RANGE[f][1] : lo;
    }
    for (let v = lo; v <= hi; v += step) out.push(v);
  }
  return uniqSorted(out);
}

/** OnCalendar do systemd, sem segundos ≠ 0, sem ano específico e sem "~". */
export function parseSystemd(expr: string): Schedule {
  let text = expr.trim().replace(/\s+/g, " ");
  if (!text) throw new CronError("empty");
  // fuso no fim ("UTC", "America/Sao_Paulo"), antes dos atalhos ("daily UTC")
  let tz: string | undefined;
  const words = text.split(" ");
  if (words.length > 1 && /^(UTC|GMT|[A-Za-z]+\/[A-Za-z_\/+-]+)$/.test(words.at(-1)!)) {
    tz = words.pop();
    text = words.join(" ");
  }
  const short = SYSTEMD_SHORT[text.toLowerCase()];
  if (short) text = short;
  if (text.includes("~")) throw new CronError("unsupported", { value: "~" });
  const tokens = text.split(" ");
  let dowText: string | null = null;
  let dateText = "*-*-*";
  let timeText = "00:00:00";
  for (const tok of tokens) {
    if (/^[a-z]/i.test(tok)) dowText = tok;
    else if (tok.includes(":")) timeText = tok;
    else if (tok.includes("-")) dateText = tok;
    else throw new CronError("value", { field: "dom", value: tok });
  }
  // data: [ano-]mês-dia
  const date = dateText.split("-");
  if (date.length === 3 && date[0] !== "*") throw new CronError("year");
  const [monthText, domText] = date.slice(-2);
  // hora: hh:mm[:ss]
  const time = timeText.split(":");
  if (time.length === 3 && !/^0*$/.test(time[2])) throw new CronError("seconds");
  const [hourText, minuteText] = time;
  // dias da semana: "Mon,Fri" ou "Mon..Fri"
  let dow = all("dow");
  if (dowText) {
    dow = [];
    for (const part of dowText.split(",")) {
      const names = part.split("..").map((n) => {
        const i = DAYS.indexOf(n.slice(0, 3).toLowerCase());
        if (i < 0) throw new CronError("value", { field: "dow", value: n });
        return i;
      });
      if (names.length === 1) dow.push(names[0]);
      else for (let d = names[0]; ; d = (d + 1) % 7) {
        dow.push(d);
        if (d === names[1]) break;
      }
    }
    dow = uniqSorted(dow);
  }
  return {
    minute: systemdComponent(minuteText, "minute"),
    hour: systemdComponent(hourText, "hour"),
    dom: systemdComponent(domText, "dom"),
    month: systemdComponent(monthText, "month"),
    dow,
    domStar: domText === "*",
    dowStar: !dowText,
    dayRule: "and",
    tz,
  };
}

// ------------------------------------------------------------------ formatar

/** Valores → texto compacto: "*", "1-5", "*\/15", "0,30"… (`sep` do intervalo: "-" ou ".."). */
export function compact(values: number[], f: FieldName, sep = "-", stepFrom = "*"): string {
  const full = all(f);
  if (values.length === full.length) return "*";
  // passo regular começando no mínimo do campo
  if (values.length > 2 && values[0] === full[0]) {
    const step = values[1] - values[0];
    const regular = values.every((v, i) => v === full[0] + i * step) && values.at(-1)! + step > full.at(-1)!;
    if (regular) return `${stepFrom}/${step}`;
  }
  const parts: string[] = [];
  for (let i = 0; i < values.length; ) {
    let j = i;
    while (j + 1 < values.length && values[j + 1] === values[j] + 1) j++;
    parts.push(j - i >= 2 ? `${values[i]}${sep}${values[j]}` : values.slice(i, j + 1).join(","));
    i = j + 1;
  }
  return parts.join(",");
}

/** Os cinco campos, um a um, sem cuidar da regra do dia (para o construtor da página). */
export const cronFields = (s: Schedule): string[] => FIELDS.map((f) => ((f === "dom" && s.domStar) || (f === "dow" && s.dowStar) ? "*" : compact(s[f], f)));

/**
 * Expressão cron equivalente. Com dia do mês e dia da semana restritos, um campo que começa com "*"
 * muda a regra de OU para E: o texto sai de um jeito que mantém a regra do original. Devolve null
 * quando o cron não consegue dizer o mesmo ("Mon *-*-01..07" do systemd: a primeira segunda do mês).
 */
export function toCron(s: Schedule): string | null {
  const text = Object.fromEntries(cronFields(s).map((x, i) => [FIELDS[i], x])) as Record<FieldName, string>;
  const starred = () => text.dom.startsWith("*") || text.dow.startsWith("*");
  if (!s.domStar && !s.dowStar && (s.dayRule === "or") === starred()) {
    if (s.dayRule === "or") {
      text.dom = compact(s.dom, "dom", "-", "1-31").replace(/^\*$/, "1-31");
      text.dow = compact(s.dow, "dow", "-", "0-6").replace(/^\*$/, "0-6");
    } else if (s.dom[0] === 1) text.dom = `*/31,${text.dom}`; // "*/31" = só o dia 1, que já está na lista
    else if (s.dow[0] === 0) text.dow = `*/7,${text.dow}`; // idem, só o domingo
    else return null;
  }
  return FIELDS.map((f) => text[f]).join(" ");
}

const SYSTEMD_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (n: number) => String(n).padStart(2, "0");

function systemdList(values: number[], f: FieldName): string {
  const c = compact(values, f, "..", f === "dom" || f === "month" ? "1" : "0");
  if (c === "*") return "*";
  // números com dois dígitos, como o systemd mostra ("09:00"); o passo fica como está ("00/15")
  return c
    .split(",")
    .map((part) => {
      const [base, step] = part.split("/");
      const b = base.split("..").map((x) => two(Number(x))).join("..");
      return step ? `${b}/${step}` : b;
    })
    .join(",");
}

function systemdLine(s: Schedule, useDom: boolean, useDow: boolean): string {
  const dow = useDow && !s.dowStar ? `${compactDays(s.dow)} ` : "";
  const dom = useDom && !s.domStar ? systemdList(s.dom, "dom") : "*";
  return `${dow}*-${systemdList(s.month, "month")}-${dom} ${systemdList(s.hour, "hour")}:${systemdList(s.minute, "minute")}:00`;
}

function compactDays(days: number[]): string {
  const c = compact(days, "dow", "..");
  return c.replace(/\d+/g, (n) => SYSTEMD_DAYS[Number(n)]);
}

/**
 * OnCalendar equivalente. Com dia do mês E dia da semana restritos, o cron usa OU e o
 * systemd usa E: aí saem duas linhas (o systemd aceita várias OnCalendar no mesmo timer).
 */
export function toSystemd(s: Schedule): string[] {
  if (s.dayRule === "or" && !s.domStar && !s.dowStar) return [systemdLine(s, true, false), systemdLine(s, false, true)];
  return [systemdLine(s, true, true)];
}

// ------------------------------------------------------------------ próximas execuções

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function dayMatches(s: Schedule, y: number, m: number, d: number): boolean {
  if (!s.month.includes(m)) return false;
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const domOk = s.dom.includes(d);
  const dowOk = s.dow.includes(wd);
  if (s.dayRule === "and") return domOk && dowOk;
  if (s.domStar && s.dowStar) return true;
  if (s.domStar) return dowOk;
  if (s.dowStar) return domOk;
  return domOk || dowOk;
}

/**
 * Próximas `count` execuções depois de `fromMs`, no fuso `tz`. Horários que não existem
 * (pulados pelo horário de verão) não rodam; horários repetidos rodam uma vez (a primeira).
 * Procura até 8 anos à frente (o bastante para 29/02).
 */
export function nextRuns(s: Schedule, fromMs: number, tz: string, count = 10): number[] {
  const out: number[] = [];
  const start = wallAt(fromMs, tz);
  let y = start.year;
  let m = start.month;
  let d = start.day;
  for (let guard = 0; guard < 366 * 8 && out.length < count; guard++) {
    if (dayMatches(s, y, m, d)) {
      for (const h of s.hour) {
        for (const min of s.minute) {
          const w: Wall = { year: y, month: m, day: d, hour: h, minute: min, second: 0 };
          const ms = wallToEpoch(w, tz);
          const back = wallAt(ms, tz);
          if (back.hour !== h || back.minute !== min || back.day !== d) continue; // pulado pelo horário de verão
          if (ms > fromMs) out.push(ms);
          if (out.length >= count) return out;
        }
      }
    }
    d++;
    if (d > daysIn(y, m)) {
      d = 1;
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ descrição (códigos)

export type Times =
  | { kind: "list"; times: [number, number][] } // poucas combinações hora:minuto
  | { kind: "everyMinute"; hours: number[] | null }
  | { kind: "minuteStep"; step: number; hours: number[] | null }
  | { kind: "minutesPast"; minutes: number[]; hours: number[] | null };

export interface Description {
  times: Times;
  /** null = todo dia do mês. */
  dom: number[] | null;
  /** null = toda semana. */
  dow: number[] | null;
  /** null = todo mês. */
  month: number[] | null;
  dayRule: "or" | "and";
}

/** Estrutura para a página montar a frase no idioma atual. */
export function describe(s: Schedule): Description {
  const fullHours = s.hour.length === 24;
  const fullMinutes = s.minute.length === 60;
  const hours = fullHours ? null : s.hour;
  let times: Times;
  const step = compact(s.minute, "minute").match(/^\*\/(\d+)$/);
  if (fullMinutes) times = { kind: "everyMinute", hours };
  else if (step) times = { kind: "minuteStep", step: Number(step[1]), hours };
  else if (!fullHours && s.hour.length * s.minute.length <= 6) times = { kind: "list", times: s.hour.flatMap((h) => s.minute.map((m) => [h, m] as [number, number])) };
  else times = { kind: "minutesPast", minutes: s.minute, hours };
  return {
    times,
    dom: s.domStar || s.dom.length === 31 ? null : s.dom,
    dow: s.dowStar || s.dow.length === 7 ? null : s.dow,
    month: s.month.length === 12 ? null : s.month,
    dayRule: s.dayRule,
  };
}

// ------------------------------------------------------------------ trechos por campo

export interface Segment {
  text: string;
  /** Campo do cron a que o trecho corresponde (null: espaço, separador, segundos, ano, fuso…). */
  field: FieldName | null;
}

/**
 * Divide o texto em trechos com o campo de cada um, cobrindo o texto inteiro (para destacar o
 * campo sob o cursor). Cron: as 5 palavras. systemd: dia da semana, data (ano-mês-dia) e hora
 * (hora:minuto:segundo). Atalhos (@daily, "daily") não têm campos.
 */
export function segments(text: string, dialect: "cron" | "systemd"): Segment[] {
  const out: Segment[] = [];
  let word = 0;
  for (const part of text.split(/(\s+)/)) {
    if (part === "") continue;
    if (/^\s+$/.test(part)) {
      out.push({ text: part, field: null });
      continue;
    }
    if (dialect === "cron") {
      out.push({ text: part, field: part.startsWith("@") ? null : (FIELDS[word] ?? null) });
      word++;
      continue;
    }
    const sub = (pieces: string[], sep: string, fields: (FieldName | null)[]) =>
      pieces.forEach((p, i) => {
        if (i > 0) out.push({ text: sep, field: null });
        out.push({ text: p, field: fields[i] ?? null });
      });
    if (part.includes(":")) sub(part.split(":"), ":", ["hour", "minute", null]);
    else if (/^[a-z]/i.test(part)) {
      // dia da semana ("Mon..Fri"); atalhos e fusos ficam sem campo
      const isDay = part.split(/,|\.\./).every((n) => DAYS.includes(n.slice(0, 3).toLowerCase()));
      out.push({ text: part, field: isDay ? "dow" : null });
    } else if (part.includes("-")) {
      const pieces = part.split("-");
      sub(pieces, "-", pieces.length === 3 ? [null, "month", "dom"] : ["month", "dom"]);
    } else out.push({ text: part, field: null });
  }
  return out;
}
