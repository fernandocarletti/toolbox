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
  slug: string; // nome do arquivo em data/indices/ e da página /inflation/<slug>/
  name: string;
  /** Nome na lista de escolha, onde o grupo (país) já desambigua. Ex.: "INPC" sob "México". */
  pickerName?: string;
  fullName: string;
  publisher: "IBGE" | "FGV" | "Fipe" | "BLS" | "Eurostat" | "INEGI";
  currency: CurrencyCode;
  convention: Convention;
  source: Source;
  // Textos (descrição, o que mede, abrangência, coleta, divulgação, usos) ficam no
  // dicionário src/i18n/indices.ts: idx.<slug>.<campo>.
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


export const indices: readonly IndexInfo[] = [
  {
    slug: "ipca",
    name: "IPCA",
    fullName: "Índice Nacional de Preços ao Consumidor Amplo",
    publisher: "IBGE",
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 433 },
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
    url: IBGE_IPCA15,
  },
  {
    slug: "igp-m",
    name: "IGP-M",
    fullName: "Índice Geral de Preços – Mercado",
    publisher: "FGV",
    currency: "BRL",
    convention: "inclusive",
    source: { kind: "sgs", code: 28655 },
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
    url: INEGI,
  },
];

export const DEFAULT_INDEX = "ipca";

export function indexBySlug(slug: string): IndexInfo | undefined {
  return indices.find((i) => i.slug === slug);
}

/** Símbolo e chaves de dicionário do nome da moeda e do país/região ("currency.BRL", "country.BRL"). */
export const currencyInfo: Record<CurrencyCode, { code: string; nameKey: string; countryKey: string }> = {
  BRL: { code: "R$", nameKey: "currency.BRL", countryKey: "country.BRL" },
  USD: { code: "US$", nameKey: "currency.USD", countryKey: "country.USD" },
  EUR: { code: "€", nameKey: "currency.EUR", countryKey: "country.EUR" },
  MXN: { code: "MX$", nameKey: "currency.MXN", countryKey: "country.MXN" },
};

/** Grupo na lista de escolha, como chave + parâmetros: "Brasil · IBGE", "Estados Unidos"… */
export function groupOf(i: IndexInfo): { key: string; params?: Record<string, string> } {
  return i.currency === "BRL" ? { key: "group.byPublisher", params: { publisher: i.publisher } } : { key: currencyInfo[i.currency].countryKey };
}

