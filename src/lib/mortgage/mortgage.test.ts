import { describe, expect, it } from "vitest";
import { addMonths, ageAt, byYear, cet, effectiveAnnual, firstRow, lastRow, monthlyRate, nominalAnnual, schedule, validate, type Loan } from "./mortgage";
// Tabelas das simulações reais: [parcela, prestação, juros, MIP, DFI, saldo]
import banestesSac from "./fixtures/banestes-sac.json";
import banestesPrice from "./fixtures/banestes-price.json";
import santanderSac from "./fixtures/santander-sac.json";

const pct = (x: number) => x / 100;

// Banestes, 29/01/2026: R$ 720.000 em 240 meses, 11,69% a.a. efetivos + TR, imóvel de
// R$ 900.000, tarifa R$ 25, avaliação R$ 2.000. MIP por faixa de idade: nascimento e faixas
// fictícios (deslocados em anos inteiros), que mudam a taxa nas mesmas parcelas da simulação.
const banestes: Loan = {
  principal: 720000,
  months: 240,
  rate: monthlyRate(pct(11.69), "effective"),
  system: "sac",
  propertyValue: 900000,
  mipRate: pct(0.0126),
  mipBands: [
    { from: 36, rate: pct(0.0126) },
    { from: 41, rate: pct(0.01547) },
    { from: 46, rate: pct(0.02161) },
    { from: 51, rate: pct(0.03029) },
    { from: 56, rate: pct(0.04809) },
  ],
  birth: "1985-07",
  dfiRate: 27.54 / 900000,
  adminFee: 25,
  upfrontFees: 2000,
  insurance: "arrears",
  start: "2026-01-28",
};

// Santander, 23/11/2026: R$ 720.000 em 240 meses, SAC, 13,09% a.a. efetivos + TR, sem tarifa
// mensal, avaliação R$ 1.950. Seguro antecipado (parcela 0) e MIP fixo.
const santander: Loan = {
  principal: 720000,
  months: 240,
  rate: pct(1.03038606), // a tabela usa 1,03038606% a.m. (13,09% a.a. arredondado)
  system: "sac",
  propertyValue: 900000,
  mipRate: pct(0.0266),
  dfiRate: pct(0.0051),
  adminFee: 0,
  upfrontFees: 1950,
  insurance: "advance",
  start: "2026-11-23",
};

/** `cents`: diferença aceita na prestação (o Santander soma as partes já arredondadas). */
function expectMatches(loan: Loan, expected: number[][], cents = 0) {
  const rows = schedule(loan).rows;
  expect(rows).toHaveLength(expected.length);
  expected.forEach(([n, installment, interest, mip, dfi, balance], i) => {
    const r = rows[i];
    expect(r.n).toBe(n);
    expect({ n, interest: r.interest, mip: r.mip, dfi: r.dfi, balance: r.balance }).toEqual({ n, interest, mip, dfi, balance });
    expect(Math.abs(r.installment - installment), `parcela ${n}`).toBeLessThanOrEqual(cents / 100 + 1e-9);
  });
}

describe("taxas", () => {
  it("efetiva → mensal → nominal, como nas simulações", () => {
    const m = monthlyRate(pct(11.69), "effective");
    expect(nominalAnnual(m) * 100).toBeCloseTo(11.11, 2); // Banestes mostra 11,11% nominal
    expect(nominalAnnual(monthlyRate(pct(11.19), "effective")) * 100).toBeCloseTo(10.65, 2); // Caixa
    expect(monthlyRate(pct(13.09), "effective") * 100).toBeCloseTo(1.03, 2); // Santander: 1,03% a.m.
    expect(effectiveAnnual(monthlyRate(pct(12), "nominal")) * 100).toBeCloseTo(12.6825, 4);
  });
});

describe("Banestes (seguro postecipado, MIP por idade)", () => {
  it("SAC: as 240 parcelas, centavo a centavo", () => expectMatches(banestes, banestesSac));
  it("PRICE: as 240 parcelas, centavo a centavo", () => expectMatches({ ...banestes, system: "price" }, banestesPrice));
  it("CET 12,14% (SAC) e 12,11% (PRICE)", () => {
    expect(cet(banestes) * 100).toBeCloseTo(12.14, 2);
    expect(cet({ ...banestes, system: "price" }) * 100).toBeCloseTo(12.11, 2);
  });
  it("primeira e última parcela", () => {
    const s = schedule(banestes);
    expect(firstRow(s).installment).toBe(9807.33);
    expect(lastRow(s).installment).toBe(3081.75);
    expect(s.months).toBe(240);
  });
});

describe("Santander (seguro antecipado, parcela 0)", () => {
  it("SAC: parcela 0 e as 240 parcelas (prestação a 1 centavo)", () => expectMatches(santander, santanderSac, 1));
  it("CET 13,64%", () => expect(cet(santander) * 100).toBeCloseTo(13.64, 2));
});

describe("Caixa (seguro antecipado)", () => {
  // 24/11/2026, R$ 720.000 em 420 meses, 11,19% a.a. efetivos, MIP 0,0154% sobre o saldo
  // depois da amortização, DFI R$ 59,40, tarifa R$ 25. Seguro à vista R$ 170,28.
  const caixa: Loan = {
    ...santander,
    months: 420,
    rate: monthlyRate(pct(11.19), "effective"),
    mipRate: pct(0.0154),
    dfiRate: 59.4 / 900000,
    adminFee: 25,
    start: "2026-11-24",
  };
  it("parcelas 0 a 3", () => {
    const rows = schedule(caixa).rows;
    expect(rows[0].installment).toBe(170.28);
    expect(rows.slice(1, 4).map((r) => [r.date, r.mip])).toEqual([
      ["2026-12-24", 110.62],
      ["2027-01-24", 110.35],
      ["2027-02-24", 110.09],
    ]);
    // saldos da Caixa: 718.285,71, 716.571,42, 714.857,13 (ela arredonda a amortização a cada mês)
    [718285.71, 716571.42, 714857.13].forEach((b, i) => expect(Math.abs(rows[i + 1].balance - b)).toBeLessThanOrEqual(0.011));
    // A Caixa arredonda a amortização (1.714,29) e a taxa da tabela difere em centavos.
    expect(rows[2].installment).toBeCloseTo(8286.22, 1);
    expect(rows[3].installment).toBeCloseTo(8270.74, 1);
  });
});

describe("atualização monetária (TR)", () => {
  it("corrige o saldo antes dos juros e a SAC segue quitando no prazo", () => {
    const s = schedule({ ...banestes, index: monthlyRate(pct(2), "effective") });
    const r1 = firstRow(s);
    expect(r1.correction).toBeCloseTo(720000 * monthlyRate(0.02, "effective"), 2);
    expect(r1.amortization).toBeGreaterThan(3000);
    expect(s.months).toBe(240);
    expect(lastRow(s).balance).toBe(0);
    expect(s.totals.amortization).toBeCloseTo(720000 + s.totals.correction, 0); // somas de linhas arredondadas
  });
  it("PRICE também quita no prazo", () => {
    const s = schedule({ ...banestes, system: "price", index: 0.002 });
    expect(s.months).toBe(240);
    expect(lastRow(s).balance).toBe(0);
  });
  it("o CET ignora a TR, como nos bancos", () => expect(cet({ ...banestes, index: 0.002 })).toBeCloseTo(cet(banestes), 10));
});

describe("amortizações extras", () => {
  const base = schedule(banestes);
  it("reduzir o prazo: mesma amortização, termina antes e paga menos juros", () => {
    const s = schedule({ ...banestes, extras: [{ amount: 1000, start: 1, every: 1 }], extraMode: "term" });
    expect(s.rows[1].amortization).toBe(3000);
    expect(s.months).toBe(180); // 4.000 por mês: 720.000 ÷ 4.000
    expect(lastRow(s).balance).toBe(0);
    expect(s.totals.interest).toBeLessThan(base.totals.interest);
    expect(s.totals.extras + s.rows.reduce((a, r) => a + r.amortization, 0)).toBeCloseTo(720000, 2);
  });
  it("reduzir a parcela: mantém o prazo e recalcula a amortização", () => {
    const s = schedule({ ...banestes, extras: [{ amount: 120000, start: 12, every: 0 }], extraMode: "installment" });
    expect(s.months).toBe(240);
    expect(s.rows[11].amortization).toBe(3000); // parcela 12, junto com a extra
    expect(s.rows[12].amortization).toBe(r((720000 - 36000 - 120000) / 228));
    expect(lastRow(s).balance).toBe(0);
  });
  it("anual, a partir da parcela 12", () => {
    const s = schedule({ ...banestes, extras: [{ amount: 10000, start: 12, every: 12 }], extraMode: "term" });
    expect(s.rows.filter((x) => x.extra > 0).map((x) => x.n).slice(0, 3)).toEqual([12, 24, 36]);
  });
  it("extra maior que o saldo quita e para", () => {
    const s = schedule({ ...banestes, extras: [{ amount: 10_000_000, start: 3, every: 0 }] });
    expect(s.months).toBe(3);
    expect(s.rows[2].extra).toBe(711000);
    expect(lastRow(s).balance).toBe(0);
  });
  it("com seguro antecipado, a última parcela não tem seguro", () => {
    const s = schedule({ ...santander, extras: [{ amount: 10_000_000, start: 3, every: 0 }] });
    expect(lastRow(s).n).toBe(3);
    expect(lastRow(s).mip).toBe(0);
    expect(lastRow(s).dfi).toBe(0);
  });
});

describe("orçamento mensal fixo", () => {
  const budget = { amount: 20000, start: 1 };
  const outflow = (x: { installment: number; extra: number }) => r(x.installment + x.extra);

  it("seguro postecipado: parcela + extra = orçamento, todo mês até quitar", () => {
    const s = schedule({ ...banestes, budget });
    const monthly = s.rows.filter((x) => x.n > 0);
    expect(monthly[0].installment).toBe(9807.33);
    expect(monthly[0].extra).toBe(10192.67);
    for (const x of monthly.slice(0, -1)) expect(outflow(x), `parcela ${x.n}`).toBe(20000);
    expect(outflow(lastRow(s))).toBeLessThanOrEqual(20000);
    expect(lastRow(s).balance).toBe(0);
    expect(s.months).toBeLessThan(60);
  });

  it("seguro antecipado: o MIP do mês seguinte já sai do saldo depois da extra", () => {
    const s = schedule({ ...santander, budget });
    const monthly = s.rows.filter((x) => x.n > 0);
    for (const x of monthly.slice(0, -1)) expect(outflow(x), `parcela ${x.n}`).toBe(20000);
    const r1 = monthly[0];
    expect(r1.mip).toBeCloseTo(r1.balance * 0.000266, 2);
    expect(lastRow(s).mip).toBe(0);
    expect(lastRow(s).balance).toBe(0);
  });

  it("reduzir o prazo ou a parcela: mesmo resultado com orçamento fixo", () => {
    for (const loan of [banestes, { ...banestes, system: "price" as const }, santander]) {
      const term = schedule({ ...loan, budget, extraMode: "term" });
      const inst = schedule({ ...loan, budget, extraMode: "installment" });
      expect(inst.months).toBe(term.months);
      expect(Math.abs(inst.totals.paid - term.totals.paid)).toBeLessThan(1);
    }
  });

  it("orçamento menor que a parcela: sem extra naquele mês", () => {
    const s = schedule({ ...banestes, budget: { amount: 5000, start: 1 } });
    expect(s.rows[0].extra).toBe(0); // parcela 1 = 9.807,33
    const first = s.rows.find((x) => x.extra > 0)!;
    expect(r(first.installment + first.extra)).toBe(5000);
    expect(s.rows.filter((x) => x.n < first.n).every((x) => x.installment > 5000)).toBe(true);
  });

  it("começa na parcela indicada e soma com extras avulsas", () => {
    const s = schedule({ ...banestes, budget: { amount: 20000, start: 13 }, extras: [{ amount: 50000, start: 13, every: 0 }] });
    expect(s.rows.slice(0, 12).every((x) => x.extra === 0)).toBe(true);
    expect(r(s.rows[12].installment + s.rows[12].extra)).toBe(70000);
  });

  it("o CET ignora o orçamento", () => expect(cet({ ...banestes, budget })).toBeCloseTo(cet(banestes), 10));
});

const r = (x: number) => Math.round(x * 100) / 100;

describe("datas e idade", () => {
  it("soma meses mantendo o dia, ou o último dia do mês", () => {
    expect(addMonths("2026-01-28", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-23", 240)).toBe("2046-11-23");
    // ano bissexto e anos com menos de 4 dígitos (o campo de data passa por 0002, 0202… ao digitar)
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2100-01-31", 1)).toBe("2100-02-28");
    expect(addMonths("0002-01-31", 1)).toBe("0002-02-28");
    expect(addMonths("0202-12-15", 1)).toBe("0203-01-15");
  });
  it("idade conta o aniversário a partir do mês", () => {
    expect(ageAt("1985-07", "2026-06-28")).toBe(40);
    expect(ageAt("1985-07", "2026-07-01")).toBe(41);
  });
  it("agrupa por ano", () => {
    const g = byYear(schedule(banestes).rows);
    expect(g[0].year).toBe(2026);
    expect(g[0].rows).toHaveLength(11);
    expect(g.at(-1)!.balance).toBe(0);
  });
});

describe("validação", () => {
  it("códigos de erro", () => {
    expect(validate(banestes)).toBeNull();
    expect(validate({ ...banestes, principal: 0 })).toBe("principal");
    expect(validate({ ...banestes, months: 0 })).toBe("months");
    expect(validate({ ...banestes, months: 12.5 })).toBe("months");
    expect(validate({ ...banestes, rate: -0.01 })).toBe("rate");
    expect(validate({ ...banestes, start: "2026-13-01" })).toBe("start");
    for (const start of ["0002-01-01", "0202-01-01", "1899-12-31", "2201-01-01", "", "20271-01-01"]) expect(validate({ ...banestes, start }), start).toBe("start");
    expect(validate({ ...banestes, start: "1900-01-01" })).toBeNull();
  });
});
