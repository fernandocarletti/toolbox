// Índices de inflação suportados. Compartilhado pelo script de atualização
// (scripts/update-indices.ts) e pela página — por isso sem imports de JSON aqui.
// Brasil: SGS do Banco Central (variação % mensal, espelha IBGE/FGV/Fipe).
// EUA: CPI-U direto da API pública do BLS. Zona do euro: HICP do Eurostat. México: INPC do
// INEGI pela API SIE do Banxico (série SP1; exige token gratuito em BANXICO_TOKEN), com a
// API pública da OCDE como alternativa sem token. Esses três são publicados como
// número-índice; o script converte para variação % mensal.
//
// Textos conferidos nas fontes oficiais em dez/2026 (IBGE: notas metodológicas do
// IPCA/INPC; FGV: Portal da Inflação; Fipe: página do IPC; BLS; Eurostat). Ao
// editar, prefira ser genérico a arriscar um detalhe não confirmado.

export type CurrencyCode = "BRL" | "USD" | "EUR" | "MXN";

export type Source =
  | { kind: "sgs"; code: number } // BCB SGS, variação % mensal
  | { kind: "bls"; series: string } // API pública v1 do BLS, número-índice mensal
  | { kind: "eurostat"; dataset: string; geo: string; unit: string } // Eurostat JSON-stat, número-índice
  | { kind: "oecd"; dataflow: string; key: string } // API SDMX pública da OCDE (CSV), número-índice
  // API SIE do Banxico (número-índice); exige BANXICO_TOKEN. Sem token, usa `fallback`.
  | { kind: "banxico"; series: string; fallback: { kind: "oecd"; dataflow: string; key: string } };

/**
 * Como contar o período de A até B:
 * - "inclusive": aplica a variação de todos os meses de A a B (Calculadora do Cidadão, BCB).
 * - "level": índice de B ÷ índice de A — o mês A não entra (calculadora do BLS e afins).
 */
export type Convention = "inclusive" | "level";

export interface IndexInfo {
  slug: string; // nome do arquivo em data/indices/ e valor de ?i= na URL
  name: string;
  /** Nome na lista de escolha, onde o grupo (país) já desambigua. Ex.: "INPC" sob "México". */
  pickerName?: string;
  fullName: string;
  publisher: "IBGE" | "FGV" | "Fipe" | "BLS" | "Eurostat" | "INEGI";
  currency: CurrencyCode;
  convention: Convention;
  source: Source;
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

const BLS = "https://www.bls.gov/cpi/";
const EUROSTAT = "https://ec.europa.eu/eurostat/web/hicp";
const INEGI = "https://www.inegi.org.mx/temas/inpc/";

const IGP_MEASURES =
  "Média ponderada de três índices: preços ao produtor (IPA, 60%), ao consumidor (IPC, 30%) e da construção civil (INCC, 10%). Por pesar muito o atacado, sente rápido câmbio e commodities.";

export const indices: readonly IndexInfo[] = [
  {
    slug: "ipca",
    name: "IPCA",
    fullName: "Índice Nacional de Preços ao Consumidor Amplo",
    publisher: "IBGE",
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 433 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 7478 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 188 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 10764 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 189 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 190 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 7447 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 191 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 193 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 192 },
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
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 7456 },
    description: "Parcelas de imóveis na planta",
    measures: "Custo de construir habitações: materiais, equipamentos, serviços e mão de obra. É o componente de construção (10%) do IGP-M.",
    coverage: "Principais capitais do país.",
    collection: "Do dia 21 do mês anterior ao dia 20 do mês de referência.",
    release: "No fim do próprio mês de referência.",
    uses: ["Parcelas de imóveis na planta até a entrega das chaves", "Orçamentos e contratos de obras"],
    url: FGV,
  },
  {
    slug: "cpi-u",
    name: "CPI-U",
    fullName: "Consumer Price Index for All Urban Consumers",
    publisher: "BLS",
    currency: "USD",
    convention: "level",
    source: { kind: "bls", series: "CUUR0000SA0" },
    description: "Inflação oficial dos EUA",
    measures: "Preços de uma cesta de produtos e serviços comprados pelos consumidores urbanos: moradia, alimentação, transporte, saúde etc. Série sem ajuste sazonal.",
    coverage: "Consumidores de áreas urbanas dos Estados Unidos, mais de 90% da população.",
    collection: "Ao longo do mês de referência. Out/2025 não foi coletado (paralisação do governo dos EUA); aqui a variação de set a nov/2025 é dividida igualmente entre out e nov.",
    release: "Por volta da metade do mês seguinte.",
    uses: ["Referência de inflação nos EUA", "Correção dos títulos TIPS do Tesouro americano", "Reajuste de contratos e aluguéis nos EUA"],
    url: BLS,
  },
  {
    slug: "hicp-ea",
    name: "HICP",
    fullName: "Harmonised Index of Consumer Prices – zona do euro",
    publisher: "Eurostat",
    currency: "EUR",
    convention: "level",
    source: { kind: "eurostat", dataset: "prc_hicp_minr", geo: "EA", unit: "I25" },
    description: "Inflação oficial da zona do euro",
    measures: "Média dos índices harmonizados de preços ao consumidor dos países do euro, com a mesma metodologia em todos eles, ponderada pelo consumo de cada país.",
    coverage: "Famílias de todos os países da zona do euro, na composição de cada época (11 países em 1999, 21 em 2026). Antes de 1999 o euro não circulava: valores anteriores são teóricos.",
    collection: "Ao longo do mês de referência; cada país coleta e o Eurostat agrega.",
    release: "Estimativa rápida no fim do mês; número definitivo por volta da metade do mês seguinte.",
    uses: ["Meta de inflação do Banco Central Europeu (2%)", "Títulos indexados à inflação da zona do euro", "Reajuste de contratos na Europa"],
    url: EUROSTAT,
  },
  {
    slug: "inpc-mx",
    name: "INPC (México)",
    pickerName: "INPC",
    fullName: "Índice Nacional de Precios al Consumidor",
    publisher: "INEGI",
    currency: "MXN",
    convention: "level",
    source: {
      kind: "banxico",
      series: "SP1",
      fallback: { kind: "oecd", dataflow: "OECD.SDD.TPS,DSD_PRICES_COICOP2018@DF_PRICES_C2018_ALL,1.0", key: "MEX.M.N.CPI.IX._T.N._Z" },
    },
    description: "Inflação oficial do México",
    measures: "Preços de uma cesta de bens e serviços consumidos pelos domicílios: alimentação, moradia, transporte, saúde, educação etc.",
    coverage: "Domicílios urbanos de todo o México. Antes de 1993 os valores estão em pesos antigos; o nuevo peso cortou três zeros.",
    collection: "Ao longo do mês de referência.",
    release: "Por volta do dia 9 do mês seguinte (o INEGI também divulga uma prévia quinzenal).",
    uses: ["Meta de inflação do Banco de México (3%)", "Correção das UDIs (Unidades de Inversión)", "Reajuste de contratos e aluguéis no México"],
    url: INEGI,
  },
];

export const DEFAULT_INDEX = "ipca";

export function indexBySlug(slug: string): IndexInfo | undefined {
  return indices.find((i) => i.slug === slug);
}

export const currencyInfo: Record<CurrencyCode, { code: string; name: string; country: string }> = {
  BRL: { code: "R$", name: "real", country: "Brasil" },
  USD: { code: "US$", name: "dólar", country: "Estados Unidos" },
  EUR: { code: "€", name: "euro", country: "Zona do euro" },
  MXN: { code: "MX$", name: "peso mexicano", country: "México" },
};

/** Rótulo do grupo na lista de escolha: "Brasil · IBGE", "Estados Unidos" etc. */
export function groupOf(i: IndexInfo): string {
  const country = currencyInfo[i.currency].country;
  return i.currency === "BRL" ? `${country} · ${i.publisher}` : country;
}

/** Texto curto da fonte para o rodapé. */
export function sourceLabel(i: IndexInfo): string {
  switch (i.source.kind) {
    case "sgs":
      return `${i.name}/${i.publisher}, série ${i.source.code} do SGS do Banco Central`;
    case "bls":
      return `${i.name}/${i.publisher}, série ${i.source.series}`;
    case "eurostat":
      return `${i.name}/${i.publisher}, tabela ${i.source.dataset}`;
    case "oecd":
      return `${i.name}/${i.publisher}, via API da OCDE`;
    case "banxico":
      return `${i.name}/${i.publisher}, série ${i.source.series} do Banco de México`;
  }
}
