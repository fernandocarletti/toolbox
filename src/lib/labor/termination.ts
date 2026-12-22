// Rescisão do contrato de trabalho (CLT): verbas, descontos e FGTS por tipo de saída.
// Impostos pelas tabelas de src/lib/payroll.ts. Sem DOM, sem texto (a página traduz os códigos).
//
// Regras (fontes no CLAUDE.md, bullet "Labor"):
// - Aviso prévio: 30 dias + 3 por ano completo de serviço, até 90 (Lei 12.506/2011; MTE: com 1 ano
//   completo, 33). O proporcional só vale a favor do empregado: quem pede demissão dá 30 dias.
//   Indenizado, ele projeta o fim do contrato para contar 13º e férias (CLT art. 487 §1º, OJ 82).
// - Sem justa causa (e rescisão indireta): saldo, aviso, 13º e férias proporcionais, férias
//   vencidas, tudo com 1/3 nas férias; multa de 40% do FGTS e saque.
// - Acordo (art. 484-A): aviso indenizado e multa pela metade (20%), saque de 80% da conta (multa
//   incluída, como a Caixa faz), sem seguro-desemprego.
// - Pedido de demissão: saldo, 13º e férias proporcionais (Súmula 261 TST, mesmo com menos de 1 ano),
//   férias vencidas; sem multa nem saque; aviso não cumprido pode ser descontado (art. 487 §2º).
// - Justa causa: saldo e férias vencidas; perde 13º e férias proporcionais.
// - Férias vencidas fora do prazo de concessão pagas em dobro (art. 137).
// - Impostos: INSS e IRRF no saldo de salário (tabela mensal) e no 13º (separado, melhor entre
//   deduções legais e desconto simplificado); férias indenizadas + 1/3 e aviso indenizado sem INSS nem IRRF.
// - FGTS: 8% sobre saldo, aviso indenizado e 13º (não sobre férias indenizadas); a multa incide
//   sobre o saldo da conta mais esses depósitos.
import { CURRENT, monthly, type Tables } from "../payroll";
import { addDays, daysInMonth, fullYears, serviceMonths, thirteenthMonthsIn, vacationMonths, type Ymd } from "./dates";
import { unemploymentInstallments, unemploymentValue } from "./unemployment";

export type TerminationType = "dismissal" | "indirect" | "agreement" | "resignation" | "cause";
export const TERMINATION_TYPES: TerminationType[] = ["dismissal", "resignation", "agreement", "cause", "indirect"];
/** Aviso: indenizado (pago sem trabalhar), trabalhado, dispensado pela empresa (pedido de demissão) ou não cumprido (descontado). */
export type Notice = "indemnified" | "worked" | "waived" | "unfulfilled";

export interface TerminationInput {
  /** Salário mensal bruto. */
  salary: number;
  admission: Ymd;
  /** Último dia trabalhado (com aviso trabalhado, o último dia do aviso). */
  end: Ymd;
  type: TerminationType;
  notice: Notice;
  /** Períodos de férias vencidos e não tirados (0 a 2; com 2, o mais antigo já passou do prazo e sai em dobro). */
  vacationDue?: number;
  /** Saldo da conta do FGTS deste emprego antes da rescisão; sem ele, uma estimativa. */
  fgtsBalance?: number;
  /** 1ª parcela do 13º já paga no ano (desconta do 13º da rescisão). */
  thirteenthAdvance?: boolean;
  dependents?: number;
  /** Número deste pedido de seguro-desemprego (1, 2 ou 3 = terceiro em diante). */
  unemploymentRequest?: 1 | 2 | 3;
}

export type ItemCode =
  | "balance" // saldo de salário
  | "notice" // aviso prévio indenizado
  | "thirteenth" // 13º proporcional
  | "vacationDue" // férias vencidas
  | "vacationDouble" // férias vencidas em dobro
  | "vacationProp" // férias proporcionais
  | "vacationThird"; // 1/3 das férias

export interface Item {
  code: ItemCode;
  value: number;
  /** Dias (saldo, aviso) ou avos (13º, férias proporcionais). */
  qty?: number;
}

export type DeductionCode = "inssBalance" | "irrfBalance" | "inss13" | "irrf13" | "advance13" | "noticeDeduction";

export interface Termination {
  items: Item[];
  gross: number;
  deductions: { code: DeductionCode; value: number }[];
  net: number;
  /** Dias de aviso pagos (indenizado) ou devidos; e o fim projetado pelo aviso indenizado. */
  noticeDays: number;
  projectedEnd: Ymd;
  years: number;
  fgts: {
    /** Saldo usado (o informado ou a estimativa). */
    balance: number;
    estimated: boolean;
    /** Depósitos da rescisão (8% sobre saldo, aviso e 13º). */
    deposits: number;
    /** Multa paga pela empresa na conta (40% ou 20%). */
    fine: number;
    fineRate: number;
    /** Quanto pode sacar (saldo + depósitos + multa, ou 80% no acordo; zero sem direito). */
    withdraw: number;
  };
  /** O tipo de saída dá direito ao seguro-desemprego. */
  unemployment: boolean;
  /** Parcelas e valor de cada uma, contando só este emprego (zero sem carência). */
  unemploymentInstallments: number;
  unemploymentValue: number;
  /** Meses de serviço neste emprego, com o aviso indenizado (para a carência do seguro, até 36). */
  monthsWorked: number;
  /** Saída depois de 20/12: o 13º do ano já foi pago e não entra na rescisão. */
  thirteenthPaidThisYear: boolean;
}

const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** Dias de aviso prévio do empregador: 30 + 3 por ano completo, até 90. */
export function noticeDays(years: number): number {
  return Math.min(90, 30 + 3 * Math.max(0, years));
}

export function termination(i: TerminationInput, t: Tables = CURRENT): Termination {
  const { salary, admission, end, type } = i;
  const dismissed = type === "dismissal" || type === "indirect" || type === "agreement";
  // um ano de serviço se completa no fim da véspera do aniversário (10/03/2023 a 09/03/2026 = 3 anos)
  const years = fullYears(admission, addDays(end, 1));
  // aviso: proporcional só quando a empresa dispensa; quem pede demissão deve 30 dias
  const days = dismissed ? noticeDays(years) : type === "resignation" ? 30 : 0;
  const indemnified = dismissed && i.notice === "indemnified";
  // no acordo o aviso indenizado é pago pela metade; a projeção do contrato segue o aviso inteiro
  // (interpretação: a lei só fala do valor; a página avisa)
  const paidDays = indemnified ? (type === "agreement" ? days / 2 : days) : 0;
  const projectedEnd = indemnified ? addDays(end, days) : end;
  const daily = salary / 30;

  const items: Item[] = [];
  // saldo de salário: dias trabalhados no último mês, da admissão se ela foi no mesmo mês
  // (mês comercial de 30 dias: o mês inteiro, de 1º ao último dia, é um salário)
  const sameMonth = admission.y === end.y && admission.m === end.m;
  const first = sameMonth ? admission.d : 1;
  const wholeMonth = first === 1 && end.d === daysInMonth(end.y, end.m);
  const monthDays = wholeMonth ? 30 : Math.min(30, end.d - first + 1);
  const balance = r2(daily * monthDays);
  items.push({ code: "balance", value: balance, qty: monthDays });
  if (paidDays) items.push({ code: "notice", value: r2(daily * paidDays), qty: paidDays });

  const cause = type === "cause";
  // 13º: o do ano do último dia já foi pago se a saída é depois de 20/12 (Lei 4.749 art. 1º);
  // sobram só os avos do ano seguinte, se o aviso indenizado chegar lá
  const paidThisYear = end.m === 12 && end.d > 20;
  const years13: { year: number; months: number }[] = [];
  if (!cause) {
    for (let y = end.y + (paidThisYear ? 1 : 0); y <= projectedEnd.y; y++) {
      const n = thirteenthMonthsIn(y, admission, projectedEnd);
      if (n) years13.push({ year: y, months: n });
    }
  }
  const months13 = years13.reduce((a, x) => a + x.months, 0);
  const thirteenth = r2((salary * months13) / 12);
  if (months13) items.push({ code: "thirteenth", value: thirteenth, qty: months13 });

  // férias vencidas: no máximo um período por ano completo de serviço
  const due = Math.max(0, Math.min(2, Math.floor(i.vacationDue ?? 0), years));
  let vacation = 0;
  if (due >= 1) {
    items.push({ code: "vacationDue", value: r2(salary), qty: 1 });
    vacation += salary;
  }
  if (due === 2) {
    // com dois períodos vencidos, o mais antigo passou do prazo de concessão: sai em dobro (art. 137)
    items.push({ code: "vacationDouble", value: r2(salary * 2), qty: 1 });
    vacation += salary * 2;
  }
  const monthsVac = cause ? 0 : vacationMonths(admission, end, projectedEnd);
  if (monthsVac) {
    const v = r2((salary * monthsVac) / 12);
    items.push({ code: "vacationProp", value: v, qty: monthsVac });
    vacation += v;
  }
  if (vacation) items.push({ code: "vacationThird", value: r2(vacation / 3) });
  const gross = r2(items.reduce((a, x) => a + x.value, 0));

  // impostos: saldo pela tabela mensal; cada 13º (de cada ano) em separado; o resto é isento
  const dependents = i.dependents ?? 0;
  const b = monthly(balance, { dependents }, t);
  let inss13 = 0;
  let irrf13 = 0;
  for (const y of years13) {
    const m = monthly(r2((salary * y.months) / 12), { dependents, thirteenth: true }, t);
    inss13 += m.inss;
    irrf13 += m.irrf;
  }
  const deductions: Termination["deductions"] = [];
  if (b.inss) deductions.push({ code: "inssBalance", value: b.inss });
  if (b.irrf) deductions.push({ code: "irrfBalance", value: b.irrf });
  if (inss13) deductions.push({ code: "inss13", value: r2(inss13) });
  if (irrf13) deductions.push({ code: "irrf13", value: r2(irrf13) });
  // a 1ª parcela já paga só conta para o 13º do ano do último dia (se ele ainda não foi quitado)
  const own13 = years13.find((y) => y.year === end.y);
  const advance = i.thirteenthAdvance && own13 ? r2(Math.min((salary * own13.months) / 12, salary / 2)) : 0;
  if (advance) deductions.push({ code: "advance13", value: advance });
  // pedido de demissão sem cumprir o aviso: a empresa pode descontar os 30 dias (art. 487 §2º),
  // até o que houver a receber (a compensação na rescisão não passa de um salário, art. 477 §5º)
  if (type === "resignation" && i.notice === "unfulfilled") {
    const left = gross - deductions.reduce((a, x) => a + x.value, 0);
    const value = r2(Math.max(0, Math.min(salary, left)));
    if (value) deductions.push({ code: "noticeDeduction", value });
  }
  const net = r2(gross - deductions.reduce((a, x) => a + x.value, 0));

  // FGTS: 8% de saldo, aviso indenizado e 13º (menos a 1ª parcela, que já teve o seu depósito);
  // a multa incide sobre a conta mais esses depósitos
  const deposits = r2(0.08 * (balance + daily * paidDays + thirteenth - advance));
  // estimativa sem rendimento nem saques: 8% dos salários até o mês anterior, dos 13º e do 1/3 das
  // férias de cada ano completo (o último mês e o 13º do ano entram nos depósitos da rescisão)
  const estimated = i.fgtsBalance === undefined;
  const before = serviceMonths(admission, addDays({ y: end.y, m: end.m, d: 1 }, -1));
  const fullYearsBefore = Math.floor(before / 12);
  const fgtsBalance = estimated ? r2(0.08 * salary * (before + fullYearsBefore + fullYearsBefore / 3)) : i.fgtsBalance!;
  const fineRate = type === "agreement" ? 0.2 : dismissed ? 0.4 : 0;
  const fine = r2((fgtsBalance + deposits) * fineRate);
  const account = fgtsBalance + deposits + fine;
  // acordo: saque de 80% do que há na conta, multa incluída (Caixa, código de saque 07)
  const withdraw = r2(type === "agreement" ? account * 0.8 : dismissed ? account : 0);

  // seguro-desemprego: só a demissão sem justa causa e a rescisão indireta; meses deste emprego,
  // com o aviso indenizado (ele integra o tempo de serviço, art. 487 §1º)
  const months = serviceMonths(admission, projectedEnd);
  const unemployment = type === "dismissal" || type === "indirect";
  const installments = unemployment ? unemploymentInstallments(Math.min(36, months), i.unemploymentRequest ?? 1) : 0;
  return {
    items,
    gross,
    deductions,
    net,
    noticeDays: days,
    projectedEnd,
    years,
    fgts: { balance: fgtsBalance, estimated, deposits, fine, fineRate, withdraw },
    unemployment,
    unemploymentInstallments: installments,
    unemploymentValue: installments ? unemploymentValue(salary) : 0,
    monthsWorked: months,
    thirteenthPaidThisYear: paidThisYear && !cause,
  };
}
