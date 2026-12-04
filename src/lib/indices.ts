// Índices de inflação suportados. Compartilhado pelo script de atualização
// (scripts/update-indices.ts) e pela página — por isso sem imports de JSON aqui.
// Todos vêm do SGS do Banco Central (variação % mensal), que espelha IBGE/FGV/Fipe.

export interface IndexInfo {
  slug: string; // nome do arquivo em data/indices/ e valor de ?i= na URL
  name: string;
  publisher: "IBGE" | "FGV" | "Fipe";
  sgs: number;
  description: string;
}

export const indices: readonly IndexInfo[] = [
  { slug: "ipca", name: "IPCA", publisher: "IBGE", sgs: 433, description: "Inflação oficial do Brasil (meta do BC)." },
  { slug: "inpc", name: "INPC", publisher: "IBGE", sgs: 188, description: "Famílias com renda de 1 a 5 salários mínimos; reajuste de salários e benefícios." },
  { slug: "ipca-e", name: "IPCA-E", publisher: "IBGE", sgs: 10764, description: "IPCA-15 acumulado por trimestre; usado em precatórios e débitos judiciais." },
  { slug: "igp-m", name: "IGP-M", publisher: "FGV", sgs: 189, description: "Reajuste de aluguéis e contratos." },
  { slug: "igp-di", name: "IGP-DI", publisher: "FGV", sgs: 190, description: "Índice geral de preços, série mais longa da FGV." },
  { slug: "ipc-br", name: "IPC-Brasil", publisher: "FGV", sgs: 191, description: "Preços ao consumidor medidos pela FGV." },
  { slug: "ipc-fipe", name: "IPC-Fipe", publisher: "Fipe", sgs: 193, description: "Preços ao consumidor na cidade de São Paulo." },
  { slug: "incc-di", name: "INCC-DI", publisher: "FGV", sgs: 192, description: "Custo da construção civil (disponibilidade interna)." },
  { slug: "incc-m", name: "INCC-M", publisher: "FGV", sgs: 7456, description: "Custo da construção civil; reajuste de imóveis na planta." },
];

export const DEFAULT_INDEX = "ipca";

export function indexBySlug(slug: string): IndexInfo | undefined {
  return indices.find((i) => i.slug === slug);
}
