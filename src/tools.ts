// Catálogo de ferramentas: alimenta a página inicial (cartões e busca) e o cabeçalho de
// cada ferramenta. Textos são chaves de dicionário (o HTML sai em inglês e o navegador
// traduz); as palavras-chave da busca juntam os três idiomas, para achar "fuso", "huso"
// ou "time zone" em qualquer um.
import { LOCALES, t, tList } from "./i18n";
import "./i18n/common";
import "./i18n/converters";
import "./i18n/datetime";
import "./i18n/indices";
import "./i18n/inflation";
import "./i18n/mortgage";
import "./i18n/fixed-income";
import "./i18n/rent-or-buy";
import "./i18n/amortize-or-invest";
import "./i18n/salary";
import "./i18n/clt-pj";
import "./i18n/pj-regime";
import "./i18n/labor";
import "./i18n/loan";
import "./i18n/chmod";
import "./i18n/http-status";
import "./i18n/cron";
import "./i18n/hash";
import "./i18n/uuid";
import "./i18n/password";
import "./i18n/compound";
import "./i18n/consortium";
import "./i18n/br-docs";
import "./i18n/subnets";
import { converters, DEFAULT_CONVERTER } from "./lib/converters/registry";
import { dateTools, DEFAULT_DATE_TOOL } from "./lib/datetime/tools";
import { currencyInfo, indices } from "./lib/indices";

export type Category = "fin" | "dev" | "date";

export const categoryKeys: Record<Category, string> = { fin: "cat.fin", dev: "cat.dev", date: "cat.date" };

/** Atalho que a busca da página inicial encontra (sub-ferramenta, índice etc.). */
export interface Shortcut {
  labelKey: string;
  labelParams?: Record<string, string>;
  /** Linha de baixo no resultado da busca; sem ela, o nome da ferramenta. */
  hintKey?: string;
  /** Parâmetros da dica; valores que são chaves de dicionário são traduzidos pelo cliente. */
  hintParams?: Record<string, string>;
  /** Para o cartão da página inicial, que mostra o nome curto. */
  shortLabel?: string;
  href: string;
  /** Palavras para a busca, já nos três idiomas. */
  keywords: string;
  /** Aparece como link no cartão da página inicial. */
  featured?: boolean;
}

export interface Tool {
  slug: string; // /<slug>/
  category: Category;
  icon: string; // nome do ícone Tabler
  shortcuts: Shortcut[];
}

/** Texto de uma chave nos três idiomas, para a busca. */
const allLangs = (key: string, params?: Record<string, string>) => LOCALES.map((l) => t(key, params, l)).join(" ");

// Um atalho por índice, gerado do catálogo: todo índice novo já entra na busca, com o país.
const extraKeywords: Record<string, string> = {
  "igp-m": "aluguel igpm rent renta",
  inpc: "salário inss wage salario",
  "incc-di": "imóvel construção construction",
  "incc-m": "imóvel planta construção off-plan preventa",
  "ipca-e": "precatório judicial court",
  "cpi-u": "dólar dollar usd eua usa us",
  "hicp-ea": "euro eur europa europe",
  "inpc-mx": "mexico méxico peso mxn inegi",
};
const featuredIndices = ["ipca", "igp-m", "cpi-u"];
const inflationShortcuts: Shortcut[] = indices.map((i) => {
  const c = currencyInfo[i.currency];
  const index = i.pickerName ?? i.name;
  return {
    labelKey: "shortcut.inflation",
    labelParams: { index },
    hintKey: "shortcut.inflation.hint",
    hintParams: { country: c.countryKey },
    shortLabel: i.name,
    href: `/inflation/${i.slug}/`,
    keywords: [
      i.name,
      i.fullName,
      allLangs("shortcut.inflation", { index }),
      allLangs(`idx.${i.slug}.description`),
      LOCALES.map((l) => tList(`idx.${i.slug}.uses`, l).join(" ")).join(" "),
      allLangs(c.countryKey),
      allLangs(c.nameKey),
      c.code,
      extraKeywords[i.slug] ?? "",
    ].join(" "),
    featured: featuredIndices.includes(i.slug),
  };
});

const converterKeywords: Record<string, string> = {
  "json-yaml": "json yaml yml converter convert formatar format",
  "csv-json": "csv json planilha spreadsheet hoja de cálculo excel tabela table tabla converter convert convertir separador delimiter vírgula ponto e vírgula semicolon tsv",
  base64: "base64 codificar decodificar encode decode",
  url: "url encode decode percent querystring",
};
const dateKeywords: Record<string, string> = {
  timestamp: "timestamp unix epoch iso data date fecha",
  difference:
    "diferença diferencia difference datas dates fechas dias úteis business days días hábiles prazo deadline plazo feriados holidays festivos",
  "time-zones": "fuso huso time zone timezone reunião meeting reunión cidades cities ciudades",
};

export const tools: Tool[] = [
  { slug: "inflation", category: "fin", icon: "trending-up", shortcuts: inflationShortcuts },
  {
    slug: "mortgage",
    category: "fin",
    icon: "home-dollar",
    shortcuts: (["sac", "price"] as const).map((s) => ({
      labelKey: `mtg.shortcut.${s}`,
      href: s === "sac" ? "/mortgage/" : "/mortgage/?s=price",
      keywords: `${allLangs("tool.mortgage.name")} ${allLangs(`mtg.shortcut.${s}`)} ${allLangs(`mtg.${s}.desc`)} financiamento imobiliário hipoteca mortgage casa própria home loan crédito habitacional amortização tabela price sac caixa banco mip dfi cet tr`,
      featured: true,
    })),
  },
  {
    slug: "fixed-income",
    category: "fin",
    icon: "pig-money",
    shortcuts: [
      { key: "cdbLci", href: "/fixed-income/?i=cdb:100,lci:92", words: "cdb lci lca cri cra isenta isento tax-free exento 2027 5% tributação taxação" },
      { key: "tesouro", href: "/fixed-income/?i=selic:100:0.2,pre:13.5:0.2,ipca:7.5:0.2", words: "tesouro direto selic prefixado ipca treasury" },
      { key: "savings", href: "/fixed-income/?i=savings,cdb:100", words: "poupança savings ahorro" },
    ].map((s) => ({
      labelKey: `fi.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.fixed-income.name")} ${allLangs(`fi.shortcut.${s.key}`)} renda fixa fixed income renta fija investimento investment inversión cdi rendimento ir imposto ${s.words}`,
      featured: true,
    })),
  },
  {
    slug: "rent-or-buy",
    category: "fin",
    icon: "home-question",
    shortcuts: [
      {
        labelKey: "rb.shortcut",
        href: "/rent-or-buy/",
        keywords: `${allLangs("tool.rent-or-buy.name")} ${allLangs("rb.shortcut")} aluguel alugar comprar imóvel casa apartamento rent buy home renta comprar vivienda financiamento hipoteca`,
        featured: true,
      },
    ],
  },
  {
    slug: "amortize-or-invest",
    category: "fin",
    icon: "arrows-split",
    shortcuts: [
      {
        labelKey: "ai.shortcut",
        href: "/amortize-or-invest/",
        keywords: `${allLangs("tool.amortize-or-invest.name")} ${allLangs("ai.shortcut")} amortizar amortização antecipar parcelas quitar financiamento investir tesouro direto selic saldo devedor pay down prepay mortgage invest amortizar crédito hipotecario invertir`,
        featured: true,
      },
      {
        labelKey: "ai.time.shortcut",
        href: "/amortize-or-invest/over-time/",
        keywords: `${allLangs("tool.amortize-or-invest.name")} ${allLangs("ai.time.shortcut")} amortizar ou investir simulação simulador patrimônio prazo quitar antes reduzir prazo parcela pay down invest simulation simulador amortizar invertir`,
        featured: true,
      },
    ],
  },
  {
    slug: "compound-interest",
    category: "fin",
    icon: "coins",
    shortcuts: [
      { key: "fv", href: "/compound-interest/" },
      { key: "goal", href: "/compound-interest/?m=goal" },
      { key: "income", href: "/compound-interest/?m=income" },
    ].map((s) => ({
      labelKey: `ci.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.compound-interest.name")} ${allLangs(`ci.shortcut.${s.key}`)} juros compostos interés compuesto compound interest aporte mensal aporte mensual monthly contribution meta goal objetivo 1 milhão milhão million millón investir invest invertir poupar ahorrar save savings poupança cdi rendimento independência financeira aposentadoria retirement jubilación renda passiva passive income ingreso pasivo viver de renda live off interest vivir de rentas independência financeira financial independence fire`,
      featured: true,
    })),
  },
  {
    slug: "salary",
    category: "fin",
    icon: "cash",
    shortcuts: [
      { key: "net", href: "/salary/" },
      { key: "year", href: "/salary/#year-sec" },
    ].map((s) => ({
      labelKey: `sal.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.salary.name")} ${allLangs(`sal.shortcut.${s.key}`)} salário salario salary líquido neto net bruto gross clt inss irrf imposto de renda income tax 13º décimo terceiro férias fgts contracheque holerite payslip nómina remoto remote dólar dollar custo empregador encargos employer cost costo empresa patronal simples nacional lucro presumido`,
      featured: true,
    })),
  },
  {
    slug: "clt-vs-pj",
    category: "fin",
    icon: "scale",
    shortcuts: [
      {
        labelKey: "cp.shortcut",
        href: "/clt-vs-pj/",
        keywords: `${allLangs("tool.clt-vs-pj.name")} ${allLangs("cp.shortcut")} clt pj pessoa jurídica empresa simples nacional fator r anexo iii anexo v pró-labore pro labore das 2027 cbs reforma tributária contractor freelancer empregado employee salário salary salario`,
        featured: true,
      },
    ],
  },
  {
    slug: "pj-tax-regime",
    category: "fin",
    icon: "receipt-tax",
    shortcuts: [
      {
        labelKey: "rg.shortcut",
        href: "/pj-tax-regime/",
        keywords: `${allLangs("tool.pj-tax-regime.name")} ${allLangs("rg.shortcut")} regime tributário tributario tax regime simples nacional lucro presumido anexo iii anexo v fator r pj pessoa jurídica empresa mei lucro real das pró-labore pro labore contador accountant iss pis cofins irpj csll 2027 cbs ibs reforma tributária`,
        featured: true,
      },
    ],
  },
  {
    slug: "labor",
    category: "fin",
    icon: "briefcase",
    shortcuts: (["termination", "vacation", "thirteenth"] as const).map((key) => ({
      labelKey: `lab.shortcut.${key}`,
      href: `/labor/${key}/`,
      keywords: `${allLangs("tool.labor.name")} ${allLangs(`lab.shortcut.${key}`)} ${allLangs(`lab.${key}`)} clt ${
        { termination: "rescisão rescisao demissão demissao justa causa aviso prévio aviso previo multa fgts saque acordo pedido de demissão finiquito despido severance termination dismissal", vacation: "férias ferias 1/3 terço abono pecuniário vender férias vacaciones vacation pay", thirteenth: "13º décimo terceiro decimo terceiro 13 salário primeira parcela segunda parcela aguinaldo christmas bonus 13th salary" }[key]
      }`,
      featured: true,
    })),
  },
  {
    slug: "consortium",
    category: "fin",
    icon: "users-dollar",
    shortcuts: [
      {
        labelKey: "cs.shortcut",
        href: "/consortium/",
        keywords: `${allLangs("tool.consortium.name")} ${allLangs("cs.shortcut")} consórcio consorcio carta de crédito contemplação lance embutido lance livre taxa de administração fundo de reserva sorteio assembleia imóvel carro moto veículo vale a pena financiamento ou consórcio consortium group buying`,
        featured: true,
      },
      {
        labelKey: "cs.cancel.shortcut",
        href: "/consortium/cancel/",
        keywords: `${allLangs("tool.consortium.name")} ${allLangs("cs.cancel.shortcut")} cancelar consórcio cancelamento desistência desistir devolução restituição multa cota excluída sair do consórcio vender cota quanto recebo cancel consortium cancelar consorcio`,
        featured: true,
      },
    ],
  },
  {
    slug: "loan",
    category: "fin",
    icon: "car",
    shortcuts: [
      {
        labelKey: "ln.shortcut",
        href: "/loan/",
        keywords: `${allLangs("tool.loan.name")} ${allLangs("ln.shortcut")} financiamento de veículo carro moto automóvel empréstimo pessoal crédito pessoal cdc parcela juros taxa cet iof tabela price entrada simulador car loan auto loan personal loan crédito automotriz préstamo`,
        featured: true,
      },
    ],
  },
  {
    slug: "converters",
    category: "dev",
    icon: "arrows-exchange",
    shortcuts: converters.map((c) => ({
      labelKey: `conv.${c.slug}.name`,
      href: `/converters/${c.slug}/`,
      keywords: `${allLangs(`conv.${c.slug}.name`)} ${allLangs(`conv.${c.slug}.description`)} ${converterKeywords[c.slug] ?? ""}`,
      featured: true,
    })),
  },
  {
    slug: "cron",
    category: "dev",
    icon: "clock-cog",
    shortcuts: [
      { key: "cron", href: "/cron/" },
      { key: "systemd", href: "/cron/?d=systemd" },
    ].map((s) => ({
      labelKey: `cron.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.cron.name")} ${allLangs(`cron.shortcut.${s.key}`)} cron crontab cronjob schedule agendamento agendar programar systemd timer oncalendar kubernetes k8s`,
      featured: true,
    })),
  },
  {
    slug: "http-status",
    category: "dev",
    icon: "world-code",
    shortcuts: [
      {
        labelKey: "hs.shortcut",
        href: "/http-status/",
        keywords: `${allLangs("tool.http-status.name")} ${allLangs("hs.shortcut")} http status code código de status códigos de estado 200 301 302 304 400 401 403 404 418 429 500 502 503 504 erro error redirect redirecionamento api rest`,
        featured: true,
      },
    ],
  },
  {
    slug: "chmod",
    category: "dev",
    icon: "lock-cog",
    shortcuts: [
      {
        labelKey: "chm.shortcut",
        href: "/chmod/",
        keywords: `${allLangs("tool.chmod.name")} ${allLangs("chm.shortcut")} chmod permissões permissions permisos unix linux octal 755 644 777 rwx setuid setgid sticky umask arquivo file archivo`,
        featured: true,
      },
    ],
  },
  {
    slug: "hash",
    category: "dev",
    icon: "fingerprint",
    shortcuts: [
      { key: "text", href: "/hash/" },
      { key: "file", href: "/hash/?src=file" },
    ].map((s) => ({
      labelKey: `hash.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.hash.name")} ${allLangs(`hash.shortcut.${s.key}`)} hash md5 sha sha1 sha256 sha512 sha3 blake2 blake3 crc32 ripemd keccak hmac checksum soma de verificação suma de verificación digest`,
      featured: true,
    })),
  },
  {
    slug: "uuid",
    category: "dev",
    icon: "id",
    shortcuts: [
      { key: "v4", href: "/uuid/" },
      { key: "v7", href: "/uuid/?v=7" },
    ].map((s) => ({
      labelKey: `uuid.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.uuid.name")} uuid guid ulid id identificador identifier random aleatório aleatorio v1 v3 v4 v5 v6 v7 v8 rfc 9562 4122`,
      featured: true,
    })),
  },
  {
    slug: "password",
    category: "dev",
    icon: "password",
    shortcuts: [
      { key: "password", href: "/password/" },
      { key: "passphrase", href: "/password/?m=phrase" },
    ].map((s) => ({
      labelKey: `pw.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.password.name")} ${allLangs(`pw.shortcut.${s.key}`)} password senha contraseña passphrase frase-senha diceware eff random aleatória aleatoria strong forte segura gerador generador generator pin entropy entropia`,
      featured: true,
    })),
  },
  {
    slug: "cpf-cnpj",
    category: "dev",
    icon: "id-badge-2",
    shortcuts: [
      { key: "validate", href: "/cpf-cnpj/validate/" },
      { key: "generate", href: "/cpf-cnpj/generate/" },
    ].map((s) => ({
      labelKey: `doc.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.cpf-cnpj.name")} ${allLangs(`doc.shortcut.${s.key}`)} cpf cnpj validar validador gerar gerador alfanumérico dígito verificador receita federal`,
      featured: true,
    })),
  },
  {
    slug: "subnets",
    category: "dev",
    icon: "network",
    shortcuts: [
      { key: "plan", href: "/subnets/" },
    ].map((s) => ({
      labelKey: `net.shortcut.${s.key}`,
      href: s.href,
      keywords: `${allLangs("tool.subnets.name")} ${allLangs(`net.shortcut.${s.key}`)} subnet subnets sub-rede sub-redes subred subredes vpc vnet cidr ipv4 ip rede network red calculadora calculator aws azure gcp availability zone zona disponibilidade public private pública privada`,
      featured: true,
    })),
  },
  {
    slug: "date-time",
    category: "date",
    icon: "calendar-time",
    shortcuts: dateTools.map((d) => ({
      labelKey: `dt.${d.slug}.name`,
      href: `/date-time/${d.slug}/`,
      keywords: `${allLangs(`dt.${d.slug}.name`)} ${allLangs(`dt.${d.slug}.description`)} ${dateKeywords[d.slug] ?? ""}`,
      featured: true,
    })),
  },
];

export const toolBySlug = (slug: string) => tools.find((x) => x.slug === slug)!;

/** Ferramentas relacionadas (fim de cada página de ferramenta): links que ligam quem usa uma à outra. */
export const RELATED: Record<string, string[]> = {
  inflation: ["mortgage", "fixed-income", "compound-interest", "rent-or-buy"],
  mortgage: ["amortize-or-invest", "rent-or-buy", "loan", "consortium", "fixed-income"],
  "fixed-income": ["compound-interest", "amortize-or-invest", "inflation", "mortgage"],
  "compound-interest": ["fixed-income", "inflation", "rent-or-buy", "amortize-or-invest"],
  "rent-or-buy": ["mortgage", "amortize-or-invest", "fixed-income", "inflation"],
  "amortize-or-invest": ["mortgage", "fixed-income", "compound-interest", "rent-or-buy"],
  loan: ["mortgage", "consortium", "fixed-income", "inflation"],
  consortium: ["mortgage", "loan", "compound-interest", "inflation"],
  salary: ["labor", "clt-vs-pj", "pj-tax-regime", "fixed-income"],
  labor: ["salary", "clt-vs-pj", "fixed-income"],
  "clt-vs-pj": ["pj-tax-regime", "salary", "fixed-income"],
  "pj-tax-regime": ["clt-vs-pj", "salary", "fixed-income"],
  converters: ["hash", "uuid", "cron"],
  cron: ["date-time", "chmod", "subnets", "converters"],
  chmod: ["cron", "http-status", "subnets"],
  "http-status": ["converters", "chmod", "hash"],
  hash: ["uuid", "password", "converters", "cpf-cnpj"],
  uuid: ["hash", "password", "converters", "date-time"],
  password: ["hash", "uuid", "chmod"],
  "cpf-cnpj": ["uuid", "hash", "salary"],
  subnets: ["cron", "converters", "hash"],
  "date-time": ["cron", "uuid", "converters"],
};

/**
 * Link da ferramenta. Conversores e datas não têm página própria em /converters/ e
 * /date-time/ (só um redirecionamento 301): o link vai direto para a sub-página padrão.
 */
export function toolHref(slug: string): string {
  if (slug === "converters") return `/converters/${DEFAULT_CONVERTER}/`;
  if (slug === "date-time") return `/date-time/${DEFAULT_DATE_TOOL}/`;
  if (slug === "cpf-cnpj") return "/cpf-cnpj/validate/";
  if (slug === "labor") return "/labor/termination/";
  return `/${slug}/`;
}
