// Financiamento imobiliário (Brasil): tabela SAC ou PRICE com seguros MIP/DFI, tarifa,
// atualização do saldo (TR, IPCA…) e amortizações extras. Regras tiradas de simulações
// reais (Banestes, Caixa, Santander) e conferidas centavo a centavo nos testes:
// - taxa mensal = (1 + efetiva anual)^(1/12) − 1; a "nominal" que os bancos mostram é mensal × 12;
// - juros = saldo × taxa mensal; cada componente é arredondado ao centavo;
// - SAC: amortização = saldo ÷ meses restantes; PRICE: prestação fixa (amortização + juros);
// - MIP = % do saldo (pode subir por faixa de idade, no mês do aniversário); DFI = % do imóvel;
// - seguro "postecipado" (Banestes): cobra sobre o saldo antes da parcela;
//   "antecipado" (Caixa, Santander): parcela 0 na assinatura, e cada parcela já paga o mês
//   seguinte, sobre o saldo depois da amortização (a última não tem seguro);
// - CET = taxa interna de retorno (efetiva anual) do fluxo: recebe o financiamento menos as
//   tarifas pagas à vista e a parcela 0, paga as parcelas. Como os bancos, sem TR e sem extras.
// Sem DOM, sem texto: erros são códigos.

export type System = "sac" | "price";
export type RateKind = "effective" | "nominal" | "monthly";
export type InsuranceTiming = "arrears" | "advance";

/** Faixa de idade do MIP: vale a partir de `from` anos. Taxa mensal (fração). */
export interface AgeBand {
  from: number;
  rate: number;
}

/** Amortização extra, paga junto com a parcela `start` e repetida a cada `every` meses (0 = uma vez). */
export interface Extra {
  amount: number;
  start: number;
  every: number;
}

export interface Loan {
  principal: number;
  months: number;
  /** Taxa de juros mensal (fração). Ver monthlyRate. */
  rate: number;
  system: System;
  /** Atualização monetária do saldo por mês (fração), ex. TR projetada. */
  index?: number;
  propertyValue: number;
  /** MIP: taxa mensal sobre o saldo. Com `mipBands` e `birth`, a taxa vem da faixa da idade. */
  mipRate: number;
  mipBands?: AgeBand[];
  /** Nascimento "AAAA-MM" (só mês e ano: o aniversário conta a partir do 1º do mês). */
  birth?: string;
  /** DFI: taxa mensal sobre o valor do imóvel. */
  dfiRate: number;
  adminFee: number;
  /** Tarifas pagas à vista (avaliação etc.): só entram no CET. */
  upfrontFees: number;
  insurance: InsuranceTiming;
  /** Data da assinatura "AAAA-MM-DD"; a parcela k vence k meses depois. */
  start: string;
  extras?: Extra[];
  /**
   * Orçamento mensal fixo: a partir da parcela `start`, o que sobra de `amount` depois da
   * parcela do mês vai para amortização extra (além das extras de `extras`).
   */
  budget?: { amount: number; start: number };
  /** Depois de uma extra: reduzir o prazo (mantém a parcela) ou a parcela (mantém o prazo). */
  extraMode?: "term" | "installment";
}

export interface Row {
  n: number;
  /** Vencimento "AAAA-MM-DD". */
  date: string;
  amortization: number;
  interest: number;
  /** Atualização monetária somada ao saldo neste mês (não é paga na parcela). */
  correction: number;
  mip: number;
  dfi: number;
  fee: number;
  /** Prestação total (amortização + juros + seguros + tarifa). */
  installment: number;
  extra: number;
  balance: number;
}

export interface Totals {
  paid: number;
  interest: number;
  amortization: number;
  insurance: number;
  fees: number;
  correction: number;
  extras: number;
}

export interface Schedule {
  /** Inclui a parcela 0 (seguro antecipado na assinatura), quando houver. */
  rows: Row[];
  /** Quantidade de parcelas mensais (menor que o prazo se as extras quitarem antes). */
  months: number;
  totals: Totals;
}

export type LoanError = "principal" | "months" | "rate" | "property" | "start";

/** Centavos, com empate para o par (como o Banestes: 97,245 → 97,24). */
function r2(x: number): number {
  const c = x * 100;
  const f = Math.floor(c);
  const d = c - f;
  if (Math.abs(d - 0.5) < 1e-6) return (f % 2 === 0 ? f : f + 1) / 100;
  return Math.round(c) / 100;
}

/** Taxa mensal a partir da taxa anual informada (efetiva, nominal) ou já mensal. Frações. */
export function monthlyRate(value: number, kind: RateKind): number {
  if (kind === "effective") return Math.pow(1 + value, 1 / 12) - 1;
  if (kind === "nominal") return value / 12;
  return value;
}
export const effectiveAnnual = (monthly: number) => Math.pow(1 + monthly, 12) - 1;
export const nominalAnnual = (monthly: number) => monthly * 12;

/** Prestação PRICE (só amortização + juros). */
export function pricePayment(principal: number, rate: number, months: number): number {
  if (rate === 0) return principal / months;
  const f = Math.pow(1 + rate, months);
  return (principal * rate * f) / (f - 1);
}

/** "AAAA-MM-DD" + k meses, no mesmo dia (ou no último dia do mês, se não existir). */
export function addMonths(date: string, k: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + k;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  // dias do mês sem Date.UTC (que lê anos 0–99 como 1900–1999); ano sempre com 4 dígitos
  const leap = (ny % 4 === 0 && ny % 100 !== 0) || ny % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][nm - 1];
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Idade (anos completos) numa data, contando o aniversário a partir do 1º do mês. */
export function ageAt(birth: string, date: string): number {
  const [by, bm] = birth.split("-").map(Number);
  const [y, m] = date.split("-").map(Number);
  return y - by - (m < bm ? 1 : 0);
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
// o campo de data passa por 0002, 0020, 0202… enquanto se digita o ano: fora disso é inválido
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;
const isSigningDate = (s: string) => isDate(s) && Number(s.slice(0, 4)) >= MIN_YEAR && Number(s.slice(0, 4)) <= MAX_YEAR;

export function validate(loan: Loan): LoanError | null {
  if (!(loan.principal > 0)) return "principal";
  if (!(loan.propertyValue >= 0)) return "property";
  if (!Number.isInteger(loan.months) || loan.months < 1 || loan.months > 600) return "months";
  if (!(loan.rate >= 0) || loan.rate > 0.2) return "rate";
  if (!isSigningDate(loan.start)) return "start";
  return null;
}

function mipRateAt(loan: Loan, date: string): number {
  const bands = loan.mipBands;
  if (!bands?.length || !loan.birth) return loan.mipRate;
  const age = ageAt(loan.birth, date);
  const sorted = [...bands].sort((a, b) => a.from - b.from);
  let rate = sorted[0].rate;
  for (const b of sorted) if (age >= b.from) rate = b.rate;
  return rate;
}

function extraAt(extras: Extra[] | undefined, n: number): number {
  let sum = 0;
  for (const e of extras ?? []) {
    if (!(e.amount > 0) || n < e.start) continue;
    if (n === e.start || (e.every > 0 && (n - e.start) % e.every === 0)) sum += e.amount;
  }
  return sum;
}

/** Tabela completa. Supõe um empréstimo válido (ver validate). */
export function schedule(loan: Loan): Schedule {
  const { months, rate, system } = loan;
  const index = loan.index ?? 0;
  const advance = loan.insurance === "advance";
  // Como o Banestes (conferido nas 240 linhas): contas sem arredondar, centavos só na saída.
  const dfi = loan.propertyValue * loan.dfiRate;
  const rows: Row[] = [];
  let balance = loan.principal;
  // "Nível" da parcela: amortização (SAC) ou prestação sem seguros (PRICE). Acompanha a
  // atualização monetária; é recalculado depois de uma extra que reduz a parcela.
  let level = system === "sac" ? balance / months : pricePayment(balance, rate, months);
  const paidOff = (b: number) => b < 0.005;

  if (advance) {
    const mip = balance * mipRateAt(loan, loan.start);
    rows.push({ n: 0, date: loan.start, amortization: 0, interest: 0, correction: 0, mip: r2(mip), dfi: r2(dfi), fee: 0, installment: r2(mip + dfi), extra: 0, balance: r2(balance) });
  }

  for (let n = 1; n <= months && !paidOff(balance); n++) {
    const date = addMonths(loan.start, n);
    const correction = balance * index;
    balance += correction;
    level *= 1 + index;
    const interest = balance * rate;
    const remaining = months - n + 1;
    let amortization = system === "sac" ? level : level - interest;
    if (remaining === 1 || amortization > balance) amortization = balance;
    const before = balance;
    balance -= amortization;
    let extra = Math.min(extraAt(loan.extras, n), balance);
    balance -= extra;
    const fee = loan.adminFee;
    const mipRate = mipRateAt(loan, date);
    // Orçamento: parcela + extra do orçamento = orçamento (em centavos exatos).
    const budget = loan.budget && n >= loan.budget.start && loan.budget.amount > 0 ? loan.budget.amount : 0;
    if (budget > 0 && !paidOff(balance)) {
      const fixed = amortization + interest + fee;
      let x: number;
      if (!advance) {
        x = budget - r2(fixed + before * mipRate + dfi);
      } else if (budget - fixed >= balance) {
        x = balance; // quita: a última parcela não tem seguro antecipado
      } else {
        // o seguro antecipado incide sobre o saldo depois da extra: B = fixo + DFI + m·(S − x) + x
        x = (budget - fixed - dfi - mipRate * balance) / (1 - mipRate);
        if (x > 0) x = budget - r2(fixed + dfi + mipRate * (balance - x)); // fecha nos centavos
      }
      x = Math.min(Math.max(0, x), balance);
      extra += x;
      balance -= x;
    }
    if (paidOff(balance)) balance = 0;
    const last = balance === 0;
    const mip = advance ? (last ? 0 : balance * mipRate) : before * mipRate;
    const rowDfi = advance && last ? 0 : dfi;
    rows.push({
      n,
      date,
      amortization: r2(amortization),
      interest: r2(interest),
      correction: r2(correction),
      mip: r2(mip),
      dfi: r2(rowDfi),
      fee,
      installment: r2(amortization + interest + mip + rowDfi + fee),
      extra: r2(extra),
      balance: r2(balance),
    });
    if (extra > 0 && loan.extraMode === "installment" && balance > 0) {
      const left = months - n;
      level = system === "sac" ? balance / left : pricePayment(balance, rate, left);
    }
  }

  const sum = (f: (r: Row) => number) => r2(rows.reduce((s, r) => s + f(r), 0));
  return {
    rows,
    months: rows.at(-1)!.n,
    totals: {
      paid: sum((r) => r.installment + r.extra),
      interest: sum((r) => r.interest),
      amortization: sum((r) => r.amortization + r.extra),
      insurance: sum((r) => r.mip + r.dfi),
      fees: sum((r) => r.fee),
      correction: sum((r) => r.correction),
      extras: sum((r) => r.extra),
    },
  };
}

/** Taxa mensal que zera o valor presente do fluxo (bisseção). */
function irr(received: number, payments: number[]): number {
  const pv = (m: number) => payments.reduce((s, c, k) => s + c / Math.pow(1 + m, k + 1), 0);
  let lo = -0.5;
  let hi = 1;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > received) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Custo Efetivo Total (efetivo ao ano, fração), como os bancos informam: fluxo do contrato
 * sem atualização monetária, sem extras e sem orçamento mensal.
 */
export function cet(loan: Loan): number {
  const s = schedule({ ...loan, index: 0, extras: [], budget: undefined });
  const zero = s.rows.find((r) => r.n === 0)?.installment ?? 0;
  const payments = s.rows.filter((r) => r.n > 0).map((r) => r.installment);
  return effectiveAnnual(irr(loan.principal - loan.upfrontFees - zero, payments));
}

/** Parcela 1 (a primeira mensal) e a última. */
export const firstRow = (s: Schedule) => s.rows.find((r) => r.n === 1)!;
export const lastRow = (s: Schedule) => s.rows.at(-1)!;

/** Soma por ano do vencimento, para a tabela agrupada. */
export function byYear(rows: Row[]): { year: number; rows: Row[]; paid: number; balance: number }[] {
  const out: { year: number; rows: Row[]; paid: number; balance: number }[] = [];
  for (const r of rows) {
    const year = Number(r.date.slice(0, 4));
    let g = out.at(-1);
    if (!g || g.year !== year) out.push((g = { year, rows: [], paid: 0, balance: 0 }));
    g.rows.push(r);
    g.paid = r2(g.paid + r.installment + r.extra);
    g.balance = r.balance;
  }
  return out;
}
