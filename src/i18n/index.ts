// Idiomas sem idioma na URL: a página é gerada em inglês com chaves (data-t) e o
// navegador troca os textos antes de mostrar a página (ver o script inline em Base.astro).
// Dicionários: um por área (common, inflation…), registrados com `extend`; a página só
// baixa as áreas que importa. Falta de tradução cai no inglês e, por fim, na própria chave.

export type Locale = "en" | "pt" | "es";

export const locales: Record<Locale, { tag: string; label: string; short: string }> = {
  en: { tag: "en-US", label: "English", short: "EN" },
  pt: { tag: "pt-BR", label: "Português", short: "PT" },
  es: { tag: "es-MX", label: "Español", short: "ES" },
};
export const LOCALES = Object.keys(locales) as Locale[];
export const STORE_KEY = "toolbox.lang";

type Dict = Record<string, string>;
const dicts: Record<Locale, Dict> = { en: {}, pt: {}, es: {} };

/** Só para testes: os dicionários carregados. */
export const _dicts = dicts;

export function extend(entries: Record<Locale, Dict>) {
  for (const l of LOCALES) Object.assign(dicts[l], entries[l]);
}

const isLocale = (x: unknown): x is Locale => typeof x === "string" && x in locales;

let current: Locale =
  typeof document !== "undefined" && isLocale(document.documentElement.dataset.lang) ? document.documentElement.dataset.lang : "en";

export const getLocale = () => current;

/**
 * Idioma do build (SSR): cada página de /pt/ e /es/ chama isto no início do frontmatter
 * para sair já traduzida. O Astro gera as páginas uma de cada vez (build.concurrency = 1).
 */
export function setBuildLocale(l: Locale) {
  if (typeof document === "undefined") current = l;
}
/** Etiqueta BCP 47 para Intl (en-US, pt-BR, es-MX). */
export const tag = (l: Locale = current) => locales[l].tag;

export type Params = Record<string, string | number>;

/** A chave existe (no idioma ou em inglês)? */
export const has = (key: string, l: Locale = current) => key in dicts[l] || key in dicts.en;

/** Texto traduzido; {nome} é trocado pelos parâmetros. */
export function t(key: string, params?: Params, l: Locale = current): string {
  const s = dicts[l][key] ?? dicts.en[key] ?? key;
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s;
}

/** Lista separada por "|" no dicionário (ex.: usos de um índice). */
export const tList = (key: string, l: Locale = current) => t(key, undefined, l).split("|").filter(Boolean);

/**
 * Traduz o HTML gerado no build:
 * - data-t="chave" (+ data-t-params='{"x":1}') → textContent
 * - data-t-attr="placeholder:chave;aria-label:chave2" → atributos
 */
export function applyDom(root: ParentNode = document) {
  // Chave ainda sem dicionário carregado (cada página registra o seu): deixa o texto do build.
  for (const el of root.querySelectorAll<HTMLElement>("[data-t]")) {
    if (!has(el.dataset.t!)) continue;
    const p = el.dataset.tParams ? (JSON.parse(el.dataset.tParams) as Params) : undefined;
    el.textContent = t(el.dataset.t!, p);
  }
  // listas "a|b|c" (data-list="chave") viram um <li> por item
  for (const el of root.querySelectorAll<HTMLElement>("[data-list]")) {
    if (!has(el.dataset.list!)) continue;
    el.replaceChildren(
      ...tList(el.dataset.list!).map((x) => {
        const li = document.createElement("li");
        li.textContent = x;
        return li;
      }),
    );
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-t-attr]")) {
    for (const pair of el.dataset.tAttr!.split(";")) {
      const [attr, key] = pair.split(":");
      if (attr && key && has(key.trim())) el.setAttribute(attr.trim(), t(key.trim()));
    }
  }
}

/** Troca de idioma: grava a escolha, retraduz a página e avisa os scripts (evento "localechange"). */
export function setLocale(l: Locale) {
  if (!isLocale(l) || l === current) return;
  current = l;
  const d = document.documentElement;
  d.dataset.lang = l;
  d.lang = tag(l);
  try {
    localStorage.setItem(STORE_KEY, l);
    // a escolha explícita vence o idioma da visita (quem chegou por /pt/ ou /es/)
    sessionStorage.removeItem("toolbox.lang.session");
  } catch {
    /* sem armazenamento: vale só para esta visita */
  }
  applyDom();
  window.dispatchEvent(new CustomEvent("localechange", { detail: l }));
}

/** Atalho para quem re-renderiza quando o idioma muda. */
export const onLocaleChange = (fn: () => void) => window.addEventListener("localechange", fn);
