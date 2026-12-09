// Férias com o contrato em curso (CLT arts. 129–145): dias pelo número de faltas, venda de até 1/3
// (abono pecuniário), 1/3 constitucional, adiantamento da 1ª parcela do 13º. Sem DOM, sem texto.
// Impostos: INSS e IRRF sobre férias + 1/3, calculados à parte do salário do mês. O abono é isento
// de INSS (Lei 8.212 art. 28 §9º "e" 6) e de IRRF (Ato Declaratório PGFN 6/2006, IN RFB 1.500/2014
// art. 62); o 1/3 sobre o abono, pago com o contrato em curso, entra na base do IRRF: é a posição
// da Receita (Solução de Consulta COSIT 209/2021, lida em dez/2026 numa reprodução, não no site da
// Receita), contestada por tributaristas mas seguida pelas folhas. Sem INSS sobre ele (prática
// usual; a lei não o cita). Tabelas de src/lib/payroll.ts.
import { CURRENT, monthly, type Tables } from "../payroll";

export interface VacationInput {
  salary: number;
  /** Faltas injustificadas no período aquisitivo (art. 130: até 5 → 30 dias; 6–14 → 24; 15–23 → 18; 24–32 → 12; mais → nenhum). */
  absences?: number;
  /** Dias vendidos (abono pecuniário): até 1/3 dos dias de direito (art. 143). */
  sold?: number;
  /** Dias de férias que vai tirar agora (o resto fica para outro período, até 3 períodos). */
  days?: number;
  /** Receber a 1ª parcela do 13º junto (art. 2º §2º da Lei 4.749/1965, pedida em janeiro). */
  advance13?: boolean;
  dependents?: number;
}

export interface Vacation {
  /** Dias de direito pelo número de faltas. */
  entitled: number;
  days: number;
  sold: number;
  pay: number;
  third: number;
  /** Abono pecuniário (dias vendidos), sem INSS nem IRRF, e o seu 1/3, sem INSS mas com IRRF. */
  soldPay: number;
  soldThird: number;
  advance13: number;
  inss: number;
  irrf: number;
  gross: number;
  net: number;
}

const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** Dias de férias pelo número de faltas injustificadas (art. 130). */
export function entitledDays(absences: number): number {
  if (absences <= 5) return 30;
  if (absences <= 14) return 24;
  if (absences <= 23) return 18;
  if (absences <= 32) return 12;
  return 0;
}

export function vacation(i: VacationInput, t: Tables = CURRENT): Vacation {
  const entitled = entitledDays(Math.max(0, Math.floor(i.absences ?? 0)));
  const sold = Math.min(Math.max(0, Math.floor(i.sold ?? 0)), Math.floor(entitled / 3));
  // cada período tem pelo menos 5 dias (art. 134 §1º), salvo se o direito for menor
  const max = entitled - sold;
  const days = Math.min(max, Math.max(Math.min(5, max), Math.floor(i.days ?? max)));
  const daily = i.salary / 30;
  const pay = r2(daily * days);
  const third = r2(pay / 3);
  const soldPay = r2(daily * sold);
  const soldThird = r2(soldPay / 3);
  const advance13 = i.advance13 ? r2(i.salary / 2) : 0;
  const m = monthly(r2(pay + third), { dependents: i.dependents ?? 0, irrfOnly: soldThird }, t);
  const gross = r2(pay + third + soldPay + soldThird + advance13);
  return {
    entitled,
    days,
    sold,
    pay,
    third,
    soldPay,
    soldThird,
    advance13,
    inss: m.inss,
    irrf: m.irrf,
    gross,
    net: r2(gross - m.inss - m.irrf),
  };
}
