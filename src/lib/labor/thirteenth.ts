// 13º salário (Lei 4.090/1962 e Lei 4.749/1965): 1/12 do salário por mês com 15 dias ou mais
// trabalhados no ano; 1ª parcela (metade, sem descontos) até 30/11, 2ª até 20/12 com o INSS e o
// IRRF do 13º inteiro (tributação exclusiva; deduções legais ou o desconto simplificado, o que for melhor). Sem DOM, sem texto.
import { CURRENT, monthly, type Tables } from "../payroll";

export interface ThirteenthInput {
  salary: number;
  /** Meses com 15 dias ou mais trabalhados no ano (1 a 12). */
  months?: number;
  /** 1ª parcela já recebida nas férias: em novembro não há mais nada a receber dela. */
  advancePaid?: boolean;
  dependents?: number;
}

export interface Thirteenth {
  months: number;
  gross: number;
  first: number;
  /** A 1ª parcela já foi paga antes (nas férias). */
  firstPaidBefore: boolean;
  inss: number;
  irrf: number;
  second: number;
  net: number;
}

const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

export function thirteenth(i: ThirteenthInput, t: Tables = CURRENT): Thirteenth {
  const months = Math.min(12, Math.max(0, Math.floor(i.months ?? 12)));
  const gross = r2((i.salary * months) / 12);
  // a 1ª parcela é metade do salário (proporcional aos meses de quem entrou no ano)
  const first = r2(gross / 2);
  const m = monthly(gross, { dependents: i.dependents ?? 0, thirteenth: true }, t);
  const second = r2(gross - first - m.inss - m.irrf);
  return { months, gross, first, firstPaidBefore: !!i.advancePaid, inss: m.inss, irrf: m.irrf, second, net: r2(gross - m.inss - m.irrf) };
}
