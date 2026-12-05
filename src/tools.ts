// Catálogo de ferramentas: alimenta a página inicial (cartões e busca) e o cabeçalho
// de cada ferramenta. Uma entrada por página/grupo em src/pages/.

import { currencyInfo, indices } from "./lib/indices";

export type Category = "fin" | "dev" | "date";

export const categories: Record<Category, { name: string }> = {
  fin: { name: "Finanças" },
  dev: { name: "Dev e texto" },
  date: { name: "Datas" },
};

/** Atalho que a busca da página inicial encontra (sub-ferramenta, índice etc.). */
export interface Shortcut {
  label: string;
  href: string;
  keywords?: string;
  /** Linha de baixo no resultado da busca; sem ela, o nome da ferramenta. */
  hint?: string;
  /** Aparece como link no cartão da página inicial. */
  featured?: boolean;
}

// Um atalho por índice, gerado do catálogo: todo índice novo já entra na busca, com o país.
const extraKeywords: Record<string, string> = {
  "igp-m": "aluguel igpm",
  inpc: "salário inss",
  "incc-di": "imóvel construção",
  "incc-m": "imóvel planta construção",
  "ipca-e": "precatório judicial",
  "cpi-u": "dólar usd eua",
  "hicp-ea": "euro eur europa",
  "inpc-mx": "mexico peso mxn",
};
const featuredIndices = ["ipca", "igp-m", "cpi-u"];
const inflationShortcuts: Shortcut[] = indices.map((i) => {
  const c = currencyInfo[i.currency];
  return {
    label: `Correção pelo ${i.pickerName ?? i.name}`,
    href: `/inflacao/?i=${i.slug}`,
    hint: `Inflação · ${c.country}`,
    keywords: [i.name, i.fullName, i.description, i.uses.join(" "), c.country, c.name, c.code, extraKeywords[i.slug] ?? ""].join(" "),
    featured: featuredIndices.includes(i.slug),
  };
});

export interface Tool {
  slug: string; // /<slug>/
  name: string;
  description: string;
  category: Category;
  icon: string; // nome do ícone Tabler
  shortcuts: Shortcut[];
}

export const tools: Tool[] = [
  {
    slug: "inflacao",
    name: "Inflação",
    description: "Corrija valores pela inflação: IPCA, IGP-M, INCC e outros índices do Brasil, CPI dos EUA, HICP do euro e INPC do México.",
    category: "fin",
    icon: "trending-up",
    shortcuts: inflationShortcuts,
  },
  {
    slug: "conversores",
    name: "Conversores",
    description: "JSON ↔ YAML, Base64 e URL encode, nos dois sentidos, enquanto você digita.",
    category: "dev",
    icon: "arrows-exchange",
    shortcuts: [
      { label: "JSON ↔ YAML", href: "/conversores/json-yaml/", keywords: "json yaml yml converter formatar" },
      { label: "Base64", href: "/conversores/base64/", keywords: "base64 codificar decodificar encode decode" },
      { label: "URL encode", href: "/conversores/url/", keywords: "url encode decode percent querystring" },
    ],
  },
  {
    slug: "data-hora",
    name: "Data e hora",
    description: "Timestamp Unix e ISO, diferença entre datas com dias úteis e fusos horários para marcar reunião.",
    category: "date",
    icon: "calendar-time",
    shortcuts: [
      { label: "Conversor de timestamp", href: "/data-hora/timestamp/", keywords: "timestamp unix epoch iso data" },
      { label: "Diferença entre datas", href: "/data-hora/diferenca/", keywords: "diferença datas dias úteis prazo feriados somar horas" },
      { label: "Fusos horários", href: "/data-hora/fusos/", keywords: "fuso horário reunião timezone cidades" },
    ],
  },
];

export const toolBySlug = (slug: string) => tools.find((t) => t.slug === slug)!;
