// Listas de palavras das frases-senha (data/wordlists/, fontes e licenças no README de lá).
// Carregadas sob demanda: só a lista escolhida é baixada (~25 KB comprimida).
import type { WordlistId } from "./password";

const loaders: Record<WordlistId, () => Promise<{ default: string }>> = {
  en: () => import("../../../data/wordlists/en.txt?raw"),
  pt: () => import("../../../data/wordlists/pt.txt?raw"),
  es: () => import("../../../data/wordlists/es.txt?raw"),
};

export const parseList = (text: string) => text.split("\n").map((w) => w.trim()).filter(Boolean);

const cache = new Map<WordlistId, Promise<string[]>>();

export function loadWordlist(id: WordlistId): Promise<string[]> {
  if (!cache.has(id)) cache.set(id, loaders[id]().then((m) => parseList(m.default)));
  return cache.get(id)!;
}
