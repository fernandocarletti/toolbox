// Catálogo de ferramentas — alimenta a página inicial. Uma entrada por página em src/pages/.
export interface Tool {
  slug: string;
  name: string;
  description: string;
  tags: string[];
}

export const tools: Tool[] = [
  {
    slug: "inflacao",
    name: "Inflação",
    description: "Corrija um valor pela inflação entre dois meses: IPCA, IGP-M, INCC e outros índices brasileiros, CPI dos EUA e HICP do euro.",
    tags: ["finanças", "inflação"],
  },
  {
    slug: "conversores",
    name: "Conversores",
    description: "JSON ↔ YAML, Base64 e URL encode, nos dois sentidos, enquanto você digita.",
    tags: ["dev", "texto"],
  },
  {
    slug: "data-hora",
    name: "Data e hora",
    description: "Timestamp Unix e ISO, diferença entre datas com dias úteis e fusos horários para marcar reunião.",
    tags: ["datas", "dev"],
  },
];
