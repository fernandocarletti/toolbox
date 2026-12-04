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
    description: "Corrija um valor por IPCA, INPC, IGP-M, INCC e outros índices entre dois meses, com o detalhamento mês a mês.",
    tags: ["finanças", "inflação"],
  },
];
