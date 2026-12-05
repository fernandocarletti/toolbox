import { describe, expect, it } from "vitest";
import { annual, grossFor, inss, irrfReduction, irrfTable, monthly } from "./payroll";

describe("INSS 2026 (Portaria Interministerial MPS/MF nº 13/2026)", () => {
  it("faixas progressivas", () => {
    expect(inss(1621)).toBe(121.58); // 7,5% de 1.621,00
    // 121,575 + 9% de 1.281,84 + 12% de 97,16
    expect(inss(3000)).toBe(248.6);
  });
  it("teto de R$ 8.475,55: contribuição máxima R$ 988,09", () => {
    expect(inss(8475.55)).toBe(988.09);
    expect(inss(20000)).toBe(988.09);
  });
});

describe("IRRF 2026 (Receita Federal, Lei 15.191/2025 e 15.270/2025)", () => {
  it("tabela mensal", () => {
    expect(irrfTable(2428.8)).toBe(0);
    expect(irrfTable(3000)).toBe(55.84); // 15% − 394,16
    expect(irrfTable(10000)).toBe(1841.27); // 27,5% − 908,73
  });
  it("redução: zera até R$ 5.000; R$ 978,62 − 0,133145 × renda até R$ 7.350", () => {
    // em R$ 5.000 com o desconto simplificado: 4.392,80 → 312,89, exatamente a redução máxima
    expect(irrfTable(5000 - 607.2)).toBe(312.89);
    expect(irrfReduction(5000, 312.89)).toBe(312.89);
    expect(irrfReduction(6000, 1000)).toBe(179.75); // 978,62 − 798,87
    expect(irrfReduction(7350, 1000)).toBe(0);
    expect(irrfReduction(6000, 100)).toBe(100); // limitada ao imposto
  });
  it("quem ganha até R$ 5.000 não paga IRRF", () => {
    expect(monthly(5000).irrf).toBe(0);
    expect(monthly(4000).irrf).toBe(0);
  });
  it("R$ 6.000: deduções legais (INSS 641,51) valem mais que o simplificado", () => {
    const m = monthly(6000);
    expect(m.inss).toBe(641.51);
    expect(m.simplifiedUsed).toBe(false);
    expect(m.irrfBase).toBe(5358.49);
    expect(m.irrfTable).toBe(564.85);
    expect(m.reduction).toBe(179.75);
    expect(m.irrf).toBe(385.1);
    expect(m.net).toBe(4973.39);
  });
  it("salário baixo: o desconto simplificado ganha das deduções legais", () => {
    expect(monthly(3000).simplifiedUsed).toBe(true);
  });
  it("dependentes reduzem a base", () => {
    expect(monthly(10000, { dependents: 2 }).irrf).toBeLessThan(monthly(10000).irrf);
    expect(monthly(10000, { dependents: 2 }).irrfBase).toBeCloseTo(monthly(10000).irrfBase - 2 * 189.59, 2);
  });
});

describe("descontos e ano", () => {
  it("vale-transporte: 6% do salário", () => {
    expect(monthly(3000, { transport: true }).transport).toBe(180);
  });
  it("ano: 11 salários + férias (salário + 1/3) + 13º, e FGTS de 8%", () => {
    const a = annual(6000);
    expect(a.gross).toBe(6000 * 12 + 2000 + 6000);
    expect(a.fgts).toBe(0.08 * 80000);
    expect(a.vacation.gross).toBe(8000);
    expect(a.thirteenth.simplifiedUsed).toBe(false);
    expect(a.net).toBeCloseTo(11 * a.regular.net + a.vacation.net + a.thirteenth.net, 2);
  });
  it("líquido → bruto é o inverso", () => {
    const g = grossFor(4973.39);
    expect(Math.abs(g - 6000)).toBeLessThan(0.02);
  });
});
