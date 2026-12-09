import { describe, expect, it } from "vitest";
import { inss, monthly } from "../payroll";
import { addDays, fullYears, iso, parseIso, serviceMonths, thirteenthMonths, vacationMonths, type Ymd } from "./dates";
import { noticeDays, termination } from "./termination";
import { unemploymentInstallments, unemploymentValue } from "./unemployment";
import { entitledDays, vacation } from "./vacation";
import { thirteenth } from "./thirteenth";

const d = (s: string) => parseIso(s) as Ymd;

describe("datas", () => {
  it("anos completos: o aniversário conta no próprio dia", () => {
    expect(fullYears(d("2023-03-10"), d("2026-03-09"))).toBe(2);
    expect(fullYears(d("2023-03-10"), d("2026-03-10"))).toBe(3);
  });
  it("13º: um avo por mês com 15 dias ou mais, da admissão ao fim", () => {
    expect(thirteenthMonths(d("2026-01-16"), d("2026-06-14"))).toBe(5); // jan com 16 dias, jun com 14: fev–mai + jan
    expect(thirteenthMonths(d("2026-01-17"), d("2026-06-15"))).toBe(6); // 17 a 31/01 e 1º a 15/06 têm 15 dias: contam
    expect(thirteenthMonths(d("2020-05-01"), d("2026-12-05"), d("2027-01-13"))).toBe(12); // projeção em jan/27 com 13 dias não conta
    expect(thirteenthMonths(d("2020-05-01"), d("2026-12-05"), d("2027-01-20"))).toBe(13);
  });
  it("férias proporcionais: meses do período aquisitivo e fração de 15 dias", () => {
    expect(vacationMonths(d("2023-03-10"), d("2026-12-05"))).toBe(9); // 10/03 a 09/12 = 9 meses; 10/12 em diante não chegou
    expect(vacationMonths(d("2023-03-10"), d("2026-12-24"))).toBe(10); // 10 a 24/12 = 15 dias
    expect(vacationMonths(d("2026-01-01"), d("2026-01-14"))).toBe(0);
    // a projeção do aviso completa o período: 12 avos + o começo do seguinte
    expect(vacationMonths(d("2023-03-10"), d("2026-02-20"), d("2026-03-31"))).toBe(13);
  });
  it("datas inválidas", () => {
    expect(parseIso("2026-02-30")).toBeNull();
    expect(iso(addDays(d("2026-12-05"), 39))).toBe("2027-01-13");
  });
});

describe("rescisão", () => {
  it("aviso prévio: 30 dias + 3 por ano completo, até 90", () => {
    expect(noticeDays(0)).toBe(30);
    expect(noticeDays(1)).toBe(33);
    expect(noticeDays(20)).toBe(90);
    expect(noticeDays(30)).toBe(90);
  });

  // R$ 3.000, admissão 10/03/2023, último dia 05/12/2026: 3 anos completos, aviso de 39 dias
  const base = { salary: 3_000, admission: d("2023-03-10"), end: d("2026-12-05") };

  it("sem justa causa, aviso indenizado: saldo, aviso, 13º e férias com a projeção, FGTS com multa", () => {
    const r = termination({ ...base, type: "dismissal", notice: "indemnified" });
    expect(r.noticeDays).toBe(39);
    expect(iso(r.projectedEnd)).toBe("2027-01-13");
    const v = Object.fromEntries(r.items.map((x) => [x.code, x]));
    expect(v.balance.value).toBe(500); // 5 dias
    expect(v.notice.value).toBe(3_900);
    expect(v.thirteenth).toMatchObject({ value: 3_000, qty: 12 }); // dezembro inteiro pela projeção
    expect(v.vacationProp).toMatchObject({ value: 2_500, qty: 10 }); // 10/03/26 a 09/01/27
    expect(v.vacationThird.value).toBe(833.33);
    expect(r.gross).toBe(10_733.33);
    // impostos só no saldo e no 13º
    const th = monthly(3_000, { thirteenth: true });
    expect(r.deductions).toEqual([
      { code: "inssBalance", value: inss(500) },
      { code: "inss13", value: th.inss },
      ...(th.irrf ? [{ code: "irrf13", value: th.irrf }] : []),
    ]);
    // FGTS: 8% de saldo + aviso + 13º; multa de 40% sobre conta + depósitos; saque de tudo
    expect(r.fgts.deposits).toBe(Math.round(0.08 * (500 + 3_900 + 3_000) * 100) / 100);
    expect(r.fgts.fineRate).toBe(0.4);
    expect(r.fgts.fine).toBeCloseTo((r.fgts.balance + r.fgts.deposits) * 0.4, 2);
    expect(r.fgts.withdraw).toBeCloseTo(r.fgts.balance + r.fgts.deposits + r.fgts.fine, 2);
    expect(r.unemployment).toBe(true);
  });
  it("saldo informado do FGTS substitui a estimativa", () => {
    const r = termination({ ...base, type: "dismissal", notice: "indemnified", fgtsBalance: 10_000 });
    expect(r.fgts.estimated).toBe(false);
    expect(r.fgts.fine).toBe(Math.round((10_000 + r.fgts.deposits) * 0.4 * 100) / 100);
  });
  it("acordo: metade do aviso, multa de 20%, saque de 80%, sem seguro-desemprego", () => {
    const r = termination({ ...base, type: "agreement", notice: "indemnified", fgtsBalance: 10_000 });
    expect(r.items.find((x) => x.code === "notice")!.value).toBe(1_950);
    expect(r.fgts.fineRate).toBe(0.2);
    expect(r.fgts.withdraw).toBeCloseTo((10_000 + r.fgts.deposits + r.fgts.fine) * 0.8, 2); // 80% da conta, multa incluída
    expect(r.unemployment).toBe(false);
  });
  it("pedido de demissão: sem aviso indenizado, sem multa nem saque; aviso não cumprido é descontado", () => {
    const r = termination({ ...base, type: "resignation", notice: "unfulfilled" });
    expect(r.items.find((x) => x.code === "notice")).toBeUndefined();
    expect(r.items.find((x) => x.code === "thirteenth")!.qty).toBe(11); // dezembro com 5 dias não conta
    expect(r.items.find((x) => x.code === "vacationProp")!.qty).toBe(9);
    expect(r.deductions.find((x) => x.code === "noticeDeduction")!.value).toBe(3_000);
    expect(r.fgts.fine).toBe(0);
    expect(r.fgts.withdraw).toBe(0);
  });
  it("justa causa: só saldo e férias vencidas", () => {
    const r = termination({ ...base, type: "cause", notice: "worked", vacationDue: 1 });
    expect(r.items.map((x) => x.code)).toEqual(["balance", "vacationDue", "vacationThird"]);
    expect(r.items.find((x) => x.code === "vacationThird")!.value).toBe(1_000);
  });
  it("dois períodos vencidos: o mais antigo em dobro", () => {
    const r = termination({ ...base, type: "dismissal", notice: "worked", vacationDue: 2 });
    expect(r.items.find((x) => x.code === "vacationDouble")!.value).toBe(6_000);
  });
  it("mês inteiro trabalhado: o saldo é um salário", () => {
    expect(termination({ ...base, end: d("2026-11-30"), type: "dismissal", notice: "worked" }).items[0]).toMatchObject({ value: 3_000, qty: 30 });
    expect(termination({ ...base, end: d("2026-02-28"), type: "dismissal", notice: "worked" }).items[0]).toMatchObject({ value: 3_000, qty: 30 });
  });
  it("admissão no mesmo mês: o saldo conta da admissão", () => {
    expect(termination({ salary: 3_000, admission: d("2026-11-20"), end: d("2026-11-25"), type: "dismissal", notice: "worked" }).items[0]).toMatchObject({ value: 600, qty: 6 });
    expect(termination({ salary: 3_000, admission: d("2026-11-03"), end: d("2026-11-30"), type: "dismissal", notice: "worked" }).items[0]).toMatchObject({ value: 2_800, qty: 28 });
  });
  it("saída depois de 20/12: o 13º do ano já foi pago; só os avos do ano seguinte pelo aviso", () => {
    const r = termination({ ...base, end: d("2026-12-28"), type: "dismissal", notice: "indemnified", thirteenthAdvance: true });
    expect(r.thirteenthPaidThisYear).toBe(true);
    expect(iso(r.projectedEnd)).toBe("2027-02-05"); // 39 dias
    expect(r.items.find((x) => x.code === "thirteenth")).toMatchObject({ qty: 1, value: 250 }); // jan/27
    expect(r.deductions.find((x) => x.code === "advance13")).toBeUndefined(); // a 1ª parcela era do 13º de 2026, já quitado
    expect(termination({ ...base, end: d("2026-12-20"), type: "dismissal", notice: "worked" }).items.find((x) => x.code === "thirteenth")!.qty).toBe(12);
  });
  it("férias vencidas limitadas pelos anos completos de serviço", () => {
    const r = termination({ salary: 3_000, admission: d("2026-06-01"), end: d("2026-12-05"), type: "cause", notice: "worked", vacationDue: 2 });
    expect(r.items.map((x) => x.code)).toEqual(["balance"]);
    const one = termination({ salary: 3_000, admission: d("2025-06-01"), end: d("2026-12-05"), type: "dismissal", notice: "worked", vacationDue: 2 });
    expect(one.items.find((x) => x.code === "vacationDouble")).toBeUndefined(); // 1 ano: no máximo um período
  });
  it("o ano de serviço se completa na véspera do aniversário", () => {
    expect(termination({ ...base, end: d("2026-03-09"), type: "dismissal", notice: "indemnified" }).noticeDays).toBe(39);
    expect(termination({ ...base, end: d("2026-03-08"), type: "dismissal", notice: "indemnified" }).noticeDays).toBe(36);
  });
  it("1ª parcela do 13º já paga: não entra de novo nos depósitos do FGTS", () => {
    const a = termination({ ...base, type: "dismissal", notice: "indemnified", fgtsBalance: 0 });
    const b = termination({ ...base, type: "dismissal", notice: "indemnified", fgtsBalance: 0, thirteenthAdvance: true });
    expect(a.fgts.deposits - b.fgts.deposits).toBeCloseTo(0.08 * 1_500, 2);
  });
  it("1ª parcela do 13º já paga sai do total", () => {
    const r = termination({ ...base, type: "dismissal", notice: "indemnified", thirteenthAdvance: true });
    expect(r.deductions.find((x) => x.code === "advance13")!.value).toBe(1_500);
  });
});

describe("seguro-desemprego (tabela 2026)", () => {
  it("valor: 80% até R$ 2.222,17, depois 50% do que passa + R$ 1.777,74, teto de R$ 2.518,65, piso do mínimo", () => {
    expect(unemploymentValue(2_000)).toBe(1_621); // 1.600 fica abaixo do salário mínimo
    expect(unemploymentValue(2_222.17)).toBe(1_777.74);
    expect(unemploymentValue(3_000)).toBe(2_166.66); // (3.000 − 2.222,17) × 0,5 + 1.777,74 = 2.166,655
    expect(unemploymentValue(10_000)).toBe(2_518.65);
  });
  it("parcelas pelo pedido e pelos meses", () => {
    expect(unemploymentInstallments(11, 1)).toBe(0);
    expect(unemploymentInstallments(12, 1)).toBe(4);
    expect(unemploymentInstallments(24, 1)).toBe(5);
    expect(unemploymentInstallments(9, 2)).toBe(3);
    expect(unemploymentInstallments(6, 3)).toBe(3);
    expect(unemploymentInstallments(5, 3)).toBe(0);
  });
  it("na rescisão: só sem justa causa e indireta, contando os meses deste emprego", () => {
    expect(serviceMonths(d("2023-03-10"), d("2026-12-05"))).toBe(45); // 44 completos + 26 dias
    // o aviso indenizado conta: 10/01 a 05/12 + 30 dias = 04/01/2027, 12 meses
    const r = termination({ salary: 3_000, admission: d("2026-01-10"), end: d("2026-12-05"), type: "dismissal", notice: "indemnified" });
    expect(r.monthsWorked).toBe(12);
    expect(r.unemploymentInstallments).toBe(4);
    const w = termination({ salary: 3_000, admission: d("2026-01-10"), end: d("2026-12-05"), type: "dismissal", notice: "worked" });
    expect(w.unemploymentInstallments).toBe(0); // 11 meses: o 1º pedido pede 12
    expect(termination({ salary: 3_000, admission: d("2026-01-10"), end: d("2026-12-05"), type: "dismissal", notice: "worked", unemploymentRequest: 2 }).unemploymentInstallments).toBe(3);
    expect(termination({ salary: 3_000, admission: d("2023-03-10"), end: d("2026-12-05"), type: "resignation", notice: "worked" }).unemploymentInstallments).toBe(0);
  });
  it("aviso não cumprido não desconta mais do que há a receber", () => {
    const r = termination({ salary: 3_000, admission: d("2026-11-03"), end: d("2026-11-05"), type: "resignation", notice: "unfulfilled" });
    expect(r.net).toBe(0);
  });
});

describe("férias", () => {
  it("dias pelo número de faltas (art. 130)", () => {
    expect([0, 5, 6, 14, 15, 23, 24, 32, 33].map(entitledDays)).toEqual([30, 30, 24, 24, 18, 18, 12, 12, 0]);
  });
  it("30 dias: férias + 1/3, com INSS e IRRF à parte", () => {
    const v = vacation({ salary: 6_000 });
    expect(v.pay).toBe(6_000);
    expect(v.third).toBe(2_000);
    const m = monthly(8_000);
    expect(v.inss).toBe(m.inss);
    expect(v.irrf).toBe(m.irrf);
    expect(v.net).toBe(Math.round((8_000 - m.inss - m.irrf) * 100) / 100);
  });
  it("vendendo 10 dias: o abono é isento; o seu 1/3 só entra no IRRF (COSIT 209/2021)", () => {
    const v = vacation({ salary: 6_000, sold: 10 });
    expect(v.days).toBe(20);
    expect(v.soldPay).toBe(2_000);
    expect(v.soldThird).toBe(666.67);
    expect(v.inss).toBe(monthly(5_333.33).inss); // só sobre 20 dias + 1/3
    // IRRF: base = 20 dias + 1/3 + o 1/3 do abono (5.333,33 + 666,67 = 6.000), com o INSS de 5.333,33
    const withThird = monthly(5_333.33, { irrfOnly: 666.67 });
    expect(withThird.inss).toBe(monthly(5_333.33).inss);
    expect(withThird.irrfBase).toBe(Math.round((6_000 - Math.max(withThird.inss, 607.2)) * 100) / 100);
    expect(v.irrf).toBe(withThird.irrf);
    expect(v.irrf).toBeGreaterThan(monthly(5_333.33).irrf);
    expect(v.gross).toBe(8_000);
    expect(v.net).toBe(Math.round((8_000 - v.inss - v.irrf) * 100) / 100);
    // base ainda na faixa sem imposto: vender dias não cria IRRF
    expect(vacation({ salary: 3_000, sold: 10 }).irrf).toBe(0);
    expect(vacation({ salary: 6_000, sold: 15 }).sold).toBe(10); // no máximo 1/3
    expect(vacation({ salary: 6_000, absences: 10, sold: 10 }).sold).toBe(8); // 24 dias de direito
  });
  it("um período de férias tem pelo menos 5 dias", () => {
    expect(vacation({ salary: 6_000, days: 3 }).days).toBe(5);
    expect(vacation({ salary: 6_000, days: 14 }).days).toBe(14);
  });
  it("adiantamento do 13º: metade do salário, sem desconto", () => {
    const v = vacation({ salary: 6_000, advance13: true });
    expect(v.advance13).toBe(3_000);
    expect(v.gross).toBe(11_000);
  });
});

describe("13º", () => {
  it("ano inteiro: 1ª parcela sem descontos, 2ª com INSS e IRRF do 13º inteiro", () => {
    const r = thirteenth({ salary: 6_000 });
    const m = monthly(6_000, { thirteenth: true });
    expect(r.first).toBe(3_000);
    expect(r.inss).toBe(m.inss);
    expect(r.irrf).toBe(m.irrf);
    expect(r.second).toBe(Math.round((3_000 - m.inss - m.irrf) * 100) / 100);
  });
  it("proporcional aos meses", () => {
    expect(thirteenth({ salary: 6_000, months: 5 }).gross).toBe(2_500);
  });
});
