// Carrega a série de um índice sob demanda: o Vite gera um chunk por JSON,
// então a página só baixa o índice escolhido.
import type { Series } from "./inflation";

const files = import.meta.glob<{ months: [string, number][] }>("../../data/indices/*.json", { import: "default" });

export async function loadSeries(slug: string): Promise<Series> {
  const load = files[`../../data/indices/${slug}.json`];
  if (!load) throw new Error(`índice sem dados: ${slug}`);
  return (await load()).months;
}
