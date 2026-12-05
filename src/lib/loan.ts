// Financiamento de veículo e empréstimo pessoal (CDC, tabela Price): parcela, IOF, tarifas,
// CET e tabela; e o caminho inverso, a taxa a partir da parcela. Sem DOM, sem texto.
//
// - Parcelas mensais no mesmo dia do mês, a 1ª um, dois ou três meses depois da contratação.
//   Na carência maior, os juros dos meses a mais entram no saldo e a Price corre sobre ele
//   (nenhuma linha com amortização negativa). Tabela em forma fechada (estável em prazos longos).
// - IOF (Decreto 6.306/2007 art. 7º I "b", §1º e §15; pessoa física): 0,0082% ao dia sobre cada
//   amortização pelos dias corridos até o vencimento (até 365) + 0,38% sobre o principal.
//   Moto (art. 8º XXVI): só os 0,38%. Carro com isenção (art. 9º VI: taxista, pessoa com
//   deficiência, Lei 8.383 art. 72): sem IOF. Financiado, o IOF incide sobre ele mesmo (ponto fixo).
// - CET (Resolução CMN 4.881/2020 art. 4º): a taxa anual que, em dias corridos sobre 365, iguala o
//   que a pessoa recebe (menos o que pagou à vista) às parcelas; ao mês, a equivalente.

export interface IofRates {
  /** Alíquota diária (fração ao dia). */
  daily: number;
  /** Alíquota adicional, uma vez sobre o principal. */
  extra: number;
  /** Dias máximos da parte diária. */
  capDays: number;
}

/** IOF crédito pessoa física (Decreto 6.306/2007 art. 7º; valores conferidos na fonte, ver CLAUDE.md). */
export const IOF_PF: IofRates = { daily: 0.000082, extra: 0.0038, capDays: 365 };

export type IofKind = "normal" | "motorcycle" | "exempt";

export function iofRates(kind: IofKind): IofRates {
  if (kind === "motorcycle") return { ...IOF_PF, daily: 0 };
  if (kind === "exempt") return { daily: 0, extra: 0, capDays: 365 };
  return IOF_PF;
}

export interface LoanInput {
  /** Valor que você recebe (empréstimo) ou o preço menos a entrada (veículo). */
  amount: number;
  /** Juros ao mês (fração). */
  rate: number;
  months: number;
  /** Tarifas (cadastro, registro do contrato, avaliação do bem). */
  fees?: number;
  /** Seguro prestamista (valor). */
  insurance?: number;
  /** IOF, tarifas e seguro entram no financiamento (padrão) ou são pagos à vista. */
  financeCosts?: boolean;
  /** Meses até a 1ª parcela (1, 2 ou 3; padrão 1). */
  firstMonth?: number;
  /** Data da contratação (AAAA-MM-DD), para contar os dias corridos do IOF e do CET. */
  start?: string;
  iof?: IofRates;
}

export interface LoanRow {
  n: number;
  /** Vencimento (AAAA-MM-DD) e dias corridos desde a contratação. */
  date: string;
  days: number;
  payment: number;
  interest: number;
  amortization: number;
  balance: number;
}

export interface LoanResult {
  /** Principal do contrato (valor + o que foi financiado). */
  financed: number;
  iof: number;
  fees: number;
  insurance: number;
  payment: number;
  totalPaid: number;
  /** Tudo o que se paga além do valor recebido: juros, IOF, tarifas, seguro. */
  cost: number;
  /** Só os juros (os da carência incluídos). */
  interest: number;
  /** Juros dos meses de carência, somados ao saldo antes da 1ª parcela. */
  graceInterest: number;
  /** Pago à vista na assinatura (quando os custos não são financiados). */
  upfront: number;
  /** CET ao ano (dias corridos, base 365) e o equivalente ao mês. */
  cetAnnual: number;
  cetMonthly: number;
  rows: LoanRow[];
}

const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** Vencimentos: o mesmo dia do mês, a 1ª `firstMonth` meses depois (no último dia, se o mês for mais curto). */
export function dueDates(start: string, months: number, firstMonth = 1): string[] {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: months }, (_, k) => {
    const total = y * 12 + (m - 1) + firstMonth + k;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
    return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  });
}

const dayNum = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000;
/** Dias corridos entre duas datas ISO. */
export const daysBetween = (a: string, b: string) => dayNum(b) - dayNum(a);

/**
 * Saldo depois da carência: com a 1ª parcela em `firstMonth` meses, os juros dos meses a mais
 * entram no saldo (capitalizados), e a tabela Price corre sobre ele.
 */
export const graceBalance = (principal: number, rate: number, firstMonth = 1) => principal * Math.pow(1 + rate, firstMonth - 1);

/** Parcela fixa que quita `principal` à taxa mensal `rate`, a 1ª em `firstMonth` meses. */
export function payment(principal: number, rate: number, months: number, firstMonth = 1): number {
  const b = graceBalance(principal, rate, firstMonth);
  if (rate === 0) return b / months;
  return (b * rate) / (1 - Math.pow(1 + rate, -months));
}

/**
 * Tabela de amortização, em forma fechada (sem acumular erro de arredondamento linha a linha):
 * na Price, a amortização da parcela k é a parcela descontada pelos meses que faltam,
 * p ÷ (1 + i)^(n − k + 1), e o saldo é o valor presente das parcelas seguintes.
 */
function table(principal: number, rate: number, months: number, firstMonth: number) {
  const p = payment(principal, rate, months, firstMonth);
  const pv = (k: number) => (rate === 0 ? p * k : (p * (1 - Math.pow(1 + rate, -k))) / rate);
  return Array.from({ length: months }, (_, j) => {
    const k = j + 1;
    const amortization = rate === 0 ? p : p / Math.pow(1 + rate, months - k + 1);
    return { n: k, payment: p, interest: p - amortization, amortization, balance: k === months ? 0 : pv(months - k) };
  });
}

/**
 * Fração de IOF sobre o principal: adicional + diária × dias corridos (até o teto) de cada parte
 * do principal. Com carência, o principal de cada parcela é a amortização da tabela sobre o saldo
 * capitalizado, trazida de volta ao principal (proporcional). O IOF é linear no principal.
 */
function iofFactor(rate: number, days: number[], t: IofRates, firstMonth: number): number {
  const rows = table(1, rate, days.length, firstMonth);
  const total = rows.reduce((a, r) => a + r.amortization, 0);
  return t.extra + rows.reduce((a, r, k) => a + (r.amortization / total) * Math.min(days[k], t.capDays) * t.daily, 0);
}

/** IOF de um principal. */
export function iofOf(principal: number, rate: number, days: number[], t: IofRates = IOF_PF, firstMonth = 1): number {
  return principal * iofFactor(rate, days, t, firstMonth);
}

/** CET ao ano: a taxa que, em dias corridos sobre 365, leva o valor presente das parcelas a `received` (NaN fora do alcance). */
export function cetAnnual(received: number, payments: number[], days: number[]): number {
  const pv = (a: number) => payments.reduce((s, p, k) => s + p * Math.pow(1 + a, -days[k] / 365), 0);
  if (!(received > 0) || payments.some((p) => !Number.isFinite(p))) return NaN;
  const HI = 1e6;
  let lo = -0.99;
  let hi = HI;
  for (let k = 0; k < 120; k++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > received) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  return a > HI * 0.999 ? NaN : a;
}

/** Hoje no fuso de quem usa (não em UTC: depois das 21h no Brasil, o UTC já é amanhã). */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Só a parcela (sem tabela nem CET): o que a busca da taxa precisa, rápido. */
function paymentOnly(i: LoanInput): number {
  const firstMonth = i.firstMonth ?? 1;
  const start = i.start ?? localToday();
  const days = dueDates(start, i.months, firstMonth).map((d) => daysBetween(start, d));
  const financeCosts = i.financeCosts ?? true;
  const base = i.amount + (financeCosts ? (i.fees ?? 0) + (i.insurance ?? 0) : 0);
  const c = financeCosts ? iofFactor(i.rate, days, i.iof ?? IOF_PF, firstMonth) : 0;
  return payment(base + (base * c) / (1 - c), i.rate, i.months, firstMonth);
}

export function loan(i: LoanInput): LoanResult {
  const firstMonth = i.firstMonth ?? 1;
  const start = i.start ?? localToday();
  const dates = dueDates(start, i.months, firstMonth);
  const days = dates.map((d) => daysBetween(start, d));
  const t = i.iof ?? IOF_PF;
  const fees = i.fees ?? 0;
  const insurance = i.insurance ?? 0;
  const financeCosts = i.financeCosts ?? true;
  // o IOF é linear no principal; financiado, ele incide sobre si mesmo: base × c ÷ (1 − c)
  const base = i.amount + (financeCosts ? fees + insurance : 0);
  const c = iofFactor(i.rate, days, t, firstMonth);
  const iof = financeCosts ? (base * c) / (1 - c) : base * c;
  const financed = base + (financeCosts ? iof : 0);
  const rows = table(financed, i.rate, i.months, firstMonth);
  const p = rows[0]?.payment ?? 0;
  const upfront = financeCosts ? 0 : fees + insurance + iof;
  const totalPaid = p * i.months + upfront;
  const graceInterest = graceBalance(financed, i.rate, firstMonth) - financed;
  const interest = rows.reduce((a, r) => a + r.interest, 0) + graceInterest;
  const cet = cetAnnual(i.amount - upfront, rows.map((r) => r.payment), days);
  return {
    financed: r2(financed),
    iof: r2(iof),
    fees: r2(fees),
    insurance: r2(insurance),
    payment: r2(p),
    totalPaid: r2(totalPaid),
    cost: r2(totalPaid - i.amount),
    interest: r2(interest),
    graceInterest: r2(graceInterest),
    upfront: r2(upfront),
    cetAnnual: cet,
    cetMonthly: Math.pow(1 + cet, 1 / 12) - 1,
    rows: rows.map((r, k) => ({ n: r.n, date: dates[k], days: days[k], payment: r2(r.payment), interest: r2(r.interest), amortization: r2(r.amortization), balance: r2(r.balance) })),
  };
}

/**
 * Taxa de juros ao mês a partir da parcela que a loja ou o banco ofereceu (com os mesmos custos):
 * a que faz `loan()` dar essa parcela. NaN se a parcela não cobre nem o valor sem juros.
 */
export function rateFor(target: number, i: Omit<LoanInput, "rate">): number {
  const at = (rate: number) => {
    const p = paymentOnly({ ...i, rate });
    return Number.isFinite(p) ? p : Infinity;
  };
  if (!(target > 0) || at(0) > target) return NaN;
  // até 100% ao mês já cobre qualquer oferta real; acima disso, sem resposta útil
  let lo = 0;
  let hi = 1;
  if (at(hi) < target) return NaN;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (at(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Taxa ao mês ↔ ao ano (efetiva). */
export const annualOf = (monthly: number) => Math.pow(1 + monthly, 12) - 1;
export const monthlyOf = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;
