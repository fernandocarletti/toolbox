// Índices de inflação suportados. Compartilhado pelo script de atualização
// (scripts/update-indices.ts) e pela página — por isso sem imports de JSON aqui.
// Todos vêm do SGS do Banco Central (variação % mensal), que espelha IBGE/FGV/Fipe.
//
// Textos conferidos nas fontes oficiais em dez/2026 (IBGE: notas metodológicas do
// IPCA/INPC; FGV: Portal da Inflação; Fipe: página do IPC). Ao editar, prefira ser
// genérico a arriscar um detalhe não confirmado.

export interface IndexInfo {
  slug: string; // nome do arquivo em data/indices/ e valor de ?i= na URL
  name: string;
  fullName: string;
  publisher: "IBGE" | "FGV" | "Fipe";
  sgs: number;
  /** Uma linha: para que serve. Aparece na lista de escolha. */
  description: string;
  /** O que o índice mede. */
  measures: string;
  /** Quem/onde: público e abrangência geográfica. */
  coverage: string;
  /** Janela de coleta de preços. */
  collection: string;
  /** Quando sai. */
  release: string;
  /** Usos mais comuns. */
  uses: string[];
  /** Página oficial com a metodologia. */
  url: string;
}

const IBGE_IPCA = "https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9256-indice-nacional-de-precos-ao-consumidor-amplo.html";
const IBGE_INPC = "https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9258-indice-nacional-de-precos-ao-consumidor.html";
const IBGE_IPCA15 = "https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9260-indice-nacional-de-precos-ao-consumidor-amplo-15.html";
const FGV = "https://portal-da-inflacao-ibre.fgv.br";
const FIPE = "https://www.fipe.org.br/pt-br/indices/ipc/";

const IGP_MEASURES =
  "Média ponderada de três índices: preços ao produtor (IPA, 60%), ao consumidor (IPC, 30%) e da construção civil (INCC, 10%). Por pesar muito o atacado, sente rápido câmbio e commodities.";

export const indices: readonly IndexInfo[] = [
  {
    slug: "ipca",
    name: "IPCA",
    fullName: "Índice Nacional de Preços ao Consumidor Amplo",
    publisher: "IBGE",
    sgs: 433,
    description: "Inflação oficial do Brasil",
    measures: "Preços de uma cesta de produtos e serviços consumidos pelas famílias: alimentação, moradia, transporte, saúde, educação etc.",
    coverage: "Famílias com renda de 1 a 40 salários mínimos, em áreas urbanas de regiões metropolitanas e capitais de todo o país.",
    collection: "Do 1º ao último dia do mês de referência.",
    release: "Por volta do dia 10 do mês seguinte.",
    uses: ["Meta de inflação do Banco Central", "Tesouro IPCA+ e debêntures", "Correção de contratos em geral"],
    url: IBGE_IPCA,
  },
  {
    slug: "ipca-15",
    name: "IPCA-15",
    fullName: "Índice Nacional de Preços ao Consumidor Amplo 15",
    publisher: "IBGE",
    sgs: 7478,
    description: "Prévia do IPCA",
    measures: "Mesma cesta e mesmas famílias do IPCA, com a coleta deslocada em meio mês. Sai antes do IPCA e antecipa a tendência.",
    coverage: "Famílias com renda de 1 a 40 salários mínimos, nas mesmas áreas do IPCA.",
    collection: "Do dia 16 do mês anterior ao dia 15 do mês de referência.",
    release: "Na segunda quinzena do próprio mês de referência, antes do IPCA.",
    uses: ["Prévia da inflação oficial", "Base do IPCA-E (acumulado por trimestre)"],
    url: IBGE_IPCA15,
  },
  {
    slug: "inpc",
    name: "INPC",
    fullName: "Índice Nacional de Preços ao Consumidor",
    publisher: "IBGE",
    sgs: 188,
    description: "Salário mínimo, INSS e dissídios",
    measures: "Mesma cesta do IPCA, com pesos das famílias de renda mais baixa (pesa mais alimentação, menos serviços).",
    coverage: "Famílias com renda de 1 a 5 salários mínimos, nas mesmas áreas do IPCA.",
    collection: "Do 1º ao último dia do mês de referência.",
    release: "Junto com o IPCA, por volta do dia 10 do mês seguinte.",
    uses: ["Reajuste do salário mínimo", "Benefícios do INSS acima do mínimo", "Dissídios e acordos trabalhistas"],
    url: IBGE_INPC,
  },
  {
    slug: "ipca-e",
    name: "IPCA-E",
    fullName: "IPCA Especial",
    publisher: "IBGE",
    sgs: 10764,
    description: "Precatórios e débitos judiciais",
    measures: "IPCA-15 acumulado por trimestre. O IPCA-15 usa a cesta do IPCA com coleta deslocada em meio mês.",
    coverage: "Mesma do IPCA: famílias com renda de 1 a 40 salários mínimos.",
    collection: "Do dia 16 do mês anterior ao dia 15 do mês de referência (IPCA-15).",
    release: "Trimestral: em março, junho, setembro e dezembro, junto com o IPCA-15. Por isso costuma ter menos meses que os outros índices.",
    uses: ["Correção de condenações judiciais e precatórios", "Contratos com a administração pública"],
    url: IBGE_IPCA15,
  },
  {
    slug: "igp-m",
    name: "IGP-M",
    fullName: "Índice Geral de Preços – Mercado",
    publisher: "FGV",
    sgs: 189,
    description: "Aluguéis e contratos",
    measures: IGP_MEASURES,
    coverage: "Nacional; preços no atacado, no varejo e na construção.",
    collection: "Do dia 21 do mês anterior ao dia 20 do mês de referência.",
    release: "No fim do próprio mês de referência.",
    uses: ["Reajuste de aluguéis", "Tarifas de energia e telefonia", "Contratos privados em geral"],
    url: FGV,
  },
  {
    slug: "igp-di",
    name: "IGP-DI",
    fullName: "Índice Geral de Preços – Disponibilidade Interna",
    publisher: "FGV",
    sgs: 190,
    description: "Contratos antigos; série desde 1944",
    measures: IGP_MEASURES,
    coverage: "Nacional; preços no atacado, no varejo e na construção.",
    collection: "Do 1º ao último dia do mês de referência.",
    release: "Início do mês seguinte.",
    uses: ["Contratos mais antigos e de longo prazo", "Séries históricas longas (desde 1944)"],
    url: FGV,
  },
  {
    slug: "igp-10",
    name: "IGP-10",
    fullName: "Índice Geral de Preços – 10",
    publisher: "FGV",
    sgs: 7447,
    description: "IGP com coleta até o dia 10",
    measures: IGP_MEASURES,
    coverage: "Nacional; preços no atacado, no varejo e na construção.",
    collection: "Do dia 11 do mês anterior ao dia 10 do mês de referência.",
    release: "Por volta do dia 15 do próprio mês de referência — o primeiro IGP do mês.",
    uses: ["Alguns contratos privados", "Antecipa a tendência do IGP-M e do IGP-DI"],
    url: FGV,
  },
  {
    slug: "ipc-br",
    name: "IPC-Brasil",
    fullName: "Índice de Preços ao Consumidor – Brasil",
    publisher: "FGV",
    sgs: 191,
    description: "Inflação ao consumidor medida pela FGV",
    measures: "Preços de uma cesta de consumo das famílias; é o componente de consumidor (30%) dos IGPs.",
    coverage: "Famílias com renda de 1 a 33 salários mínimos, nas principais capitais do país.",
    collection: "Do 1º ao último dia do mês de referência.",
    release: "Início do mês seguinte.",
    uses: ["Alternativa ao IPCA em contratos", "Comparação com a inflação do IBGE"],
    url: FGV,
  },
  {
    slug: "ipc-fipe",
    name: "IPC-Fipe",
    fullName: "Índice de Preços ao Consumidor da Fipe",
    publisher: "Fipe",
    sgs: 193,
    description: "Inflação na cidade de São Paulo",
    measures: "Preços de uma cesta de consumo das famílias paulistanas.",
    coverage: "Famílias com renda de 1 a 10 salários mínimos, só no município de São Paulo.",
    collection: "Mês de referência (a Fipe também divulga prévias quadrissemanais).",
    release: "Início do mês seguinte.",
    uses: ["Contratos da Prefeitura de São Paulo", "Contratos e aluguéis na cidade de São Paulo"],
    url: FIPE,
  },
  {
    slug: "incc-di",
    name: "INCC-DI",
    fullName: "Índice Nacional de Custo da Construção – Disponibilidade Interna",
    publisher: "FGV",
    sgs: 192,
    description: "Custo da construção; série desde 1944",
    measures: "Custo de construir habitações: materiais, equipamentos, serviços e mão de obra. É o componente de construção (10%) do IGP-DI.",
    coverage: "Principais capitais do país.",
    collection: "Do 1º ao último dia do mês de referência.",
    release: "Início do mês seguinte, junto com o IGP-DI.",
    uses: ["Contratos de construção", "Imóveis na planta (alguns contratos)"],
    url: FGV,
  },
  {
    slug: "incc-m",
    name: "INCC-M",
    fullName: "Índice Nacional de Custo da Construção – Mercado",
    publisher: "FGV",
    sgs: 7456,
    description: "Parcelas de imóveis na planta",
    measures: "Custo de construir habitações: materiais, equipamentos, serviços e mão de obra. É o componente de construção (10%) do IGP-M.",
    coverage: "Principais capitais do país.",
    collection: "Do dia 21 do mês anterior ao dia 20 do mês de referência.",
    release: "No fim do próprio mês de referência.",
    uses: ["Parcelas de imóveis na planta até a entrega das chaves", "Orçamentos e contratos de obras"],
    url: FGV,
  },
];

export const DEFAULT_INDEX = "ipca";

export function indexBySlug(slug: string): IndexInfo | undefined {
  return indices.find((i) => i.slug === slug);
}
