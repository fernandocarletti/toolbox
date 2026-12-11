// Contagem de uso anônima: o navegador manda um evento pequeno para /e (mesmo domínio) e o
// Worker grava no Workers Analytics Engine. Sem cookie, sem identificador, sem nada do que foi
// digitado: só nomes de evento e valores de listas fechadas, conferidas no navegador e de novo
// no Worker (src/lib/analytics-server.ts, que tem as listas que só o servidor precisa).
// Este arquivo vai para todas as páginas: fica pequeno. Sem DOM.
import { converters } from "./converters/registry";
import { dateTools } from "./datetime/tools";
import { indices } from "./indices";
import { LABOR_MODES } from "./labor/modes";

/** Eventos aceitos e os campos de cada um (no máximo dois, gravados em blob5 e blob6). */
export const EVENTS = {
  /** Página aberta. ref = de onde veio o visitante, por nome fixo (REF_SOURCES), "other" ou vazio. */
  view: ["ref"],
  /** Primeira interação com a ferramenta nesta vista (tecla num campo, botão, escolha). */
  use: [],
  /** Algo copiado. what = "link" (o endereço da página) ou "text" (resultado, tabela…). */
  copy: ["what"],
  /** Uma escolha que importa na ferramenta (índice da inflação, provedor das sub-redes…). */
  option: ["key", "value"],
  /** Idioma trocado no seletor. */
  lang: ["to"],
  /** Busca Ctrl/Cmd+K aberta. via = "key" ou "button". */
  palette: ["via"],
} as const satisfies Record<string, readonly string[]>;

export type EventName = keyof typeof EVENTS;

/** Ferramentas (primeiro pedaço do caminho). Conferido contra src/tools.ts nos testes. */
export const TOOLS = [
  "home",
  "404",
  "inflation",
  "mortgage",
  "fixed-income",
  "compound-interest",
  "rent-or-buy",
  "amortize-or-invest",
  "salary",
  "clt-vs-pj",
  "pj-tax-regime",
  "labor",
  "loan",
  "consortium",
  "converters",
  "cron",
  "chmod",
  "http-status",
  "hash",
  "uuid",
  "password",
  "cpf-cnpj",
  "subnets",
  "date-time",
  "about",
] as const;

/** Sub-páginas aceitas por ferramenta (segundo pedaço do caminho). */
export const SUBS: Record<string, readonly string[]> = {
  converters: converters.map((c) => c.slug),
  "date-time": dateTools.map((d) => d.slug),
  inflation: indices.map((i) => i.slug),
  "cpf-cnpj": ["validate", "generate"],
  labor: LABOR_MODES,
  consortium: ["cancel"],
};

export const DEVICES = ["mobile", "desktop"] as const;
export type Device = (typeof DEVICES)[number];

/**
 * De onde vêm os visitantes: um nome fixo por fonte conhecida (por sufixo do domínio); o resto
 * é "other". Assim nenhum domínio vindo de fora (pessoal, interno, inventado) é gravado.
 * A ordem importa: o primeiro que casar ganha (gemini antes de google).
 */
export const REF_SOURCES: readonly [string, readonly string[]][] = [
  ["gemini", ["gemini.google.com"]],
  ["google", ["google.*"]],
  ["bing", ["bing.com"]],
  ["duckduckgo", ["duckduckgo.com"]],
  ["yahoo", ["yahoo.*"]],
  ["yandex", ["yandex.*"]],
  ["ecosia", ["ecosia.org"]],
  ["brave", ["search.brave.com"]],
  ["chatgpt", ["chatgpt.com", "openai.com"]],
  ["perplexity", ["perplexity.ai"]],
  ["claude", ["claude.ai"]],
  ["copilot", ["copilot.microsoft.com"]],
  ["github", ["github.com", "github.io"]],
  ["stackoverflow", ["stackoverflow.com", "stackexchange.com"]],
  ["reddit", ["reddit.com"]],
  ["hackernews", ["news.ycombinator.com"]],
  ["lobsters", ["lobste.rs"]],
  ["devto", ["dev.to"]],
  ["medium", ["medium.com"]],
  ["linkedin", ["linkedin.com", "lnkd.in"]],
  ["x", ["x.com", "twitter.com", "t.co"]],
  ["bluesky", ["bsky.app"]],
  ["facebook", ["facebook.com", "fb.com"]],
  ["instagram", ["instagram.com"]],
  ["whatsapp", ["whatsapp.com", "whatsapp.net", "wa.me"]],
  ["telegram", ["t.me", "telegram.org"]],
  ["youtube", ["youtube.com", "youtu.be"]],
];
export const REFS = ["", "other", ...REF_SOURCES.map(([name]) => name)];

export interface TrackEvent {
  name: EventName;
  device?: Device;
  /** Primeiro pedaço do caminho ("subnets", "converters"; "home" na página inicial). */
  tool: string;
  /** Segundo pedaço ("json-yaml" em /converters/json-yaml/), ou vazio. */
  sub: string;
  lang: string;
  props: string[];
}

/** O que o navegador manda (chaves curtas para o corpo ficar pequeno). */
export interface Payload {
  n: string;
  t: string;
  s?: string;
  l: string;
  p?: Record<string, string>;
  /** Aparelho visto pelo navegador (toque como meio principal), só no `view`. */
  d?: Device;
}

export const MAX_BODY = 512;

/**
 * Ferramenta e sub a partir do caminho (sem o prefixo /pt ou /es). Qualquer coisa fora das
 * listas vira "404": um endereço digitado errado (que pode ter um CPF, um token…) nunca é gravado.
 */
export function toolOf(pathname: string): { tool: string; sub: string } {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "pt" || parts[0] === "es") parts.shift();
  const tool = parts[0] ?? "home";
  if (!(TOOLS as readonly string[]).includes(tool) || tool === "home" || tool === "404") return { tool: parts.length ? "404" : "home", sub: "" };
  const sub = parts[1] ?? "";
  if (parts.length > 2 || (sub && !SUBS[tool]?.includes(sub))) return { tool: "404", sub: "" };
  return { tool, sub };
}

/** O domínio casa com o padrão ("x.com" ou subdomínio; "google.*" = google.<qualquer sufixo>). */
function matches(host: string, pattern: string): boolean {
  if (pattern.endsWith(".*")) {
    const base = pattern.slice(0, -2);
    return new RegExp(`(^|\\.)${base.replace(/\./g, "\\.")}\\.[a-z]{2,3}(\\.[a-z]{2})?$`).test(host);
  }
  return host === pattern || host.endsWith(`.${pattern}`);
}

/** De onde veio o visitante: nome fixo da fonte, "other" para outro site, "" se direto ou interno. */
export function refOf(referrer: string, host: string): string {
  try {
    const u = new URL(referrer);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    const h = u.hostname.toLowerCase();
    if (!h || h === host.toLowerCase()) return "";
    for (const [name, patterns] of REF_SOURCES) if (patterns.some((p) => matches(h, p))) return name;
    return "other";
  } catch {
    return "";
  }
}
