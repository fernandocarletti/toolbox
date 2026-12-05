// Índice de busca (ferramentas + atalhos) com os textos já traduzidos nos três idiomas.
// Usado no build: embutido na página inicial e publicado em /search.json para a paleta
// Ctrl/Cmd+K das outras páginas.
import { LOCALES, t, type Locale } from "./i18n";
import type { SearchItem } from "./lib/search";
import { toolHref, tools } from "./tools";

const inAll = (key: string, params?: Record<string, string>) =>
  Object.fromEntries(
    LOCALES.map((l) => {
      // parâmetros que são chaves de dicionário (ex.: país) também são traduzidos
      const p = params && Object.fromEntries(Object.entries(params).map(([k, v]) => [k, t(v, undefined, l)]));
      return [l, t(key, p, l)];
    }),
  ) as Record<Locale, string>;

export function buildSearchIndex(): SearchItem[] {
  return tools.flatMap((x) => [
    {
      href: toolHref(x.slug),
      cat: x.category,
      label: inAll(`tool.${x.slug}.name`),
      hint: inAll(`tool.${x.slug}.description`),
      keywords: "",
      tool: true,
    },
    ...x.shortcuts.map((s) => ({
      href: s.href,
      cat: x.category,
      label: inAll(s.labelKey, s.labelParams),
      hint: inAll(s.hintKey ?? `tool.${x.slug}.name`, s.hintParams),
      keywords: s.keywords,
      tool: false,
    })),
  ]);
}
