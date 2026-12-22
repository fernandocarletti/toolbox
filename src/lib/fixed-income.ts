// Comparador de renda fixa (Brasil): quanto cada aplicação rende líquido no mesmo prazo.
// Sem DOM, sem texto: tipos e códigos; a página traduz.
//
// Convenções:
// - Pós-fixados (% do CDI, Tesouro Selic) e prefixados rendem por dia útil (base 252): o
//   dia da aplicação conta, o do resgate não (calendário bancário: nacionais + Carnaval e
//   Corpus Christi).
// - IPCA+: taxa real por dia útil × IPCA projetado no mesmo prazo (base 252), simplificação
//   do VNA do Tesouro, que corrige pelo IPCA de cada mês.
// - Poupança: só meses completos (aniversários). Selic meta > 8,5% a.a.: 0,5% a.m. + TR;
//   senão 70% da Selic meta mensalizada + TR (compostos). Isenta.
// - IR regressivo por dias corridos: até 180 → 22,5%; até 360 → 20%; até 720 → 17,5%; acima → 15%.
//   IOF regressivo sobre o rendimento nos primeiros 29 dias (tabela do Decreto 6.306/2007).
//   LCI, LCA, CRI, CRA e poupança são isentas de IR (e de IOF nesta simulação).
// - Custódia (Tesouro Direto, B3): % a.a. sobre o saldo, proporcional aos dias corridos,
//   descontada antes do IR.

import { addDays, businessDaysBetween, dayNumber, parseYMD, type YMD } from "./datetime/calendar";

export type Kind = "cdb" | "lci" | "selic" | "pre" | "ipca" | "savings";
export const KINDS: Kind[] = ["cdb", "lci", "selic", "pre", "ipca", "savings"];

export interface Investment {
  kind: Kind;
  /** cdb/lci/selic: fração do indexador (1.1 = 110%); pre: taxa a.a.; ipca: taxa real a.a. Frações. */
  rate: number;
  /** Custódia a.a. (fração); 0 se não houver. */
  custody?: number;
  /** Parte do saldo isenta de custódia, em R$ (Tesouro Selic: `SELIC_CUSTODY_EXEMPT`). */
  custodyExempt?: number;
}

/**
 * Custódia da B3 no Tesouro Direto: 0,20% a.a. sobre o saldo, provisionada por dia; o Tesouro Selic
 * é isento até R$ 10.000 de estoque por investidor (CPF) e paga só sobre o que passa disso; Prefixado
 * e IPCA+ pagam sobre tudo (página de tarifas da B3 e Ofício Circular 014/2024-VPC, conferidos em
 * dez/2026). Aqui a isenção supõe que este é o único Tesouro Selic da pessoa.
 */
export const SELIC_CUSTODY_EXEMPT = 10000;

export interface Scenario {
  amount: number;
  /** "AAAA-MM-DD" */
  start: string;
  end: string;
  /** Projeções a.a. (frações): CDI, Selic over (Tesouro Selic), Selic meta (poupança), IPCA. */
  cdi: number;
  selic: number;
  selicTarget: number;
  ipca: number;
  /** TR projetada ao mês (fração). */
  tr: number;
}

export interface Result {
  gross: number;
  /** Rendimento bruto (gross − amount). */
  grossYield: number;
  iof: number;
  custody: number;
  ir: number;
  /** Alíquota de IR aplicada (0 se isenta). */
  irRate: number;
  net: number;
  netYield: number;
  /** Rendimento líquido no período, fração. */
  netReturn: number;
  /** Líquido ao ano (base 252), fração. */
  netAnnual: number;
  /** Líquido acima do IPCA, ao ano (base 252), fração. */
  realAnnual: number;
  /** % do CDI que um CDB tributado precisaria pagar para dar o mesmo líquido (1.1 = 110%). */
  cdiEquivalent: number;
}

export interface Period {
  businessDays: number;
  calendarDays: number;
  /** Meses completos (aniversários), para a poupança. */
  months: number;
}

export type FixedIncomeError = "amount" | "dates" | "rate";

/** Isentos de IOF nesta conta e fora da tabela regressiva (a LCI/LCA tem alíquota própria, ver lciRate). */
const OUTSIDE_TABLE: Record<Kind, boolean> = { cdb: false, lci: true, selic: false, pre: false, ipca: false, savings: true };

/**
 * IR de LCI, LCA, CRI, CRA e LIG para pessoa física: isentos se emitidos e integralizados até
 * 31/12/2026 (até o vencimento, mesmo revendidos); 5% nos emitidos depois (Lei 15.588/2026,
 * arts. 36, 38 e 40, IV). A data da aplicação faz as vezes da emissão.
 */
export const LCI_TAX = { from: "2027-01-01", rate: 0.05 } as const;
export const lciRate = (start: string) => (start >= LCI_TAX.from ? LCI_TAX.rate : 0);

/** Alíquota de IR do investimento aplicado em `start` e resgatado depois de `days` dias corridos. */
export const taxRate = (kind: Kind, start: string, days: number) => (kind === "savings" ? 0 : kind === "lci" ? lciRate(start) : irRate(days));

/** Alíquota de IR pelos dias corridos. */
export function irRate(days: number): number {
  return days <= 180 ? 0.225 : days <= 360 ? 0.2 : days <= 720 ? 0.175 : 0.15;
}

// IOF sobre o rendimento, % por dia corrido (1 a 29); do 30º dia em diante, zero.
const IOF = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3];
export const iofRate = (days: number) => (days >= 1 && days < 30 ? IOF[days - 1] / 100 : 0);

/** Taxa mensal da poupança (fração), pela regra da Selic meta. */
export function savingsMonthly(selicTarget: number, tr: number): number {
  const base = selicTarget > 0.085 ? 0.005 : Math.pow(1 + 0.7 * selicTarget, 1 / 12) - 1;
  // composto com a TR: 0,5% e TR de 0,1705% → 0,6714% (série 195 do BCB, dez/2026)
  return (1 + base) * (1 + tr) - 1;
}

function monthsBetween(a: YMD, b: YMD): number {
  let m = (b.y - a.y) * 12 + (b.m - a.m);
  if (b.d < a.d) m--; // o aniversário do mês ainda não chegou
  return Math.max(0, m);
}

export function period(start: string, end: string): Period | null {
  const a = parseYMD(start);
  const b = parseYMD(end);
  if (!a || !b || dayNumber(b) <= dayNumber(a)) return null;
  // dias úteis em [início, fim): o dia da aplicação rende, o do resgate não
  return {
    businessDays: businessDaysBetween(addDays(a, -1), addDays(b, -1), "br-bank"),
    calendarDays: dayNumber(b) - dayNumber(a),
    months: monthsBetween(a, b),
  };
}

/** % do CDI (fração) com que uma LCI a `tax` de IR empata com um CDB de 100% do CDI no mesmo período. */
export function lciTie(s: Scenario, tax: number): number {
  const p = period(s.start, s.end)!;
  const gross = simulate({ kind: "cdb", rate: 1 }, s).netYield / (1 - tax);
  const daily = Math.pow(1 + s.cdi, 1 / 252) - 1;
  return (Math.pow(1 + gross / s.amount, 1 / p.businessDays) - 1) / daily;
}

export function validate(s: Scenario): FixedIncomeError | null {
  if (!(s.amount > 0)) return "amount";
  if (!period(s.start, s.end)) return "dates";
  for (const x of [s.cdi, s.selic, s.selicTarget, s.ipca]) if (!(x > -1 && x < 10)) return "rate";
  return null;
}

/** Fator bruto do período (antes de custódia e impostos). */
function grossFactor(inv: Investment, s: Scenario, p: Period): number {
  const du = p.businessDays;
  const daily = (annual: number) => Math.pow(1 + annual, 1 / 252) - 1;
  switch (inv.kind) {
    case "cdb":
    case "lci":
      return Math.pow(1 + inv.rate * daily(s.cdi), du);
    case "selic":
      return Math.pow(1 + inv.rate * daily(s.selic), du);
    case "pre":
      return Math.pow(1 + inv.rate, du / 252);
    case "ipca":
      return Math.pow((1 + inv.rate) * (1 + s.ipca), du / 252);
    case "savings":
      return Math.pow(1 + savingsMonthly(s.selicTarget, s.tr), p.months);
  }
}

/** Líquido de um CDB tributado a `pct` do CDI no mesmo período (para a equivalência). */
function cdbNet(pct: number, s: Scenario, p: Period): number {
  const g = s.amount * Math.pow(1 + pct * (Math.pow(1 + s.cdi, 1 / 252) - 1), p.businessDays) - s.amount;
  const iof = g * iofRate(p.calendarDays);
  return g - iof - (g - iof) * irRate(p.calendarDays);
}

export function simulate(inv: Investment, s: Scenario): Result {
  const p = period(s.start, s.end)!;
  const gross = s.amount * grossFactor(inv, s, p);
  const grossYield = gross - s.amount;
  // com isenção, paga só a fração do saldo acima dela (medida no saldo final, o maior do período)
  const charged = gross > 0 ? Math.max(0, 1 - (inv.custodyExempt ?? 0) / gross) : 0;
  const custody = (inv.custody ?? 0) > 0 ? gross * charged * (1 - Math.pow(1 - inv.custody!, p.calendarDays / 365)) : 0;
  const iof = OUTSIDE_TABLE[inv.kind] ? 0 : Math.max(0, grossYield) * iofRate(p.calendarDays);
  const base = grossYield - iof - custody;
  const rate = taxRate(inv.kind, s.start, p.calendarDays);
  const ir = Math.max(0, base) * rate;
  const netYield = grossYield - iof - custody - ir;
  const net = s.amount + netYield;
  const netReturn = netYield / s.amount;
  const years = p.businessDays / 252;
  const netAnnual = years > 0 ? Math.pow(1 + netReturn, 1 / years) - 1 : 0;
  const realAnnual = years > 0 ? (1 + netAnnual) / (1 + s.ipca) - 1 : 0;
  // % do CDI equivalente: bisseção (o líquido do CDB cresce com o %)
  let lo = 0;
  let hi = 10;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (cdbNet(mid, s, p) < netYield) lo = mid;
    else hi = mid;
  }
  return { gross, grossYield, iof, custody, ir, irRate: rate, net, netYield, netReturn, netAnnual, realAnnual, cdiEquivalent: (lo + hi) / 2 };
}

/** Variável do ponto de equilíbrio: IPCA (anual) ou CDI (anual; a Selic over acompanha). */
export type BreakEvenVar = "ipca" | "cdi";

/** Investimentos que dependem da variável (os outros ficam iguais quando ela muda). */
export const dependsOn = (k: Kind, v: BreakEvenVar) => (v === "ipca" ? k === "ipca" : k === "cdb" || k === "lci" || k === "selic");

export interface BreakEven {
  /** Valor da variável (fração a.a.) em que A e B dão o mesmo líquido. */
  value: number;
  /** Quem rende mais quando a variável fica acima desse valor. */
  aboveWins: "a" | "b";
}

/**
 * Ponto de equilíbrio entre A e B: o IPCA (ou CDI) médio em que os dois dão o mesmo valor
 * líquido. Só faz sentido quando exatamente um dos dois depende da variável. Devolve null
 * se não houver cruzamento entre −5% e 100% a.a. (um vence sempre).
 */
export function breakEven(a: Investment, b: Investment, s: Scenario, v: BreakEvenVar): BreakEven | null {
  if (dependsOn(a.kind, v) === dependsOn(b.kind, v)) return null;
  const at = (x: number): Scenario => (v === "ipca" ? { ...s, ipca: x } : { ...s, cdi: x, selic: x + (s.selic - s.cdi) });
  const diff = (x: number) => simulate(a, at(x)).net - simulate(b, at(x)).net;
  let lo = -0.05;
  let hi = 1;
  const dLo = diff(lo);
  const dHi = diff(hi);
  if (Math.sign(dLo) === Math.sign(dHi)) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (Math.sign(diff(mid)) === Math.sign(dLo)) lo = mid;
    else hi = mid;
  }
  return { value: (lo + hi) / 2, aboveWins: dHi > 0 ? "a" : "b" };
}
