// Amortizar o financiamento ou investir (Brasil). Usa a tabela de src/lib/mortgage para o
// financiamento "como está hoje": saldo devedor = principal, meses que faltam = prazo (um
// contrato em andamento se comporta como um novo com esse saldo e esse prazo, em SAC e PRICE).
//
// Linha do tempo: o mês 1 é a próxima parcela. O dinheiro disponível (um valor de uma vez, no
// mês 1, e/ou um valor todo mês) vai junto com a parcela, nos dois caminhos:
// - investir: paga as parcelas normais e aplica o dinheiro;
// - amortizar: o dinheiro abate o saldo (reduzindo o prazo ou a parcela) e tudo o que deixa
//   de ser pago em relação ao contrato normal (parcela menor, ou a parcela inteira depois de
//   quitar) é aplicado no mesmo investimento.
// Assim os dois gastam exatamente o mesmo todo mês, até o fim do prazo original, e o que se
// compara é o patrimônio: investimentos (líquidos, se resgatados naquele mês) − saldo devedor.
//
// Investimento: taxa bruta efetiva ao ano, mensalizada; cada aporte paga IR sobre o próprio
// rendimento pela tabela regressiva conforme a sua idade no resgate (22,5% até 180 dias … 15%
// acima de 720); custódia da B3 mês a mês sobre o saldo (Tesouro Selic: só sobre o que passa
// de R$ 10 mil), descontada antes do IR. Supõe um título levado até o fim: sem marcação a
// mercado e sem o IR de um vencimento no meio do caminho.
//
// "Rendimento de amortizar" = o que cada real de saldo custa por mês: atualização (TR), juros
// sobre o saldo atualizado e o seguro MIP, que também incide sobre o saldo. Sem imposto.
// Sem DOM, sem texto: erros são códigos.

import { irRate, SELIC_CUSTODY_EXEMPT } from "./fixed-income";
import { monthlyRate, schedule, validate as validateLoan, type Loan, type Row, type System } from "./mortgage/mortgage";

export interface Investment {
  /** Rendimento bruto efetivo ao ano (fração). */
  annual: number;
  /** Paga IR pela tabela regressiva (LCI/LCA: false). */
  taxed: boolean;
  /** Alíquota única no lugar da tabela, com `taxed: false` (LCI/LCA emitidas desde 2027: 0,05). */
  flatTax?: number;
  /** Custódia ao ano (fração), ex. 0,002 no Tesouro Direto. */
  custody?: number;
  /** Saldo isento de custódia (Tesouro Selic: R$ 10 mil). */
  custodyExempt?: number;
}

export interface Plan {
  /** Saldo devedor hoje. */
  balance: number;
  /** Parcelas que faltam. */
  months: number;
  /** Juros ao mês (fração). */
  rate: number;
  system: System;
  /** Atualização do saldo ao mês (TR), fração. */
  index?: number;
  /** MIP ao mês sobre o saldo (fração). */
  mipRate?: number;
  /** Encargos fixos por mês (tarifa de administração, seguro DFI). */
  fixed?: number;
  /** Dinheiro disponível de uma vez, junto com a próxima parcela. */
  lump: number;
  /** Dinheiro disponível todo mês, até o fim do prazo original. */
  monthly: number;
  /** Ao amortizar: reduzir o prazo ou a parcela. */
  mode: "term" | "installment";
  invest: Investment;
}

export interface Path {
  /** Patrimônio no fim do prazo original: investimentos líquidos (o saldo já é zero). */
  final: number;
  /** Primeiro mês em que os investimentos líquidos cobrem o saldo devedor (livre da dívida). */
  debtFree: number;
  /** Por mês (índice 0 = mês 1): saldo devedor, investimentos líquidos de IR. */
  balance: number[];
  invested: number[];
  /** Juros pagos ao banco no caminho todo. */
  interest: number;
  /** IR que sairia no resgate ao fim do prazo. */
  tax: number;
}

export interface Outcome {
  months: number;
  /** Quanto rende amortizar, ao ano (fração), sem imposto. */
  loanCost: number;
  /** Rendimento bruto ao ano com que investir empata com amortizar; null se nenhum até 100%. */
  tie: number | null;
  amortize: Path;
  invest: Path;
  /** O outro modo de amortizar (prazo ↔ parcela): patrimônio no fim. */
  otherModeFinal: number;
  /** Parcela do mês 1 sem amortizar, e a do mês 2 em cada caminho (depois da amortização). */
  installment: number;
  installmentAfter: number;
  /** amortize.final − invest.final. */
  diff: number;
}

export type PlanError = "balance" | "months" | "rate" | "money" | "return";

export function validate(p: Plan): PlanError | null {
  const code = validateLoan(loanOf(p));
  if (code === "principal") return "balance";
  if (code === "months") return "months";
  if (code) return "rate";
  if (!(p.lump >= 0) || !(p.monthly >= 0) || !(p.lump + p.monthly > 0)) return "money";
  if (!(p.invest.annual > -1) || p.invest.annual > 10) return "return";
  return null;
}

/** Custo de cada real de saldo, ao ano: atualização × juros, mais o MIP sobre o saldo atualizado. */
export function loanCost(p: Pick<Plan, "rate" | "index" | "mipRate">): number {
  const idx = p.index ?? 0;
  const month = (1 + idx) * (1 + p.rate) - 1 + (1 + idx) * (p.mipRate ?? 0);
  return Math.pow(1 + month, 12) - 1;
}

function loanOf(p: Plan, extras = false, mode = p.mode): Loan {
  return {
    principal: p.balance,
    months: p.months,
    rate: p.rate,
    system: p.system,
    index: p.index ?? 0,
    propertyValue: 0,
    mipRate: p.mipRate ?? 0,
    dfiRate: 0,
    adminFee: p.fixed ?? 0,
    upfrontFees: 0,
    insurance: "arrears",
    start: "2000-01-01", // só os números importam aqui: a página põe as datas
    extras: extras
      ? [
          { amount: p.lump, start: 1, every: 0 },
          { amount: p.monthly, start: 1, every: 1 },
        ]
      : [],
    extraMode: mode,
  };
}

/** Alíquota de IR de um aporte com essa idade em meses. */
const rateAt = (inv: Investment, months: number) => (inv.taxed ? irRate(Math.round((months * 365) / 12)) : (inv.flatTax ?? 0));

/**
 * Conta de investimento com aportes mensais (deposits[0] = mês 1). Devolve o valor líquido de
 * IR se tudo fosse resgatado em cada mês (`series`) ou só no último (`final`, `tax`).
 */
export function account(deposits: number[], inv: Investment, series = true): { net: number[]; final: number; tax: number } {
  const g = Math.pow(1 + inv.annual, 1 / 12) - 1;
  const cm = 1 - Math.pow(1 - (inv.custody ?? 0), 1 / 12);
  const exempt = inv.custodyExempt ?? 0;
  const n = deposits.length;
  // índice acumulado do crescimento (juros e custódia): um aporte do mês k vale d × I[t] ÷ I[k] no mês t
  const I = new Array<number>(n);
  let total = 0;
  let idx = 1;
  for (let t = 0; t < n; t++) {
    if (t > 0) {
      const grown = total * (1 + g);
      const charged = cm > 0 && grown > exempt ? 1 - exempt / grown : 0;
      const f = (1 + g) * (1 - charged * cm);
      total *= f;
      idx *= f;
    }
    I[t] = idx;
    total += deposits[t];
  }
  const at = (t: number) => {
    let net = 0;
    let tax = 0;
    for (let k = 0; k <= t; k++) {
      const d = deposits[k];
      if (!(d > 0)) continue;
      const value = (d * I[t]) / I[k];
      const due = rateAt(inv, t - k) * Math.max(0, value - d);
      net += value - due;
      tax += due;
    }
    return { net, tax };
  };
  const end = n ? at(n - 1) : { net: 0, tax: 0 };
  return { net: series ? deposits.map((_, t) => at(t).net) : [], final: end.net, tax: end.tax };
}

interface Flows {
  /** Aportes de cada caminho, mês a mês. */
  deposits: number[];
  balance: number[];
  interest: number;
}

const byMonth = (rows: Row[], n: number) => rows.find((r) => r.n === n);

/** Aportes e saldo de quem investe e de quem amortiza (num dos modos), com o mesmo gasto mensal. */
function flows(p: Plan, mode: Plan["mode"]): { invest: Flows; amortize: Flows; installment: number; installmentAfter: number } {
  const base = schedule(loanOf(p));
  const paid = schedule(loanOf(p, true, mode));
  const n = p.months;
  const invest: Flows = { deposits: [], balance: [], interest: base.totals.interest };
  const amortize: Flows = { deposits: [], balance: [], interest: paid.totals.interest };
  for (let m = 1; m <= n; m++) {
    const b = byMonth(base.rows, m);
    const a = byMonth(paid.rows, m);
    const planned = (m === 1 ? p.lump : 0) + p.monthly;
    const out = (b?.installment ?? 0) + planned;
    invest.deposits.push(planned);
    invest.balance.push(b?.balance ?? 0);
    amortize.deposits.push(Math.max(0, out - (a ? a.installment + a.extra : 0)));
    amortize.balance.push(a?.balance ?? 0);
  }
  return { invest, amortize, installment: byMonth(base.rows, 1)!.installment, installmentAfter: byMonth(paid.rows, 2)?.installment ?? 0 };
}

function path(f: Flows, inv: Investment): Path {
  const acc = account(f.deposits, inv);
  const free = acc.net.findIndex((v, t) => v >= f.balance[t] - 0.005);
  return { final: acc.final, debtFree: free < 0 ? f.deposits.length : free + 1, balance: f.balance, invested: acc.net, interest: f.interest, tax: acc.tax };
}

/** Compara os dois caminhos. Supõe um plano válido (ver validate). */
export function compare(p: Plan): Outcome {
  const f = flows(p, p.mode);
  const other = flows(p, p.mode === "term" ? "installment" : "term");
  const amortize = path(f.amortize, p.invest);
  const invest = path(f.invest, p.invest);

  // rendimento bruto que empata: quem investe aplica antes, então ganha mais com taxa maior
  const gap = (annual: number) => {
    const inv = { ...p.invest, annual };
    return account(f.invest.deposits, inv, false).final - account(f.amortize.deposits, inv, false).final;
  };
  let tie: number | null = null;
  if (gap(0) < 0 && gap(1) > 0) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (gap(mid) < 0) lo = mid;
      else hi = mid;
    }
    tie = (lo + hi) / 2;
  }

  return {
    months: p.months,
    loanCost: loanCost(p),
    tie,
    amortize,
    invest,
    otherModeFinal: account(other.amortize.deposits, p.invest, false).final,
    installment: f.installment,
    installmentAfter: f.installmentAfter,
    diff: amortize.final - invest.final,
  };
}

// ---------------------------------------------------------------- neste mês
// A decisão de um mês só: o dinheiro deste mês vai para o saldo ou para o investimento?
// Compara duas taxas ao ano: o que o saldo custa (sem imposto) e o que o investimento rende
// líquido de IR e custódia, pelo tempo em que o dinheiro ficaria aplicado.

export interface MonthInput {
  /** Juros do contrato ao mês (fração), atualização (TR) ao mês e MIP ao mês sobre o saldo. */
  rate: number;
  index?: number;
  mipRate?: number;
  invest: Investment;
  /** Valor deste mês (conta para a isenção de custódia do Tesouro Selic e para os reais). */
  amount: number;
  /** Meses em que o dinheiro ficaria investido (define a alíquota do IR). */
  months: number;
}

export interface MonthOutcome {
  /** O que amortizar rende ao ano (fração), sem imposto. */
  loanCost: number;
  /** O que o investimento rende ao ano, líquido de IR e custódia, nesse prazo. */
  investNet: number;
  /** Alíquota de IR nesse prazo (0 se isento). */
  taxRate: number;
  /** Quanto o valor vira em cada caminho ao fim do prazo. */
  amortizeValue: number;
  investValue: number;
  /** amortizeValue − investValue. */
  diff: number;
  /** Rendimento bruto ao ano com que o investimento empata; null se nenhum até 100%. */
  tieGross: number | null;
  /** Juros do contrato ao ano (efetivos) abaixo dos quais investir ganha; null se nem a 0%. */
  tieLoanRate: number | null;
}

export type MonthError = "rate" | "amount" | "months" | "return";

export function validateMonth(m: MonthInput): MonthError | null {
  if (!(m.rate >= 0) || m.rate > 0.2 || !((m.index ?? 0) >= 0) || !((m.mipRate ?? 0) >= 0)) return "rate";
  if (!(m.amount > 0)) return "amount";
  if (!Number.isInteger(m.months) || m.months < 1 || m.months > 600) return "months";
  if (!(m.invest.annual > -1) || m.invest.annual > 10) return "return";
  return null;
}

/** Valor líquido de um aporte único depois de `months` meses. */
function lumpNet(amount: number, months: number, inv: Investment): number {
  const deposits = new Array<number>(months + 1).fill(0);
  deposits[0] = amount;
  return account(deposits, inv, false).final;
}

/** Amortizar ou investir o dinheiro deste mês. Supõe uma entrada válida (ver validateMonth). */
export function decideMonth(m: MonthInput): MonthOutcome {
  const cost = loanCost(m);
  const years = m.months / 12;
  const amortizeValue = m.amount * Math.pow(1 + cost, years);
  const investValue = lumpNet(m.amount, m.months, m.invest);
  const investNet = Math.pow(investValue / m.amount, 1 / years) - 1;

  let tieGross: number | null = null;
  const gap = (annual: number) => lumpNet(m.amount, m.months, { ...m.invest, annual }) - amortizeValue;
  if (gap(0) <= 0 && gap(1) > 0) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (gap(mid) < 0) lo = mid;
      else hi = mid;
    }
    tieGross = (lo + hi) / 2;
  }

  // juros do contrato com que o custo do saldo iguala o rendimento líquido (inverte loanCost)
  const idx = m.index ?? 0;
  const month = Math.pow(1 + investNet, 1 / 12) - 1;
  const tieMonthly = (1 + month - (1 + idx) * (m.mipRate ?? 0)) / (1 + idx) - 1;
  const tieLoanRate = tieMonthly > 0 ? Math.pow(1 + tieMonthly, 12) - 1 : null;

  return {
    loanCost: cost,
    investNet,
    taxRate: rateAt(m.invest, m.months),
    amortizeValue,
    investValue,
    diff: amortizeValue - investValue,
    tieGross,
    tieLoanRate,
  };
}

/** Juros do contrato (% ao ano) com que a aba "neste mês" abre. */
export const EXAMPLE_RATE = 11.5;

/**
 * O exemplo com que a aba "neste mês" abre: contrato a `EXAMPLE_RATE`, MIP de 0,02% ao mês,
 * R$ 10 mil no Tesouro Selic (100% da taxa, custódia de 0,20% com a isenção) por 5 anos.
 * `cdi` e `trYear` em % ao ano. Usado no build (o texto "quando vale a pena") e no navegador.
 */
export function exampleMonth(cdi: number, trYear: number): MonthInput {
  return {
    rate: monthlyRate(EXAMPLE_RATE / 100, "effective"),
    index: monthlyRate(trYear / 100, "effective"),
    mipRate: 0.0002,
    invest: { annual: cdi / 100, taxed: true, custody: 0.002, custodyExempt: SELIC_CUSTODY_EXEMPT },
    amount: 10000,
    months: 60,
  };
}
