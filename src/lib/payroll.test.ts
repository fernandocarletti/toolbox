import { describe, expect, it } from "vitest";
import { annual, brackets, employerCost, grossFor, inss, irrfReduction, irrfTable, monthly, regimeRates, TABLES, type EmployerCost } from "./payroll";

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
  it("13º também usa o desconto simplificado quando é melhor (MAFON 2025, p. 195, e.7)", () => {
    const m = monthly(3_000, { thirteenth: true });
    expect(m.simplifiedUsed).toBe(true);
    expect(m.irrfBase).toBe(2_392.8);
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
    // com o custo do vale: o menor entre 6% e o custo
    expect(monthly(8000, { transport: true, transportCost: 220 }).transport).toBe(220);
    expect(monthly(3000, { transport: true, transportCost: 220 }).transport).toBe(180);
    expect(monthly(8000, { transportCost: 220 }).transport).toBe(0);
    expect(monthly(8000, { transport: true, transportCost: 220 }).net).toBe(Math.round((monthly(8000).net - 220) * 100) / 100);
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

describe("custo para o empregador (R$ 8.000, ano típico)", () => {
  // folha = 11 × 8.000 + 10.666,67 (férias + 1/3) + 8.000 (13º) = 106.666,67
  const sum = (c: EmployerCost) =>
    Math.round(
      (Object.values(c.employee).reduce((a, b) => a + b, 0) + Object.values(c.government).reduce((a, b) => a + b, 0)) * 100,
    ) / 100;
  it("Lucro Presumido/Real: 20% + RAT 2% + terceiros 5,8% + FGTS 8%", () => {
    const c = employerCost(8000);
    expect(c.wages).toBe(106666.67);
    expect(c.employerInss).toBe(21333.33);
    expect(c.rat).toBe(2133.33);
    expect(c.others).toBe(6186.67);
    expect(c.fgts).toBe(8533.33);
    expect(c.total).toBe(144853.33);
    expect(sum(c)).toBe(c.total);
  });
  it("Simples (anexos I–III e V): só FGTS além da folha", () => {
    const c = employerCost(8000, {}, regimeRates("simples"));
    expect(c.total).toBe(115200);
    expect(sum(c)).toBe(c.total);
  });
  it("Simples Anexo IV: 20% + RAT à parte, sem terceiros (LC 123 art. 13 §3º)", () => {
    const c = employerCost(8000, {}, regimeRates("simples-iv"));
    expect(c.others).toBe(0);
    expect(c.total).toBe(138666.66);
  });
  it("reoneração 2026: 10% da folha, sem o 13º (Lei 14.973/2024)", () => {
    const r = regimeRates("phase-in");
    expect(r.inss).toBe(0.1);
    const c = employerCost(8000, {}, r);
    expect(c.employerInss).toBe(9866.67); // 10% de 98.666,67
  });
  it("FAP multiplica o RAT; multa de 40% e benefícios entram no custo e vão para o empregado", () => {
    const c = employerCost(8000, { transport: true }, { ...regimeRates("general"), rat: 0.03, fap: 1.5 }, { fine: true, benefits: 1000 });
    expect(c.rat).toBe(4800); // 4,5% de 106.666,67
    expect(c.fine).toBe(3413.33);
    expect(c.employee.fgts).toBe(11946.66);
    expect(c.benefits).toBe(12000);
    expect(c.employee.deductions).toBe(5280); // VT: 6% de 8.000 × 11 meses
    expect(sum(c)).toBe(c.total);
  });
});

describe("faixas para exibir", () => {
  it("cada faixa começa um centavo depois da anterior; a última do IRRF não tem fim", () => {
    const b = brackets(TABLES.find((x) => x.year === 2026)!);
    expect(b.inss[0]).toEqual({ from: 0, to: 1621, rate: 0.075 });
    expect(b.inss[1].from).toBe(1621.01);
    expect(b.irrf.at(-1)).toEqual({ from: 4664.69, to: null, rate: 0.275, deduct: 908.73 });
  });
});
