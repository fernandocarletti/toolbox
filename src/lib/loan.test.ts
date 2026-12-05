import { describe, expect, it } from "vitest";
import { cetAnnual, daysBetween, dueDates, iofOf, iofRates, loan, payment, rateFor } from "./loan";

const start = "2026-01-10";

describe("parcela Price e vencimentos", () => {
  it("a fórmula de sempre, com a 1ª parcela em um mês", () => {
    const i = 0.02;
    const n = 48;
    expect(payment(30_000, i, n)).toBeCloseTo((30_000 * i) / (1 - Math.pow(1 + i, -n)), 8);
  });
  it("1ª parcela em 2 meses: um mês a mais de juros", () => {
    expect(payment(10_000, 0.02, 12, 2)).toBeCloseTo(payment(10_000, 0.02, 12) * 1.02, 8);
  });
  it("sem juros: o valor dividido pelas parcelas", () => {
    expect(payment(12_000, 0, 12)).toBe(1_000);
  });
  it("vencimentos no mesmo dia do mês (último dia nos meses curtos)", () => {
    expect(dueDates("2026-01-31", 3)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(dueDates(start, 2, 3)).toEqual(["2026-04-10", "2026-05-10"]);
    expect(daysBetween(start, "2026-02-10")).toBe(31);
  });
});

describe("IOF pessoa física (Decreto 6.306/2007 art. 7º)", () => {
  it("0,38% sobre o principal + 0,0082% ao dia corrido sobre cada amortização, até 365 dias", () => {
    expect(iofOf(10_000, 0.02, [31])).toBeCloseTo(10_000 * (0.0038 + 31 * 0.000082), 6);
    expect(iofOf(10_000, 0.02, [400])).toBeCloseTo(10_000 * (0.0038 + 365 * 0.000082), 6);
  });
  it("financiado: o IOF incide sobre ele mesmo", () => {
    const r = loan({ amount: 10_000, rate: 0.02, months: 1, start });
    const rate = 0.0038 + 31 * 0.000082;
    expect(r.iof).toBeCloseTo((10_000 * rate) / (1 - rate), 2);
    expect(r.financed).toBeCloseTo(10_000 + r.iof, 2);
  });
  it("moto: só os 0,38%; isento: nada", () => {
    expect(loan({ amount: 10_000, rate: 0.02, months: 12, start, iof: iofRates("motorcycle") }).iof).toBeCloseTo((10_000 * 0.0038) / (1 - 0.0038), 2);
    expect(loan({ amount: 10_000, rate: 0.02, months: 12, start, iof: iofRates("exempt") }).iof).toBe(0);
  });
});

describe("financiamento", () => {
  const base = { amount: 40_000, rate: 0.0197, months: 48, fees: 900, start };
  it("parcela, totais e tabela fecham", () => {
    const r = loan(base);
    expect(r.financed).toBeCloseTo(40_000 + 900 + r.iof, 2);
    expect(r.rows).toHaveLength(48);
    expect(r.rows.at(-1)!.balance).toBe(0);
    expect(r.rows.reduce((a, x) => a + x.amortization, 0)).toBeCloseTo(r.financed, 0);
    expect(r.totalPaid).toBeCloseTo(r.payment * 48, 0);
    expect(r.cost).toBeCloseTo(r.totalPaid - 40_000, 2);
    expect(r.rows[0]).toMatchObject({ date: "2026-02-10", days: 31 });
  });
  it("CET (Resolução CMN 4.881): dias corridos sobre 365; sem IOF e tarifas, perto da taxa do contrato", () => {
    const clean = loan({ ...base, fees: 0, iof: iofRates("exempt") });
    // parcelas mensais em dias corridos: o CET anual fica perto de (1 + 1,97%)^12 − 1, não igual
    expect(clean.cetAnnual).toBeGreaterThan(Math.pow(1.0197, 12) - 1 - 0.005);
    expect(clean.cetAnnual).toBeLessThan(Math.pow(1.0197, 12) - 1 + 0.005);
    expect(loan(base).cetAnnual).toBeGreaterThan(clean.cetAnnual);
    const r = loan(base);
    expect(cetAnnual(40_000, r.rows.map((x) => x.payment), r.rows.map((x) => x.days))).toBeCloseTo(r.cetAnnual, 4);
  });
  it("custos pagos à vista: principal só com o valor, CET pelo valor líquido recebido", () => {
    const r = loan({ ...base, financeCosts: false });
    expect(r.upfront).toBeCloseTo(900 + r.iof, 2);
    expect(r.financed).toBe(40_000);
    expect(r.cetAnnual).toBeCloseTo(cetAnnual(40_000 - r.upfront, r.rows.map((x) => x.payment), r.rows.map((x) => x.days)), 4);
  });
});

describe("carência e prazos longos", () => {
  it("carência: os juros dos meses a mais vão para o saldo, nenhuma linha com amortização negativa", () => {
    const r = loan({ amount: 60_000, rate: 0.0197, months: 48, firstMonth: 3, start });
    expect(r.rows.every((x) => x.amortization > 0)).toBe(true);
    expect(r.graceInterest).toBeCloseTo(r.financed * (1.0197 ** 2 - 1), 2);
    expect(r.interest).toBeCloseTo(r.payment * 48 - r.financed, 0);
  });
  it("estável com taxa alta e prazo longo", () => {
    const r = loan({ amount: 60_000, rate: 0.15, months: 300, start });
    expect(r.payment).toBeCloseTo(r.financed * 0.15 / (1 - 1.15 ** -300), 2);
    expect(r.iof / r.financed).toBeGreaterThan(0.03); // a parte diária não some
    expect(Number.isFinite(loan({ amount: 60_000, rate: 0.5, months: 420, start }).payment)).toBe(true);
  });
});

describe("taxa a partir da parcela", () => {
  it("ida e volta em todos os prazos, com carência de 1 a 3 meses", () => {
    for (const rate of [0.0197, 0.0654])
      for (const firstMonth of [1, 2, 3])
        for (const months of [6, 24, 48, 59, 60, 72, 84, 120, 240, 420]) {
          const b = { amount: 60_000, months, firstMonth, start };
          const p = loan({ ...b, rate }).payment;
          expect(rateFor(p, b), `${rate} ${firstMonth} ${months}`).toBeCloseTo(rate, 4);
        }
  });
  it("é o inverso de loan()", () => {
    const r = loan({ amount: 40_000, rate: 0.0215, months: 48, fees: 900, start });
    expect(rateFor(r.payment, { amount: 40_000, months: 48, fees: 900, start })).toBeCloseTo(0.0215, 5);
  });
  it("parcela que não cobre nem o valor sem juros: NaN", () => {
    expect(rateFor(500, { amount: 40_000, months: 48, start })).toBeNaN();
  });
});
