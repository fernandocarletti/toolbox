// Carrega a série de um índice sob demanda: o Vite gera um chunk por JSON,
// então a página só baixa o índice escolhido.
import type { Month, Series } from "./inflation";

type File = { months: [string, number][]; estimated?: string[] };
const files = import.meta.glob<File>("../../data/indices/*.json", { import: "default" });

export interface LoadedSeries {
  months: Series;
  /** Meses com variação estimada (ex.: CPI-U out/2025, sem coleta). */
  estimated: ReadonlySet<Month>;
}

export async function loadSeries(slug: string): Promise<LoadedSeries> {
  const load = files[`../../data/indices/${slug}.json`];
  if (!load) throw new Error(`índice sem dados: ${slug}`);
  const f = await load();
  return { months: f.months, estimated: new Set(f.estimated ?? []) };
}
