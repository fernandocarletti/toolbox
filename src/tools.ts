// Catálogo de ferramentas: alimenta a página inicial (cartões e busca) e o cabeçalho
// de cada ferramenta. Uma entrada por página/grupo em src/pages/.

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
}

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
    description: "Corrija valores pela inflação: IPCA, IGP-M, INCC e outros índices do Brasil, CPI dos EUA e HICP do euro.",
    category: "fin",
    icon: "trending-up",
    shortcuts: [
      { label: "Correção pelo IPCA", href: "/inflacao/?i=ipca", keywords: "ipca inflação oficial correção monetária" },
      { label: "Correção pelo IGP-M", href: "/inflacao/?i=igp-m", keywords: "igpm igp-m aluguel reajuste" },
      { label: "Correção pelo INPC", href: "/inflacao/?i=inpc", keywords: "inpc salário inss" },
      { label: "Correção pelo INCC", href: "/inflacao/?i=incc-m", keywords: "incc construção imóvel planta" },
      { label: "Correção pelo IPCA-E", href: "/inflacao/?i=ipca-e", keywords: "ipca-e precatório judicial" },
      { label: "Inflação dos EUA (CPI)", href: "/inflacao/?i=cpi-u", keywords: "cpi dólar usd estados unidos eua" },
      { label: "Inflação do euro (HICP)", href: "/inflacao/?i=hicp-ea", keywords: "hicp euro eur europa" },
    ],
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
