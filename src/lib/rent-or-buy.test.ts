import { describe, expect, it } from "vitest";
import { monthlyRate } from "./mortgage/mortgage";
import { breakEvenReturn, compare, validate, type RentOrBuy } from "./rent-or-buy";

const base: RentOrBuy = {
  propertyValue: 500000,
  rent: 2500,
  downPayment: 100000,
  purchaseCosts: 0.04,
  maintenance: 0.005,
  loan: {
    months: 360,
    rate: monthlyRate(0.115, "effective"),
    system: "sac",
    mipRate: 0.0002,
    dfiRate: 0.00005,
    adminFee: 25,
    upfrontFees: 0,
    insurance: "arrears",
    start: "2026-12-05",
  },
  years: 30,
  appreciation: 0.0495,
  rentIncrease: 0.0495,
  investReturn: 0.0915,
};

describe("alugar ou comprar", () => {
  it("os dois gastam o mesmo: sem juros nem valorização, o patrimônio é só o que sobrou", () => {
    const x: RentOrBuy = { ...base, appreciation: 0, rentIncrease: 0, investReturn: 0, maintenance: 0, years: 5 };
    const c = compare(x);
    const last = c.rows.at(-1)!;
    const rentTotal = c.rows.reduce((s, r) => s + r.rentPaid, 0);
    const ownerTotal = c.rows.reduce((s, r) => s + r.ownerPaid, 0);
    const initial = x.downPayment + x.propertyValue * x.purchaseCosts;
    // orçamento igual: aluguel + aportes de quem aluga = parcelas + aportes de quem compra
    const rentContrib = last.rentWealth - initial;
    const buyContrib = last.buyWealth - (x.propertyValue - last.balance);
    expect(rentTotal + rentContrib).toBeCloseTo(ownerTotal + buyContrib, 4);
  });

  it("compra à vista: sem financiamento, sem juros", () => {
    const c = compare({ ...base, downPayment: base.propertyValue });
    expect(c.principal).toBe(0);
    expect(c.sunk.interest).toBe(0);
    expect(c.rows.at(-1)!.balance).toBe(0);
  });

  it("aluguel zero: alugar sempre ganha", () => {
    const c = compare({ ...base, rent: 0 });
    expect(c.breakEvenYear).toBeNull();
    expect(c.rows.at(-1)!.rentWealth).toBeGreaterThan(c.rows.at(-1)!.buyWealth);
  });

  it("mais valorização favorece comprar", () => {
    const low = compare({ ...base, appreciation: 0.02 }).rows.at(-1)!;
    const high = compare({ ...base, appreciation: 0.08 }).rows.at(-1)!;
    expect(high.buyWealth - high.rentWealth).toBeGreaterThan(low.buyWealth - low.rentWealth);
  });

  it("custos que não voltam: juros e seguros vêm da tabela do financiamento", () => {
    const c = compare(base);
    expect(c.sunk.interest).toBeGreaterThan(0);
    expect(c.sunk.purchase).toBeCloseTo(20000, 6);
    expect(c.sunk.buyTotal).toBeCloseTo(c.sunk.interest + c.sunk.insurance + c.sunk.fees + c.sunk.purchase + c.sunk.maintenance, 6);
    // aluguel de 30 anos com reajuste anual: soma de uma progressão geométrica
    const expected = 2500 * 12 * ((Math.pow(1.0495, 30) - 1) / 0.0495);
    expect(c.sunk.rent).toBeCloseTo(expected, 2);
  });

  it("uma linha por ano e quitação no fim do prazo", () => {
    const c = compare(base);
    expect(c.rows).toHaveLength(30);
    expect(c.balance).toBe(0);
  });

  const gap = (c: ReturnType<typeof compare>) => c.rows.at(-1)!.buyWealth - c.rows.at(-1)!.rentWealth;

  it("seguro fiança: prêmio anual = taxa × 12 × aluguel, pago mês a mês e sem volta", () => {
    const sem = compare(base);
    const com = compare({ ...base, guarantee: { kind: "insurance", rate: 0.1 } });
    expect(sem.sunk.guarantee).toBe(0);
    expect(com.sunk.guarantee).toBeCloseTo(com.sunk.rent * 0.1, 4);
    expect(com.rows[0].rentPaid).toBeCloseTo(2500 * 12 * 1.1, 4);
    expect(com.sunk.rentTotal).toBeCloseTo(com.sunk.rent + com.sunk.guarantee, 4);
    // quem aluga gasta mais, então investe menos: comprar fica relativamente melhor
    expect(gap(com)).toBeGreaterThan(gap(sem));
  });

  it("seguro fiança sobre aluguel + condomínio e IPTU", () => {
    const c = compare({ ...base, guarantee: { kind: "insurance", rate: 0.1 }, condoIptu: 600 });
    expect(c.rows[0].rentPaid).toBeCloseTo(2500 * 12 + 0.1 * 12 * (2500 + 600), 4);
    expect(c.sunk.rent).toBeCloseTo(compare(base).sunk.rent, 4); // o condomínio em si não entra
  });

  it("título de capitalização: dinheiro parado corrigido pela TR, devolvido no fim", () => {
    const tr = 0.0015;
    const c = compare({ ...base, guarantee: { kind: "capitalization", amount: 30000, monthly: tr } });
    const none = compare(base);
    // custo = o que os 30 mil deixaram de render frente ao investimento
    const n = base.years * 12;
    const cost = 30000 * Math.pow(Math.pow(1 + base.investReturn, 1 / 12), n) - 30000 * Math.pow(1 + tr, n);
    expect(c.sunk.lockedCost).toBeCloseTo(cost, 4);
    expect(none.rows.at(-1)!.rentWealth - c.rows.at(-1)!.rentWealth).toBeCloseTo(cost, 4);
    expect(c.sunk.guarantee).toBe(0);
  });

  it("caução: rende como a poupança, custa menos que o título no mesmo valor", () => {
    const cap = compare({ ...base, guarantee: { kind: "capitalization", amount: 7500, monthly: 0.0015 } });
    const dep = compare({ ...base, guarantee: { kind: "deposit", amount: 7500, monthly: 0.0065 } });
    expect(dep.sunk.lockedCost).toBeGreaterThan(0);
    expect(dep.sunk.lockedCost).toBeLessThan(cap.sunk.lockedCost);
  });

  it("fiador e nenhuma garantia: sem custo", () => {
    const none = compare(base);
    for (const g of [{ kind: "guarantor" as const }, { kind: "none" as const }]) {
      const c = compare({ ...base, guarantee: g });
      expect(c.sunk.rentTotal).toBeCloseTo(none.sunk.rentTotal, 6);
      expect(c.rows.at(-1)!.rentWealth).toBeCloseTo(none.rows.at(-1)!.rentWealth, 6);
    }
  });

  it("rendimento de empate: com ele, comprar e alugar terminam iguais", () => {
    const be = breakEvenReturn(base)!;
    expect(be.aboveWins).toBe("rent"); // rendimento maior favorece quem aluga e investe
    const last = compare({ ...base, investReturn: be.value }).rows.at(-1)!;
    expect(last.buyWealth / last.rentWealth).toBeCloseTo(1, 6);
    expect(be.value).toBeGreaterThan(base.investReturn); // com 9,15%, comprar ganha
  });

  it("validação", () => {
    expect(validate(base)).toBeNull();
    expect(validate({ ...base, downPayment: 600000 })).toBe("down");
    expect(validate({ ...base, years: 0 })).toBe("years");
    expect(validate({ ...base, propertyValue: 0 })).toBe("property");
  });
});
