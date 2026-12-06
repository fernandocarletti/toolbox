// Juros compostos com aportes mensais: projeção, aporte necessário para uma meta e tempo até
// a meta. Sem DOM.
//
// Convenções (ditas na página): a taxa é efetiva ao ano, convertida para o mês por
// (1 + a)^(1/12) − 1; o valor inicial entra no mês 0 e cada aporte no fim do mês, depois do
// rendimento daquele mês (como PMT/VF do Excel com tipo 0). "Dinheiro de hoje" divide pela
// inflação acumulada até o mês. Aporte corrigido pela inflação sobe a cada 12 meses. O IR,
// quando ligado, é uma alíquota única sobre o rendimento no resgate.

export const MAX_MONTHS = 1200; // 100 anos

export const monthlyFromAnnual = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;
export const annualFromMonthly = (monthly: number) => Math.pow(1 + monthly, 12) - 1;

export interface Plan {
  initial: number;
  monthly: number;
  /** Taxa efetiva ao ano, em fração (0,1365 = 13,65%). */
  annualRate: number;
  months: number;
  /** Inflação ao ano, em fração: para os valores em dinheiro de hoje e o aporte corrigido. */
  inflation: number;
  /** Aporte sobe pela inflação a cada 12 meses (mesmo valor em dinheiro de hoje). */
  indexContributions?: boolean;
  /** Alíquota de IR sobre o rendimento no resgate (0 = sem IR). */
  tax?: number;
}

/** Saldo ao fim de cada mês (o índice 0 é o mês 0, só com o valor inicial). */
export interface Point {
  month: number;
  invested: number;
  balance: number;
}

export interface YearRow {
  /** 1, 2, … (o último pode ter menos de 12 meses). */
  year: number;
  months: number;
  /** Aportado neste ano (sem o valor inicial, que entra no mês 0). */
  contributed: number;
  invested: number;
  interest: number;
  interestTotal: number;
  balance: number;
  /** Saldo em dinheiro de hoje. */
  balanceReal: number;
}

export interface Projection {
  months: number;
  invested: number;
  /** Rendimento bruto (saldo − investido). */
  interest: number;
  balance: number;
  tax: number;
  /** Saldo depois do IR. */
  net: number;
  /** Líquido em dinheiro de hoje. */
  netReal: number;
  /** Aporte do último mês (com a correção, se houver). */
  lastContribution: number;
  /** Primeiro mês em que o rendimento do mês passa o aporte do mês (sem aporte: null). */
  crossoverMonth: number | null;
  points: Point[];
  years: YearRow[];
}

const contributionAt = (p: Plan, month: number) =>
  p.indexContributions ? p.monthly * Math.pow(1 + p.inflation, Math.floor((month - 1) / 12)) : p.monthly;

const deflator = (p: Plan, month: number) => Math.pow(1 + p.inflation, month / 12);

const netOf = (balance: number, invested: number, tax: number) => balance - tax * Math.max(0, balance - invested);

export function project(p: Plan): Projection {
  const i = monthlyFromAnnual(p.annualRate);
  const tax = p.tax ?? 0;
  let balance = p.initial;
  let invested = p.initial;
  let crossoverMonth: number | null = null;
  let lastContribution = 0;
  const points: Point[] = [{ month: 0, invested, balance }];
  const years: YearRow[] = [];
  let yContrib = 0;
  let yInterest = 0;
  let interestTotal = 0;
  for (let m = 1; m <= p.months; m++) {
    const interest = balance * i;
    const c = contributionAt(p, m);
    balance += interest + c;
    invested += c;
    interestTotal += interest;
    yContrib += c;
    yInterest += interest;
    lastContribution = c;
    if (crossoverMonth === null && c > 0 && interest >= c) crossoverMonth = m;
    points.push({ month: m, invested, balance });
    if (m % 12 === 0 || m === p.months) {
      years.push({
        year: Math.ceil(m / 12),
        months: m % 12 || 12,
        contributed: yContrib,
        invested,
        interest: yInterest,
        interestTotal,
        balance,
        balanceReal: balance / deflator(p, m),
      });
      yContrib = 0;
      yInterest = 0;
    }
  }
  const net = netOf(balance, invested, tax);
  return {
    months: p.months,
    invested,
    interest: balance - invested,
    balance,
    tax: balance - net,
    net,
    netReal: net / deflator(p, p.months),
    lastContribution,
    crossoverMonth,
    points,
    years,
  };
}

/** Valor que conta para a meta: líquido, nominal ou em dinheiro de hoje. */
const goalValue = (r: Projection, real: boolean) => (real ? r.netReal : r.net);

/**
 * Aporte mensal (do primeiro ano, se corrigido) para chegar à meta no prazo. 0 quando o valor
 * inicial sozinho já chega. Busca binária: o resultado cresce com o aporte.
 */
export function requiredMonthly(target: number, p: Plan, real = false): number {
  if (p.months < 1) return NaN;
  const at = (c: number) => goalValue(project({ ...p, monthly: c }), real);
  if (at(0) >= target) return 0;
  let hi = Math.max(1, target / p.months);
  while (at(hi) < target) hi *= 2;
  let lo = 0;
  for (let k = 0; k < 200 && hi - lo > 1e-7; k++) {
    const mid = (lo + hi) / 2;
    if (at(mid) >= target) hi = mid;
    else lo = mid;
  }
  // arredonda o aporte para cima no centavo: com ele a meta é alcançada
  return Math.ceil(hi * 100 - 1e-6) / 100;
}

/** Meses até a meta (null se não chega em 100 anos). */
export function monthsToTarget(target: number, p: Plan, real = false): number | null {
  const r = project({ ...p, months: MAX_MONTHS });
  const tax = p.tax ?? 0;
  for (const pt of r.points) {
    const v = netOf(pt.balance, pt.invested, tax) / (real ? deflator(p, pt.month) : 1);
    if (v >= target) return pt.month;
  }
  return null;
}

/**
 * Renda passiva: o patrimônio que paga `income` por mês (em dinheiro de hoje) só com os
 * rendimentos, sem gastar o principal e mantendo o poder de compra. A renda mensal é o
 * rendimento real do mês: (1 + i·(1 − IR)) / (1 + π) − 1, com i e π mensais (o IR incide sobre
 * o rendimento nominal). Patrimônio em dinheiro de hoje = renda ÷ esse rendimento; no fim do
 * prazo, em valores da época, multiplica pela inflação acumulada.
 * null quando o rendimento real não é positivo (os juros não vencem a inflação).
 */
export function passiveCapital(
  income: number,
  p: Pick<Plan, "annualRate" | "inflation" | "tax" | "months">,
): { realMonthly: number; capitalReal: number; capital: number } | null {
  const i = monthlyFromAnnual(p.annualRate) * (1 - (p.tax ?? 0));
  const pi = monthlyFromAnnual(p.inflation);
  const realMonthly = (1 + i) / (1 + pi) - 1;
  if (!(realMonthly > 1e-9)) return null;
  const capitalReal = income / realMonthly;
  return { realMonthly, capitalReal, capital: capitalReal * Math.pow(1 + p.inflation, p.months / 12) };
}
