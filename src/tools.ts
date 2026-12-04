// Catálogo de ferramentas — alimenta a página inicial. Uma entrada por página em src/pages/.
export interface Tool {
  slug: string;
  name: string;
  description: string;
  tags: string[];
}

export const tools: Tool[] = [
  {
    slug: "ipca",
    name: "Correção pelo IPCA",
    description: "Atualize um valor pela inflação oficial entre dois meses, com o detalhamento mês a mês.",
    tags: ["finanças", "inflação"],
  },
];
