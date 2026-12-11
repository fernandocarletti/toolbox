// Busca de ferramentas e atalhos (página inicial e paleta Ctrl/Cmd+K). Sem DOM.
// Os itens já vêm com o rótulo e a dica nos três idiomas (montados no build), então a
// paleta funciona em qualquer página sem carregar os dicionários de todas as ferramentas.

export type Lang = "en" | "pt" | "es";

export interface SearchItem {
  href: string;
  /** Categoria (cor do ponto). */
  cat: string;
  label: Record<Lang, string>;
  hint: Record<Lang, string>;
  /** Palavras extras, já nos três idiomas. */
  keywords: string;
  /** Ferramenta inteira (não um atalho): é o que a paleta lista sem busca. */
  tool: boolean;
}

/** Minúsculas e sem acentos: "Previdência" casa com "previdencia". */
export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Itens que contêm todas as palavras (no rótulo, na dica ou nas palavras-chave, em
 * qualquer idioma). Ordem: rótulo começando pela primeira palavra, depois rótulo que a
 * contém, depois o resto; ferramentas antes de atalhos no empate; senão, a ordem original.
 * Um destino aparece uma vez só: quando a ferramenta e um atalho dela abrem a mesma página
 * (o atalho principal de uma ferramenta, o conversor padrão), fica o mais bem colocado.
 */
export function search(items: SearchItem[], query: string, lang: Lang, limit = 8): SearchItem[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return items
    .map((it, i) => {
      const l = norm(it.label[lang]);
      const hay = norm(`${it.label[lang]} ${it.hint[lang]} ${it.keywords}`);
      if (!words.every((w) => hay.includes(w))) return null;
      const score = (l.startsWith(words[0]) ? 0 : l.includes(words[0]) ? 2 : 4) + (it.tool ? 0 : 1);
      return { it, score, i };
    })
    .filter((x): x is { it: SearchItem; score: number; i: number } => x !== null)
    .sort((a, b) => a.score - b.score || a.i - b.i)
    .filter((x, k, all) => all.findIndex((y) => y.it.href === x.it.href) === k)
    .slice(0, limit)
    .map((x) => x.it);
}
