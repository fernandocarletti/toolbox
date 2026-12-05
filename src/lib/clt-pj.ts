// CLT x PJ: quanto sobra por ano para quem trabalha como empregado (CLT) e como pessoa
// jurídica (PJ) no Simples Nacional ou no Lucro Presumido, com o mesmo esforço. Sem DOM, sem texto.
//
// PJ (prestação de serviços, uma pessoa sócia):
// - Simples Nacional, Anexo III ou V (LC 123/2006, anexos com a redação da LC 155/2016).
//   Atividades sujeitas ao Fator R (desenvolvimento de software, consultoria…): Anexo III se
//   a folha dos últimos 12 meses (pró-labore incluído) for pelo menos 28% da receita bruta,
//   senão Anexo V (art. 18 §5º-J e §5º-M). A CPP (INSS patronal) já está no DAS nos dois.
// - Pró-labore: 11% de INSS do sócio (contribuinte individual), até o teto, e IRRF pela
//   tabela mensal (com a redução da Lei 15.270/2025), como um salário.
// - O resto do lucro é distribuído isento (com escrituração contábil). Lei 15.270/2025 (a
//   Receita entende que vale também para o Simples; há quem conteste na Justiça):
//   - retenção de 10% sobre o total pago no mês quando a mesma empresa paga mais de R$ 50 mil
//     de lucros à mesma pessoa (art. 6º-A da Lei 9.250); é antecipação: volta na declaração se
//     a renda do ano for até R$ 600 mil, senão abate do IRPFM;
//   - IRPFM (art. 16-A): renda total do ano acima de R$ 600 mil paga no mínimo
//     (renda ÷ 60 mil − 10)% da renda, até 10% a partir de R$ 1,2 milhão, menos o IR já pago.
//     A "renda" aqui é só pró-labore + lucros desta empresa (outras rendas do ano também contam
//     na lei, §1º) e o crédito é o IRRF do ano (a lei usa o IR devido na declaração).
//     O redutor do art. 16-B (alíquota da empresa + IRPFM acima de 34%) fica de fora: com o IRPJ e
//     a CSLL de uma empresa de um sócio (perto de 8% a 14% do lucro) a soma raramente passa de 34%;
//     pode pesar no Presumido com custos altos.
// - Lucro Presumido (serviços): IRPJ 15% e CSLL 9% sobre a base presumida (32% da receita),
//   adicional de 10% do IRPJ sobre a base acima de R$ 20 mil por mês; PIS 0,65% e COFINS 3%
//   (cumulativos) e ISS (2% a 5%, da cidade) sobre a receita; INSS patronal de 20% sobre o
//   pró-labore, à parte (sem o Fator R, o pró-labore mínimo é o que sobra mais). O adicional é
//   apurado por trimestre (R$ 60 mil de base); com 10 ou 11 meses faturados (o mês sem nota no fim
//   do ano) o último trimestre fica mais leve e não usa todo o limite (Lei 9.430 art. 4º).
//   Receita anual até R$ 120 mil: presunção de 16% no IRPJ (Lei 9.250/1995 art. 40; não vale para
//   profissões regulamentadas, hospitais e transporte); a CSLL segue em 32%.
//   LC 224/2025 art. 4º §§4º-5º: presunção 10% maior (32% → 35,2%) só sobre a receita do ano acima
//   de R$ 5 milhões; na CSLL vale a partir do 2º trimestre de 2026 (limite de R$ 3,75 milhões em
//   abr–dez, ou seja 75% do excesso anual com receita igual todo mês; Receita, P&R v5, 11–13).
//   A LC 239/2026 sobe o acréscimo para 20% a partir de 2027. CBS/IBS de 2026 (0,9% + 0,1%) são
//   só informativos (LC 214 art. 348, Ato Conjunto RFB/CGIBS 1/2025): nenhum efeito em dinheiro.
//   Lucros: supõe escrituração contábil, que permite distribuir isento todo o lucro apurado (sem
//   ela, só a base presumida menos IRPJ, CSLL, PIS e COFINS; IN RFB 1.700/2017 art. 238). No
//   Simples é igual: sem ela, só 32% da receita menos a parte de IRPJ do DAS (LC 123 art. 14).
// - Receita que não cobre impostos, pró-labore e custos: o que falta sai do bolso do sócio
//   (`shortfall`, descontado do que sobra), em vez de virar lucro zero com o pró-labore inteiro.
// - Exportação de serviço (pagamento do exterior com ingresso de divisas): no Simples, a parte de
//   COFINS, PIS e ISS sai do DAS (LC 123 art. 18 §4º-A IV e §14, pela repartição do anexo, com o
//   ISS limitado a 5% e o excesso repassado aos tributos federais, §1º-B); no Presumido, PIS e
//   COFINS isentos (MP 2.158-35/2001 art. 14 III e §1º) e sem ISS (LC 116/2003 art. 2º I; não vale
//   se o resultado do serviço se verifica no Brasil, parágrafo único). IRPJ, CSLL e INSS seguem.
// Os valores de cada ano ficam em PJ_TABLES, com a fonte; um ano novo pede uma entrada nova e
// os valores publicados nos testes.
import { annual, CURRENT, irrfReduction, irrfTable, type Options, type Tables } from "./payroll";

export type Annex = "III" | "V";
/**
 * Faixa do Simples: [limite superior da receita bruta em 12 meses, alíquota nominal, parcela a
 * deduzir, repartição [IRPJ, CSLL, COFINS, PIS, CPP, ISS]].
 */
type SimplesRow = [number, number, number, [number, number, number, number, number, number]];

export interface PjTables {
  year: number;
  annex: Record<Annex, SimplesRow[]>;
  /** Fator R mínimo para o Anexo III. */
  fatorR: number;
  /** INSS do sócio sobre o pró-labore (contribuinte individual). */
  proLaboreInss: number;
  /** Salário mínimo (pró-labore mínimo). */
  minWage: number;
  /** Retenção sobre lucros distribuídos por mês acima do limite (Lei 15.270/2025). */
  dividends: { monthlyLimit: number; rate: number } | null;
  /** Imposto mínimo sobre altas rendas (IRPFM): a partir de `from` por ano, alíquota (renda ÷ step − from ÷ step)%, até `max`. */
  minimumTax: { from: number; full: number; max: number } | null;
  /** Lucro Presumido para serviços. */
  presumido: {
    /** Base presumida do IRPJ e da CSLL (fração da receita). */
    base: number;
    irpj: number;
    /** Adicional do IRPJ sobre a base acima de `additionalFrom` por ano. */
    additional: number;
    additionalFrom: number;
    csll: number;
    pis: number;
    cofins: number;
    /** INSS patronal sobre o pró-labore (sem teto). */
    cpp: number;
    /** Lei 9.250/1995 art. 40: serviços em geral com receita anual até `upTo` usam `base` só no IRPJ (não vale para profissões regulamentadas). */
    smallServices: { upTo: number; base: number } | null;
    /** LC 224/2025: acréscimo à presunção sobre a receita do ano acima de `from`; na CSLL, `csllShare` do excesso (2026: 0,75). */
    surcharge: { from: number; extra: number; csllShare: number } | null;
  };
}

export const PJ_TABLES: PjTables[] = [
  {
    // Simples: LC 123/2006, Anexos III e V (redação da LC 155/2016). Fator R: art. 18 §5º-M.
    // Salário mínimo 2026: Decreto 12.797/2025. Lucros: Lei 15.270/2025.
    year: 2026,
    annex: {
      III: [
        [180_000, 0.06, 0, [0.04, 0.035, 0.1282, 0.0278, 0.434, 0.335]],
        [360_000, 0.112, 9_360, [0.04, 0.035, 0.1405, 0.0305, 0.434, 0.32]],
        [720_000, 0.135, 17_640, [0.04, 0.035, 0.1364, 0.0296, 0.434, 0.325]],
        [1_800_000, 0.16, 35_640, [0.04, 0.035, 0.1364, 0.0296, 0.434, 0.325]],
        [3_600_000, 0.21, 125_640, [0.04, 0.035, 0.1282, 0.0278, 0.434, 0.335]],
        [4_800_000, 0.33, 648_000, [0.35, 0.15, 0.1603, 0.0347, 0.305, 0]],
      ],
      V: [
        [180_000, 0.155, 0, [0.25, 0.15, 0.141, 0.0305, 0.2885, 0.14]],
        [360_000, 0.18, 4_500, [0.23, 0.15, 0.141, 0.0305, 0.2785, 0.17]],
        [720_000, 0.195, 9_900, [0.24, 0.15, 0.1492, 0.0323, 0.2385, 0.19]],
        [1_800_000, 0.205, 17_100, [0.21, 0.15, 0.1574, 0.0341, 0.2385, 0.21]],
        [3_600_000, 0.23, 62_100, [0.23, 0.125, 0.141, 0.0305, 0.2385, 0.235]],
        [4_800_000, 0.305, 540_000, [0.35, 0.155, 0.1644, 0.0356, 0.295, 0]],
      ],
    },
    fatorR: 0.28,
    proLaboreInss: 0.11,
    minWage: 1621,
    dividends: { monthlyLimit: 50_000, rate: 0.1 },
    minimumTax: { from: 600_000, full: 1_200_000, max: 0.1 },
    // Lei 9.249/1995 arts. 15 e 20 (base 32% para serviços), Lei 9.430/1996 art. 4º (adicional),
    // Lei 9.718/1998 (PIS/COFINS cumulativos), Lei 8.212/1991 art. 22 III (20% sobre o pró-labore),
    // LC 224/2025 art. 4º §4º VII e §5º (acréscimo de 10% na presunção acima de R$ 5 milhões).
    presumido: {
      base: 0.32,
      irpj: 0.15,
      additional: 0.1,
      additionalFrom: 240_000,
      csll: 0.09,
      pis: 0.0065,
      cofins: 0.03,
      cpp: 0.2,
      smallServices: { upTo: 120_000, base: 0.16 },
      surcharge: { from: 5_000_000, extra: 0.1, csllShare: 0.75 },
    },
  },
];
export const PJ_CURRENT = PJ_TABLES[PJ_TABLES.length - 1];

const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** Teto do Simples Nacional (receita bruta em 12 meses). */
export const SIMPLES_LIMIT = 4_800_000;
/**
 * Sublimite do ISS (LC 123 arts. 13-A e 20): acima de R$ 3,6 milhões o ISS sai do DAS (a 6ª faixa
 * não tem parte de ISS) e é pago à cidade pelas regras normais.
 */
export const SIMPLES_ISS_SUBLIMIT = 3_600_000;

const simplesRow = (rbt12: number, annex: Annex, s: PjTables) => s.annex[annex].find(([top]) => rbt12 <= top) ?? s.annex[annex].at(-1)!;

/** Alíquota efetiva do Simples: (RBT12 × alíquota − parcela a deduzir) ÷ RBT12. */
export function simplesRate(rbt12: number, annex: Annex, s: PjTables = PJ_CURRENT): number {
  if (rbt12 <= 0) return s.annex[annex][0][1];
  const row = simplesRow(rbt12, annex, s);
  return (rbt12 * row[1] - row[2]) / rbt12;
}

/** ISS máximo dentro do DAS (LC 123 art. 18 §1º-B): o excesso vai, proporcionalmente, aos tributos federais. */
const SIMPLES_ISS_CAP = 0.05;

/**
 * Alíquota efetiva do Simples sobre receita de exportação: sem a parte de COFINS, PIS e ISS
 * (art. 18 §14), com o ISS limitado a 5% e o excesso repartido entre os federais (§1º-B).
 */
export function simplesExportRate(rbt12: number, annex: Annex, s: PjTables = PJ_CURRENT): number {
  const rate = simplesRate(rbt12, annex, s);
  const [, , , [, , cofins, pis, , iss]] = rbt12 > 0 ? simplesRow(rbt12, annex, s) : s.annex[annex][0];
  const issPart = Math.min(rate * iss, SIMPLES_ISS_CAP);
  const excess = rate * iss - issPart;
  const federal = (rate + excess / (1 - iss)) * (cofins + pis);
  return rate - federal - issPart;
}

/** Como definir o pró-labore. */
export type ProLabore = "auto" | "minimum" | "fator-r" | { monthly: number };
/** Atividade: sujeita ao Fator R (III ou V) ou sempre no Anexo III. */
export type Activity = "fator-r" | "iii";
export type Regime = "simples" | "presumido";
/** ISS padrão (o máximo legal); cada cidade tem o seu, de 2% a 5%. */
export const ISS_DEFAULT = 0.05;

export interface PjInput {
  /** Faturamento por mês trabalhado. */
  invoice: number;
  /** Meses faturados no ano (11 = um mês de férias sem receita). */
  months?: number;
  activity?: Activity;
  proLabore?: ProLabore;
  /** Contador, por mês. */
  accountant?: number;
  /** Outros custos da empresa por mês (equipamento, plano de saúde, certificado…). */
  other?: number;
  /** Dependentes para o IRRF do pró-labore. */
  dependents?: number;
  /** Regime: um deles, ou "auto" = o que deixar mais. */
  regime?: Regime | "auto";
  /** ISS no Lucro Presumido (fração; no Simples ele já está no DAS). */
  iss?: number;
  /** Serviço exportado (tomador no exterior, pagamento com ingresso de divisas): sem PIS, COFINS e ISS. */
  export?: boolean;
}

/** Impostos da empresa no Lucro Presumido, no ano. */
export interface PresumidoTaxes {
  irpj: number;
  csll: number;
  pis: number;
  cofins: number;
  iss: number;
  /** INSS patronal sobre o pró-labore. */
  cpp: number;
}

export interface PjYear {
  regime: Regime;
  revenue: number;
  months: number;
  /** Anexo do Simples (no Presumido, o que valeria no Simples: só informativo). */
  annex: Annex;
  /** Folha de 12 meses ÷ receita. */
  fatorR: number;
  /** Simples: DAS e a alíquota efetiva (zero no Presumido). */
  dasRate: number;
  das: number;
  /** Simples acima do sublimite: ISS pago à cidade fora do DAS (zero no resto). */
  issOutside: number;
  /** Presumido: os impostos da empresa (null no Simples). */
  presumido: PresumidoTaxes | null;
  /** Impostos da empresa no ano, no regime usado (DAS, ou a soma do Presumido). */
  companyTax: number;
  /** Pró-labore mensal usado. */
  proLabore: number;
  proLaboreYear: number;
  inss: number;
  irrf: number;
  accountant: number;
  other: number;
  /** Lucro distribuído no ano (o que sobra na empresa). */
  dividends: number;
  /** 10% retido nos meses acima do limite (antecipação: volta na declaração ou abate do IRPFM). */
  withheld: number;
  /** IRPFM devido no ano (já com o IR do pró-labore abatido): o custo real sobre os lucros. */
  dividendTax: number;
  /** Quanto falta no ano quando o faturamento não cobre impostos, pró-labore e custos (sai do bolso do sócio). */
  shortfall: number;
  /** Sobra para a pessoa no ano: pró-labore líquido + lucros líquidos − o que faltou. */
  net: number;
  /** A receita passou do teto do Simples (no Simples, a conta deixa de valer). */
  overLimit: boolean;
}

type Resolved = Required<Omit<PjInput, "proLabore" | "regime">>;

function pjWith(i: Resolved, monthlyPL: number, regime: Regime, t: Tables, s: PjTables): PjYear {
  const revenue = r2(i.invoice * i.months);
  const plYear = r2(monthlyPL * 12);
  const fatorR = revenue > 0 ? plYear / revenue : 0;
  // tolerância: 18.005,40 × 12 ÷ 771.660 dá 0,27999999999999997 em ponto flutuante
  const annex: Annex = i.activity === "iii" || fatorR >= s.fatorR - 1e-9 ? "III" : "V";
  let dasRate = 0;
  let das = 0;
  let issOutside = 0;
  let presumido: PresumidoTaxes | null = null;
  if (regime === "simples") {
    dasRate = i.export ? simplesExportRate(revenue, annex, s) : simplesRate(revenue, annex, s);
    das = r2(revenue * dasRate);
    if (revenue > SIMPLES_ISS_SUBLIMIT && !i.export) issOutside = r2(revenue * i.iss);
  } else {
    const p = s.presumido;
    // acréscimo da LC 224 sobre a parte da receita acima do limite
    const extra = p.surcharge ? Math.max(0, revenue - p.surcharge.from) * p.base * p.surcharge.extra : 0;
    // serviços em geral até R$ 120 mil no ano: 16% no IRPJ (a CSLL segue em 32%)
    const irpjRate = p.smallServices && revenue <= p.smallServices.upTo ? p.smallServices.base : p.base;
    const base = revenue * irpjRate + extra;
    const csllBase = revenue * p.base + extra * (p.surcharge?.csllShare ?? 0);
    // adicional por trimestre (R$ 20 mil × 3 meses de base), com os meses faturados do começo do ano
    // (o mês sem nota no fim): 10 ou 11 meses deixam um trimestre mais leve, que não usa todo o limite
    let additional = 0;
    for (let q = 0; q < 4; q++) {
      const share = revenue > 0 ? (Math.min(3, Math.max(0, i.months - 3 * q)) * i.invoice) / revenue : 0;
      additional += Math.max(0, base * share - p.additionalFrom / 4) * p.additional;
    }
    presumido = {
      irpj: r2(base * p.irpj + additional),
      csll: r2(csllBase * p.csll),
      pis: i.export ? 0 : r2(revenue * p.pis),
      cofins: i.export ? 0 : r2(revenue * p.cofins),
      iss: i.export ? 0 : r2(revenue * i.iss),
      cpp: r2(plYear * p.cpp),
    };
  }
  const companyTax = presumido ? r2(Object.values(presumido).reduce((a, b) => a + b, 0)) : r2(das + issOutside);
  // pró-labore: INSS de 11% até o teto e IRRF como um salário (o melhor entre deduções legais e simplificado)
  const ceiling = t.inss.at(-1)![0];
  const inssM = r2(Math.min(monthlyPL, ceiling) * s.proLaboreInss);
  const legal = monthlyPL - inssM - i.dependents * t.dependent;
  const base = Math.max(0, r2(Math.min(legal, monthlyPL - t.simplified)));
  const tax = irrfTable(base, t);
  const irrfM = r2(tax - irrfReduction(monthlyPL, tax, t));
  const accountant = r2(i.accountant * 12);
  const other = r2(i.other * 12);
  const left = r2(revenue - companyTax - plYear - accountant - other);
  // sem lucro, o pró-labore e os custos que passam da receita saem do bolso do sócio (aporte)
  const dividends = Math.max(0, left);
  const shortfall = Math.max(0, -left);
  // retenção mês a mês: lucro distribuído em parcelas iguais nos meses faturados; vale o total do mês
  const perMonth = i.months > 0 ? dividends / i.months : 0;
  const withheld = s.dividends && perMonth > s.dividends.monthlyLimit ? r2(dividends * s.dividends.rate) : 0;
  const inss = r2(inssM * 12);
  const irrf = r2(irrfM * 12);
  // IRPFM: só acima de R$ 600 mil no ano; a retenção é crédito (o que passar volta na declaração)
  const income = plYear + dividends;
  const m = s.minimumTax;
  // alíquota em pontos: (renda ÷ 60 mil) − 10, ou seja (renda − 600 mil) ÷ 60 mil, até 10
  const rate = m && income > m.from ? Math.min(m.max, (income - m.from) / ((m.full - m.from) / m.max)) : 0;
  const dividendTax = rate > 0 ? Math.max(0, r2(rate * income - irrf)) : 0;
  return {
    regime,
    revenue,
    months: i.months,
    annex,
    fatorR,
    dasRate,
    das,
    issOutside,
    presumido,
    companyTax,
    proLabore: monthlyPL,
    proLaboreYear: plYear,
    inss,
    irrf,
    accountant,
    other,
    dividends,
    withheld,
    dividendTax,
    shortfall,
    net: r2(plYear - inss - irrf + dividends - shortfall - dividendTax),
    overLimit: revenue > SIMPLES_LIMIT,
  };
}

/** Um regime, com a regra de pró-labore pedida ("auto": o melhor entre mínimo e 28%, que só ajuda no Simples). */
function inRegime(i: Resolved, pl: ProLabore, regime: Regime, t: Tables, s: PjTables): PjYear {
  const minimum = s.minWage;
  // pró-labore que fecha o Fator R: 28% da receita do ano, dividido em 12, arredondado para cima ao centavo
  const fatorRPL = Math.max(minimum, Math.ceil((i.invoice * i.months * s.fatorR * 100) / 12 - 1e-6) / 100);
  if (typeof pl === "object") return pjWith(i, Math.max(0, pl.monthly), regime, t, s);
  if (pl === "minimum" || (pl === "auto" && (regime === "presumido" || i.activity === "iii"))) return pjWith(i, minimum, regime, t, s);
  if (pl === "fator-r") return pjWith(i, fatorRPL, regime, t, s);
  const a = pjWith(i, minimum, regime, t, s);
  const b = pjWith(i, fatorRPL, regime, t, s);
  return b.net > a.net ? b : a;
}

/**
 * Ano do PJ. Regime "auto" calcula os dois e fica com o que deixa mais (o Simples só vale até
 * R$ 4,8 milhões por ano). Pró-labore "auto": no Simples, o melhor entre o mínimo (Anexo V) e
 * 28% da receita (Anexo III); no Presumido, o mínimo.
 */
export function pjYear(input: PjInput, t: Tables = CURRENT, s: PjTables = PJ_CURRENT): PjYear {
  const i: Resolved = {
    invoice: input.invoice,
    months: input.months ?? 12,
    activity: input.activity ?? "fator-r",
    accountant: input.accountant ?? 0,
    other: input.other ?? 0,
    dependents: input.dependents ?? 0,
    iss: input.iss ?? ISS_DEFAULT,
    export: input.export ?? false,
  };
  const pl = input.proLabore ?? "auto";
  const regime = input.regime ?? "auto";
  if (regime !== "auto") return inRegime(i, pl, regime, t, s);
  const simples = inRegime(i, pl, "simples", t, s);
  const presumido = inRegime(i, pl, "presumido", t, s);
  return simples.overLimit || presumido.net > simples.net ? presumido : simples;
}

/** Os dois regimes lado a lado (para mostrar quanto sobraria no outro). */
export function pjBoth(input: PjInput, t: Tables = CURRENT, s: PjTables = PJ_CURRENT): Record<Regime, PjYear> {
  return { simples: pjYear({ ...input, regime: "simples" }, t, s), presumido: pjYear({ ...input, regime: "presumido" }, t, s) };
}

export interface CltInput {
  gross: number;
  options?: Options;
  /** Benefícios por mês pagos pela empresa (vale-refeição, plano de saúde…), contados como renda. */
  benefits?: number;
  /** Contar o FGTS (8%) como parte do que a pessoa recebe. */
  countFgts?: boolean;
}

export interface CltYear {
  gross: number;
  inss: number;
  irrf: number;
  /** Outros descontos do contracheque (vale-transporte, pensão…). */
  deductions: number;
  net: number;
  fgts: number;
  benefits: number;
  /** O que entra na comparação: líquido + benefícios (+ FGTS, se contado). */
  total: number;
}

export function cltYear(c: CltInput, t: Tables = CURRENT): CltYear {
  const y = annual(c.gross, c.options ?? {}, t);
  const benefits = r2(12 * (c.benefits ?? 0));
  const fgts = y.fgts;
  return {
    gross: y.gross,
    inss: y.inss,
    irrf: y.irrf,
    deductions: r2(y.gross - y.net - y.inss - y.irrf),
    net: y.net,
    fgts,
    benefits,
    total: r2(y.net + benefits + (c.countFgts === false ? 0 : fgts)),
  };
}

/** Bisseção genérica sobre uma função crescente: o x cujo f(x) chega a `target`. */
function solve(f: (x: number) => number, target: number, start: number): number {
  let lo = 0;
  let hi = Math.max(1000, start);
  while (f(hi) < target && hi < 1e9) hi *= 2;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < target) lo = mid;
    else hi = mid;
  }
  return r2(hi);
}

/** Faturamento mensal do PJ que empata com um ano CLT (mesmos custos e opções do PJ). */
export function pjInvoiceFor(clt: CltYear, pj: Omit<PjInput, "invoice">, t: Tables = CURRENT, s: PjTables = PJ_CURRENT): number {
  return solve((x) => pjYear({ ...pj, invoice: x }, t, s).net, clt.total, clt.total / 10);
}

/** Salário CLT bruto que empata com um ano PJ (mesmos benefícios e opções do CLT). */
export function cltGrossFor(pj: PjYear, clt: Omit<CltInput, "gross">, t: Tables = CURRENT): number {
  return solve((x) => cltYear({ ...clt, gross: x }, t).total, pj.net, pj.net / 13);
}
