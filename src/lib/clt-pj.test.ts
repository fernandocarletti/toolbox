import { describe, expect, it } from "vitest";
import { cltGrossFor, cltYear, pjBoth, pjInvoiceFor, pjYear, simplesExportRate, simplesRate } from "./clt-pj";

describe("Simples Nacional (LC 123/2006, Anexos III e V)", () => {
  it("alíquota efetiva = (receita × alíquota − parcela a deduzir) ÷ receita", () => {
    expect(simplesRate(180_000, "III")).toBeCloseTo(0.06, 10);
    expect(simplesRate(240_000, "III")).toBeCloseTo((240_000 * 0.112 - 9_360) / 240_000, 10); // 7,30%
    expect(simplesRate(180_000, "V")).toBeCloseTo(0.155, 10);
    expect(simplesRate(240_000, "V")).toBeCloseTo((240_000 * 0.18 - 4_500) / 240_000, 10); // 16,125%
    expect(simplesRate(1_000_000, "V")).toBeCloseTo((1_000_000 * 0.205 - 17_100) / 1_000_000, 10);
  });
});

describe("PJ no ano", () => {
  // R$ 15 mil por mês, 12 meses, contador R$ 300
  const base = { invoice: 15_000, accountant: 300, regime: "simples" as const };
  it("pró-labore mínimo: Fator R baixo, Anexo V", () => {
    const p = pjYear({ ...base, proLabore: "minimum" });
    expect(p.annex).toBe("V");
    expect(p.das).toBe(27_900); // 15,5% de 180 mil
    expect(p.inss).toBe(2_139.72); // 11% de R$ 1.621 × 12
    expect(p.irrf).toBe(0);
    expect(p.dividends).toBe(180_000 - 27_900 - 19_452 - 3_600);
    expect(p.net).toBe(146_360.28);
  });
  it("pró-labore de 28%: Anexo III, IRRF do pró-labore pela tabela (desconto simplificado)", () => {
    const p = pjYear({ ...base, proLabore: "fator-r" });
    expect(p.proLabore).toBe(4_200);
    expect(p.fatorR).toBeCloseTo(0.28, 10);
    expect(p.annex).toBe("III");
    expect(p.das).toBe(10_800); // 6%
    expect(p.inss).toBe(5_544); // 462 × 12
    // R$ 4.200 até R$ 5 mil: a redução da Lei 15.270/2025 zera o IRRF
    expect(p.irrf).toBe(0);
    expect(p.net).toBe(160_056);
  });
  it("Fator R de exatamente 28% fica no Anexo III, mesmo com erro de ponto flutuante", () => {
    const p = pjYear({ invoice: 64_305, regime: "simples", proLabore: "fator-r" });
    expect(p.proLabore).toBe(18_005.4);
    expect(p.annex).toBe("III");
  });
  it("\"o melhor\" fica com o que sobra mais", () => {
    expect(pjYear(base).net).toBe(160_056);
    expect(pjYear({ ...base, activity: "iii" }).annex).toBe("III"); // fora do Fator R: sempre III, pró-labore mínimo
    expect(pjYear({ ...base, activity: "iii" }).proLabore).toBe(1_621);
  });
  it("INSS do pró-labore limitado ao teto", () => {
    const p = pjYear({ invoice: 15_000, proLabore: { monthly: 20_000 }, regime: "simples" });
    expect(p.inss).toBe(Math.round(8_475.55 * 0.11 * 100) / 100 * 12);
  });
  it("lucros acima de R$ 50 mil por mês: retenção de 10% sobre o total, que volta se a renda do ano for até R$ 600 mil", () => {
    // R$ 70 mil por mês, 10 meses: lucro de ~R$ 55 mil por mês, renda do ano abaixo de R$ 600 mil
    const p = pjYear({ invoice: 70_000, months: 10, proLabore: "minimum", regime: "simples" });
    expect(p.dividends / 10).toBeGreaterThan(50_000);
    expect(p.withheld).toBe(Math.round(p.dividends * 0.1 * 100) / 100);
    expect(p.proLaboreYear + p.dividends).toBeLessThanOrEqual(600_000);
    expect(p.dividendTax).toBe(0);
  });
  it("renda acima de R$ 600 mil: IRPFM de (renda − 600 mil) ÷ 60 mil %, até 10%, menos o IR já pago", () => {
    const p = pjYear({ invoice: 150_000, proLabore: "minimum", regime: "simples" }); // 1,8 milhão de receita
    const income = p.proLaboreYear + p.dividends;
    expect(income).toBeGreaterThan(1_200_000);
    expect(p.dividendTax).toBeCloseTo(0.1 * income - p.irrf, 1);
    const q = pjYear({ invoice: 70_000, proLabore: "minimum", regime: "simples" }); // ~ R$ 700 mil de renda
    const inc = q.proLaboreYear + q.dividends;
    expect(q.dividendTax).toBeCloseTo((((inc - 600_000) / 60_000) / 100) * inc - q.irrf, 1);
  });
  it("acima de R$ 3,6 milhões (sublimite) o ISS sai do DAS e é pago à cidade", () => {
    const p = pjYear({ invoice: 350_000, regime: "simples", iss: 0.02 }); // 4,2 milhões, 6ª faixa
    expect(p.issOutside).toBe(84_000);
    expect(p.companyTax).toBeCloseTo(p.das + 84_000, 2);
    expect(pjYear({ invoice: 300_000, regime: "simples" }).issOutside).toBe(0); // 3,6 milhões: ainda no DAS
    expect(pjYear({ invoice: 350_000, regime: "simples", export: true }).issOutside).toBe(0);
  });
  it("receita que não cobre pró-labore e custos: o que falta sai do bolso, não vira lucro zero", () => {
    expect(pjYear({ invoice: 0 }).net).toBe(-2_139.72); // só o INSS do pró-labore pago com dinheiro próprio
    const p = pjYear({ invoice: 1_500, accountant: 300, regime: "simples" });
    expect(p.shortfall).toBe(6_132); // 18.000 − 1.080 de DAS − 19.452 − 3.600
    expect(p.dividends).toBe(0);
    expect(p.net).toBe(11_180.28); // 19.452 − 2.139,72 − 6.132
  });
  it("acima de R$ 4,8 milhões o Simples não vale", () => {
    expect(pjYear({ invoice: 500_000, regime: "simples" }).overLimit).toBe(true);
    expect(pjYear({ invoice: 500_000 }).regime).toBe("presumido"); // "auto" não escolhe o Simples acima do teto
  });
});

describe("Lucro Presumido (serviços)", () => {
  const base = { invoice: 15_000, accountant: 300, regime: "presumido" as const };
  it("IRPJ e CSLL sobre 32% da receita, PIS/COFINS e ISS sobre a receita, 20% sobre o pró-labore", () => {
    const p = pjYear({ ...base, iss: 0.02 });
    expect(p.proLabore).toBe(1_621); // "o melhor" no Presumido: o mínimo
    expect(p.presumido).toEqual({ irpj: 8_640, csll: 5_184, pis: 1_170, cofins: 5_400, iss: 3_600, cpp: 3_890.4 });
    expect(p.companyTax).toBe(27_884.4);
    expect(p.dividends).toBe(129_063.6);
    expect(p.net).toBe(146_375.88);
    // sem ISS e sem adicional: 4,8% + 2,88% + 0,65% + 3% = 11,33% da receita
    const q = pjYear({ ...base, iss: 0 });
    expect(q.companyTax - q.presumido!.cpp).toBeCloseTo(180_000 * 0.1133, 2);
    expect(pjYear(base).presumido!.iss).toBe(9_000); // padrão 5%
  });
  it("adicional de 10% do IRPJ sobre a base presumida acima de R$ 240 mil no ano", () => {
    const p = pjYear({ invoice: 100_000, regime: "presumido" }); // base 384 mil
    expect(p.presumido!.irpj).toBe(384_000 * 0.15 + 144_000 * 0.1);
  });
  it("serviços com receita anual até R$ 120 mil: IRPJ sobre 16% (Lei 9.250 art. 40), CSLL segue em 32%", () => {
    const p = pjYear({ invoice: 10_000, regime: "presumido" }); // 120 mil
    expect(p.presumido!.irpj).toBe(2_880);
    expect(p.presumido!.csll).toBe(3_456);
    expect(pjYear({ invoice: 10_001, regime: "presumido" }).presumido!.irpj).toBeCloseTo(120_012 * 0.32 * 0.15, 2);
  });
  it("adicional do IRPJ por trimestre: 11 meses deixam o último trimestre abaixo do limite", () => {
    // trimestres de 210, 210, 210 e 140 mil: bases de 67,2 mil (7,2 mil acima de 60 mil) e 44,8 mil
    const p = pjYear({ invoice: 70_000, months: 11, regime: "presumido" });
    expect(p.presumido!.irpj).toBe(770_000 * 0.32 * 0.15 + 3 * 7_200 * 0.1); // 39.120
  });
  it("LC 224/2025: presunção 10% maior só sobre a receita acima de R$ 5 milhões (CSLL: 75% do excesso em 2026)", () => {
    expect(pjYear({ invoice: 400_000, regime: "presumido" }).presumido!.csll).toBe(4_800_000 * 0.32 * 0.09);
    const p = pjYear({ invoice: 600_000, regime: "presumido" }); // 7,2 milhões
    const extra = 2_200_000 * 0.032;
    const irpjBase = 7_200_000 * 0.32 + extra;
    expect(p.presumido!.irpj).toBeCloseTo(irpjBase * 0.15 + (irpjBase - 240_000) * 0.1, 2);
    expect(p.presumido!.csll).toBeCloseTo((7_200_000 * 0.32 + 0.75 * extra) * 0.09, 2);
  });
  it("\"o melhor\" compara os dois regimes", () => {
    expect(pjYear({ invoice: 15_000, accountant: 300 }).regime).toBe("simples"); // Fator R no Anexo III ganha
    expect(pjYear({ invoice: 15_000, accountant: 300, activity: "iii", iss: 0.02 }).regime).toBe("simples");
    // R$ 30 mil por mês com ISS de 2%: o Presumido já deixa mais que o Anexo III com Fator R
    const b = pjBoth({ invoice: 30_000, iss: 0.02 });
    expect(b.presumido.net).toBeGreaterThan(b.simples.net);
    expect(pjYear({ invoice: 30_000, iss: 0.02 }).regime).toBe("presumido");
  });
});

describe("Exportação de serviço", () => {
  it("Simples: sai do DAS a parte de COFINS, PIS e ISS da repartição do anexo (art. 18 §14)", () => {
    expect(simplesExportRate(180_000, "III")).toBeCloseTo(0.06 * (1 - 0.1282 - 0.0278 - 0.335), 10); // 3,054%
    expect(simplesExportRate(180_000, "V")).toBeCloseTo(0.155 * (1 - 0.141 - 0.0305 - 0.14), 10); // 10,67%
    // 6ª faixa: ISS fora do DAS, sai só COFINS e PIS
    const r6 = simplesRate(4_000_000, "III");
    expect(simplesExportRate(4_000_000, "III")).toBeCloseTo(r6 * (1 - 0.1603 - 0.0347), 10);
  });
  it("Simples, Anexo III 5ª faixa acima de 14,92537%: ISS fixo em 5% e (efetiva − 5%) × (19,28% + 4,18%) de COFINS e PIS", () => {
    const r = simplesRate(3_600_000, "III");
    expect(r).toBeGreaterThan(0.1492537);
    expect(simplesExportRate(3_600_000, "III")).toBeCloseTo(r - 0.05 - (r - 0.05) * (0.1928 + 0.0418), 4);
  });
  it("Simples com Fator R a R$ 15 mil por mês: DAS de 3,054%", () => {
    const p = pjYear({ invoice: 15_000, accountant: 300, regime: "simples", proLabore: "fator-r", export: true });
    expect(p.das).toBe(5_497.2);
    expect(p.net).toBe(160_056 + 10_800 - 5_497.2);
  });
  it("Presumido: sem PIS, COFINS e ISS; IRPJ, CSLL e INSS patronal seguem", () => {
    const p = pjYear({ invoice: 15_000, accountant: 300, regime: "presumido", iss: 0.02, export: true });
    expect(p.presumido).toEqual({ irpj: 8_640, csll: 5_184, pis: 0, cofins: 0, iss: 0, cpp: 3_890.4 });
    expect(p.net).toBe(146_375.88 + 1_170 + 5_400 + 3_600);
  });
});

describe("CLT no ano e empate", () => {
  it("total = líquido + benefícios + FGTS (se contado)", () => {
    const c = cltYear({ gross: 10_000, benefits: 1_000 });
    expect(c.fgts).toBeCloseTo(0.08 * 10_000 * (12 + 1 + 1 / 3), 1);
    expect(c.total).toBeCloseTo(c.net + 12_000 + c.fgts, 2);
    expect(cltYear({ gross: 10_000, countFgts: false }).total).toBe(cltYear({ gross: 10_000 }).net);
    expect(c.gross - c.inss - c.irrf - c.deductions).toBeCloseTo(c.net, 2);
  });
  it("faturamento que empata e salário que empata são inversos", () => {
    const c = cltYear({ gross: 10_000 });
    const invoice = pjInvoiceFor(c, { accountant: 300 });
    expect(pjYear({ invoice, accountant: 300 }).net).toBeCloseTo(c.total, 0);
    const p = pjYear({ invoice: 15_000, accountant: 300 });
    const gross = cltGrossFor(p, {});
    expect(cltYear({ gross }).total).toBeCloseTo(p.net, 0);
  });
});
