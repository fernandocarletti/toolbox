import { describe, expect, it } from "vitest";
import { annualFromMonthly, monthlyFromAnnual, monthsToTarget, passiveCapital, project, requiredMonthly, type Plan } from "./compound";

// 1% ao mês exato
const ONE_PCT = annualFromMonthly(0.01);
const base: Plan = { initial: 0, monthly: 1000, annualRate: ONE_PCT, months: 12, inflation: 0 };

/** Valor futuro fechado: P(1+i)^n + c((1+i)^n − 1)/i. */
const fv = (P: number, c: number, i: number, n: number) => P * (1 + i) ** n + c * (((1 + i) ** n - 1) / i);

describe("rates", () => {
  it("annual ↔ monthly are inverses (effective)", () => {
    expect(monthlyFromAnnual(0.1268250301319698)).toBeCloseTo(0.01, 12);
    expect(annualFromMonthly(monthlyFromAnnual(0.1365))).toBeCloseTo(0.1365, 12);
  });
});

describe("project", () => {
  it("matches Excel FV(1%, 12, -1000) = 12,682.50", () => {
    expect(project(base).balance).toBeCloseTo(12682.5, 2);
  });
  it("matches the closed form with an initial amount, over 30 years", () => {
    const p: Plan = { initial: 10000, monthly: 1500, annualRate: 0.1, months: 360, inflation: 0 };
    const r = project(p);
    expect(r.balance).toBeCloseTo(fv(10000, 1500, monthlyFromAnnual(0.1), 360), 4);
    expect(r.invested).toBe(10000 + 1500 * 360);
    expect(r.interest).toBeCloseTo(r.balance - r.invested, 6);
  });
  it("yearly rows add up and the last one can be partial", () => {
    const r = project({ ...base, initial: 500, months: 30 });
    expect(r.years.map((y) => [y.year, y.months])).toEqual([[1, 12], [2, 12], [3, 6]]);
    expect(500 + r.years.reduce((a, y) => a + y.contributed, 0)).toBeCloseTo(r.invested, 6);
    expect(r.years[0].contributed).toBe(12000);
    expect(r.years.reduce((a, y) => a + y.interest, 0)).toBeCloseTo(r.interest, 6);
    expect(r.years.at(-1)!.balance).toBe(r.balance);
    expect(r.points).toHaveLength(31);
  });
  it("today's money divides by accumulated inflation", () => {
    const r = project({ ...base, inflation: 0.1 });
    expect(r.netReal).toBeCloseTo(r.net / 1.1, 8);
    expect(r.years[0].balanceReal).toBeCloseTo(r.balance / 1.1, 8);
  });
  it("indexed contributions go up every 12 months", () => {
    const r = project({ ...base, months: 25, inflation: 0.1, indexContributions: true });
    expect(r.invested).toBeCloseTo(12 * 1000 + 12 * 1100 + 1210, 6);
    expect(r.lastContribution).toBeCloseTo(1210, 8);
  });
  it("income tax only on the gain", () => {
    const r = project({ ...base, tax: 0.15 });
    expect(r.tax).toBeCloseTo(0.15 * (12682.5 - 12000), 1);
    expect(r.net).toBeCloseTo(r.balance - r.tax, 8);
    // sem ganho (taxa zero), sem imposto
    expect(project({ ...base, annualRate: 0, tax: 0.15 }).tax).toBe(0);
  });
  it("crossover: the month's interest first beats the contribution", () => {
    // aporte 100 a 1%: os juros do mês passam 100 quando o saldo passa 10.000
    const r = project({ ...base, monthly: 100, months: 120 });
    const m = r.crossoverMonth!;
    expect(r.points[m - 1].balance * 0.01).toBeGreaterThanOrEqual(100);
    expect(r.points[m - 2].balance * 0.01).toBeLessThan(100);
    expect(project({ ...base, monthly: 0, initial: 1000 }).crossoverMonth).toBeNull();
  });
});

describe("requiredMonthly", () => {
  it("matches Excel PMT(1%, 12, 0, -12682.50) = 1,000", () => {
    expect(requiredMonthly(12682.5, base)).toBeCloseTo(1000, 2);
  });
  it("R$ 1 million in 20 years at 10% a year matches the closed form, rounded up to the cent", () => {
    const i = monthlyFromAnnual(0.1);
    const exact = 1_000_000 / (((1 + i) ** 240 - 1) / i);
    const c = requiredMonthly(1_000_000, { ...base, annualRate: 0.1, months: 240 });
    expect(c).toBeGreaterThanOrEqual(exact);
    expect(c - exact).toBeLessThan(0.011);
    expect(project({ ...base, monthly: c, annualRate: 0.1, months: 240 }).balance).toBeGreaterThanOrEqual(1_000_000);
  });
  it("is 0 when the initial amount already gets there", () => {
    expect(requiredMonthly(1000, { ...base, initial: 5000 })).toBe(0);
  });
  it("a goal in today's money, with tax, and with indexed contributions needs more", () => {
    const p: Plan = { ...base, annualRate: 0.1, months: 240, inflation: 0.05 };
    const nominal = requiredMonthly(1_000_000, p);
    const real = requiredMonthly(1_000_000, p, true);
    const taxed = requiredMonthly(1_000_000, { ...p, tax: 0.15 });
    expect(real).toBeGreaterThan(nominal);
    expect(taxed).toBeGreaterThan(nominal);
    expect(project({ ...p, monthly: real }).netReal).toBeGreaterThanOrEqual(1_000_000);
    // corrigindo o aporte, o do primeiro ano é menor (os seguintes sobem)
    expect(requiredMonthly(1_000_000, { ...p, indexContributions: true }, true)).toBeLessThan(real);
  });
  it("works with a zero rate", () => {
    expect(requiredMonthly(12000, { ...base, annualRate: 0 })).toBeCloseTo(1000, 2);
  });
});

describe("monthsToTarget", () => {
  it("first month at or above the target", () => {
    expect(monthsToTarget(12000, { ...base, months: 0 })).toBe(12);
    expect(monthsToTarget(12682.5, { ...base, months: 0 })).toBe(12);
    expect(monthsToTarget(12683, { ...base, months: 0 })).toBe(13);
    expect(monthsToTarget(0, base)).toBe(0);
  });
  it("null when it never gets there in 100 years", () => {
    expect(monthsToTarget(1e15, { ...base, annualRate: 0 })).toBeNull();
  });
  it("in today's money takes longer", () => {
    const p: Plan = { ...base, annualRate: 0.1, inflation: 0.05 };
    expect(monthsToTarget(1_000_000, p, true)!).toBeGreaterThan(monthsToTarget(1_000_000, p)!);
  });
});

describe("passiveCapital", () => {
  it("without inflation or tax it is income ÷ monthly rate (perpetuity)", () => {
    const r = passiveCapital(1000, { annualRate: ONE_PCT, inflation: 0, months: 120 })!;
    expect(r.realMonthly).toBeCloseTo(0.01, 12);
    expect(r.capitalReal).toBeCloseTo(100_000, 4);
    expect(r.capital).toBeCloseTo(100_000, 4);
  });
  it("keeps purchasing power: the real return pays the income, the capital grows with inflation", () => {
    const p = { annualRate: 0.1, inflation: 0.04, months: 240 };
    const r = passiveCapital(10_000, p)!;
    const real = 1.1 ** (1 / 12) / 1.04 ** (1 / 12) - 1;
    expect(r.realMonthly).toBeCloseTo(real, 12);
    expect(r.capitalReal).toBeCloseTo(10_000 / real, 4);
    expect(r.capital).toBeCloseTo(r.capitalReal * 1.04 ** 20, 2);
    // um mês depois: o rendimento nominal paga a renda corrigida e o patrimônio sobe com a inflação
    const i = monthlyFromAnnual(0.1);
    const pi = monthlyFromAnnual(0.04);
    expect(r.capital * i - 10_000 * 1.04 ** 20 * (1 + pi)).toBeCloseTo(r.capital * pi, 4);
  });
  it("income tax on the return needs more capital", () => {
    const p = { annualRate: 0.1, inflation: 0.04, months: 240 };
    expect(passiveCapital(10_000, { ...p, tax: 0.15 })!.capitalReal).toBeGreaterThan(passiveCapital(10_000, p)!.capitalReal);
  });
  it("null when the return doesn't beat inflation", () => {
    expect(passiveCapital(1000, { annualRate: 0.04, inflation: 0.05, months: 12 })).toBeNull();
    expect(passiveCapital(1000, { annualRate: 0.05, inflation: 0.05, months: 12 })).toBeNull();
  });
});
