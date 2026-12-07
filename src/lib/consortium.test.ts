import { describe, expect, it } from "vitest";
import { addMonths, budgetLoanPayments, creditAt, waitingRows, costBeyondAsset, financingFlows, saveFinanceFlows, cancelNowValue, installmentsBy, monthOf, annualFromMonthly, average10, cancel, gainRanges, marketPaths, monthsBetween, ownBidNeeded, monthlyFromAnnual, monthlyIrr, monthsBySaving, npv, pricePayment, sacPayments, savingPlan, entryThenFinance, saveUntilThenFinance, compareSaveFinance, simulate, valueVsInvesting, type ConsortiumInput, type ConsortiumResult } from "./consortium";

const base: ConsortiumInput = { credit: 100_000, months: 100, admin: 0.15, reserve: 0.02, index: 0, contemplation: 50 };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("simulate", () => {
  it("installment = credit × (1 + admin + reserve) ÷ term; without correction the total is fixed", () => {
    const r = simulate(base);
    expect(r.firstPayment).toBeCloseTo(1170, 8);
    expect(r.paidMonths).toBe(100);
    expect(r.totalPaid).toBeCloseTo(117_000, 6);
    expect(r.received).toBe(100_000);
    expect(r.cost).toBeCloseTo(17_000, 6);
    expect(r.adminPaid).toBeCloseTo(15_000, 6);
    expect(r.feesReal).toBeCloseTo(17_000, 6); // sem correção, hoje = nominal
    expect(r.reservePaid).toBeCloseTo(2_000, 6);
    expect(r.rows.at(-1)!.balance).toBeCloseTo(0, 6);
  });
  it("the yearly correction raises the credit and the installment together", () => {
    const r = simulate({ ...base, index: 0.05, contemplation: 30 });
    expect(r.rows[11].payment).toBeCloseTo(1170, 8);
    expect(r.rows[12].payment).toBeCloseTo(1170 * 1.05, 8); // parcela 13 = mês 12
    expect(r.creditAtContemplation).toBeCloseTo(100_000 * 1.05 ** 2, 6); // mês 30
    // em dinheiro de hoje o total pago continua 117% do crédito
    expect(r.totalPaidReal).toBeLessThan(117_000);
  });
  it("cash flows: 1st installment at sign-up, the n-th in month n, credit at assembly k (month k)", () => {
    const r = simulate({ ...base, contemplation: 10 });
    expect(r.flows[0]).toBeCloseTo(-1170, 8);
    // a 1ª assembleia é no mês seguinte à adesão e a parcela 2 vence no mês 2: o mês 1 fica vazio
    expect(r.flows[1]).toBe(0);
    expect(r.rows[1].month).toBe(2);
    // assembleia 10 = mês 10, depois da parcela 10
    expect(r.flows[10]).toBeCloseTo(100_000 - 1170, 6);
    expect(r.flows[11]).toBeCloseTo(-1170, 6);
    expect(sum(r.flows)).toBeCloseTo(-17_000, 6);
  });
  it("embedded bid (a % of the whole plan) comes out of the credit and shortens the term", () => {
    // 25% de 117 mil = 29.250 abatem 25 parcelas de 1.170 do fim
    const r = simulate({ ...base, contemplation: 10, bidEmbedded: 0.25 });
    expect(r.received).toBeCloseTo(100_000 - 29_250, 6);
    expect(r.bidEmbedded).toBeCloseTo(29_250, 6);
    expect(r.paidMonths).toBe(75);
    expect(simulate({ ...base, contemplation: 10, bidEmbedded: 0.2 }).rows.at(-1)!.payment).toBeLessThan(1170);
    // pago em dinheiro + lance embutido = 117% do crédito
    expect(r.totalPaid + r.bidEmbedded).toBeCloseTo(117_000, 6);
  });
  it("own bid, lowering the installment instead", () => {
    const r = simulate({ ...base, contemplation: 10, bidOwn: 0.2, bidMode: "payment" });
    expect(r.bidOwn).toBeCloseTo(23_400, 6);
    expect(r.paidMonths).toBe(100);
    // saldo de 117% − 10 × 1,17% − 23,4% = 81,9% em 90 parcelas
    expect(r.paymentAfter).toBeCloseTo((100_000 * (1.17 - 0.117 - 0.234)) / 90, 6);
    expect(r.totalPaid).toBeCloseTo(117_000, 6);
  });
  it("a minimum installment: what the bid would cut below it shortens the term instead", () => {
    // lance de 70% do plano: sobram 23,4% em 90 parcelas = 0,26% ao mês, abaixo do piso de 0,50%
    // de fundo comum por mês (0,585% da parcela inteira, com taxa e reserva na mesma proporção)
    const free = simulate({ ...base, contemplation: 10, bidOwn: 0.7, bidMode: "payment" });
    expect(free.paidMonths).toBe(100);
    expect(free.paymentAfter).toBeCloseTo((100_000 * 0.234) / 90, 6);
    const floored = simulate({ ...base, contemplation: 10, bidOwn: 0.7, bidMode: "payment", minFund: 0.005 });
    expect(floored.paymentAfter).toBeCloseTo(100_000 * 0.005 * 1.17, 6);
    expect(floored.paidMonths).toBe(50); // 23,4% ÷ 0,585% = 40 parcelas depois da 10ª
    expect(floored.totalPaid).toBeCloseTo(free.totalPaid, 6);
    // acima do piso, nada muda
    const small = simulate({ ...base, contemplation: 10, bidOwn: 0.2, bidMode: "payment", minFund: 0.005 });
    expect(small.paymentAfter).toBeCloseTo((100_000 * (1.17 - 0.117 - 0.234)) / 90, 6);
  });
  it("the floor only limits a bid's reduction: no bid, no change; never above the installment before the bid", () => {
    // 216 meses: a parte do fundo comum já é 0,463% ao mês, abaixo do piso de 0,50%
    const long: ConsortiumInput = { credit: 300_000, months: 216, admin: 0.21, reserve: 0.02, index: 0.06, contemplation: 108, bidMode: "payment" };
    const plain = simulate(long);
    const noBid = simulate({ ...long, minFund: 0.005 });
    expect(noBid.paymentAfter).toBeCloseTo(plain.paymentAfter, 6);
    expect(noBid.paidMonths).toBe(plain.paidMonths);
    const small = simulate({ ...long, bidOwn: 0.05, minFund: 0.005 });
    expect(small.paymentAfter).toBeLessThanOrEqual(plain.paymentAfter + 1e-6);
    expect(small.paymentAfter).toBeCloseTo(plain.paymentAfter, 6); // o piso fica acima: a parcela fica a de antes, o prazo encurta
    expect(small.paidMonths).toBeLessThan(216);
  });
  it("a bid can be measured on the credit alone (25% of 1 million = 250 thousand)", () => {
    const r = simulate({ ...base, credit: 1_000_000, contemplation: 10, bidEmbedded: 0.25, bidBase: "credit" });
    expect(r.bidEmbedded).toBeCloseTo(250_000, 6);
    expect(r.received).toBeCloseTo(750_000, 6);
    const own = simulate({ ...base, contemplation: 10, bidOwn: 0.1, bidBase: "credit" });
    expect(own.bidOwn).toBeCloseTo(10_000, 6);
  });
  it("own money needed to match the group's winning free bid", () => {
    // grupo com lances vencendo a 80% da carta, 25% embutido: faltam 55% (220 mil de 400 mil)
    const p = { ...base, credit: 400_000, contemplation: 10, bidEmbedded: 0.25, bidBase: "credit" as const };
    expect(ownBidNeeded(p, 0.8).share).toBeCloseTo(0.55, 12);
    expect(ownBidNeeded(p, 0.8).money).toBeCloseTo(220_000, 6);
    expect(ownBidNeeded({ ...base, contemplation: 10 }, 0.5).money).toBeCloseTo(0.5 * 117_000, 6);
    expect(ownBidNeeded(p, 0.2).share).toBe(0);
  });
  it("a bid never goes past the balance", () => {
    const r = simulate({ ...base, contemplation: 99, bidOwn: 0.5 });
    expect(r.bidOwn).toBeCloseTo(1170, 6);
    expect(r.paidMonths).toBe(99);
  });
  it("insurance is a monthly rate on the balance before each installment", () => {
    const r = simulate({ ...base, insurance: 0.0005 });
    expect(r.rows[0].insurance).toBeCloseTo(117_000 * 0.0005, 8);
    expect(r.rows[1].insurance).toBeCloseTo((117_000 - 1170) * 0.0005, 8);
    expect(r.insurancePaid).toBeCloseTo(sum(r.rows.map((x) => x.insurance)), 8);
    expect(r.totalPaid).toBeCloseTo(117_000 + r.insurancePaid, 6);
  });
});

describe("rates", () => {
  it("irr of a plain loan matches its rate", () => {
    const i = 0.01;
    const pmt = pricePayment(10_000, i, 24);
    expect(pmt).toBeCloseTo(470.73, 2); // Excel PMT(1%, 24, -10000)
    const flows = [10_000, ...Array(24).fill(-pmt)];
    expect(monthlyIrr(flows)).toBeCloseTo(i, 9);
    expect(npv(flows, i)).toBeCloseTo(0, 6);
  });
  it("SAC: constant amortization, interest on the balance; same rate as Price, less interest", () => {
    const i = 0.01;
    const p = sacPayments(12_000, i, 12);
    expect(p[0]).toBeCloseTo(1_000 + 120, 9);
    expect(p[11]).toBeCloseTo(1_000 + 10, 9);
    // juros totais = i × crédito × (n + 1) / 2
    expect(sum(p) - 12_000).toBeCloseTo(0.01 * 12_000 * 6.5, 9);
    expect(monthlyIrr([12_000, ...p.map((x) => -x)])).toBeCloseTo(i, 9);
    expect(sum(p)).toBeLessThan(pricePayment(12_000, i, 12) * 12);
  });
  it("contemplated in the first assembly, it works like a cheap loan", () => {
    const r = simulate({ ...base, contemplation: 1 });
    // sem correção: recebe 100 mil e paga 117 mil em 100 meses → ~0,32% ao mês
    expect(r.rate).toBeGreaterThan(0.03);
    expect(r.rate).toBeLessThan(0.05);
    expect(npv(r.flows, monthlyFromAnnual(r.rate))).toBeCloseTo(0, 4);
    expect(r.rateKind).toBe("loan");
  });
  it("contemplated last, it is savings that lose the fees", () => {
    const r = simulate({ ...base, contemplation: 100 });
    expect(r.rate).toBeLessThan(0);
    expect(r.rateKind).toBe("savings");
  });
  it("with correction, the rate includes the index", () => {
    const a = simulate({ ...base, contemplation: 1 }).rate;
    const b = simulate({ ...base, contemplation: 1, index: 0.06 }).rate;
    // a correção é anual, em degraus: o custo real fica perto do sem correção, não igual
    expect(b).toBeGreaterThan(a + 0.05);
    expect(Math.abs((1 + b) / 1.06 - 1 - a)).toBeLessThan(0.01);
  });
  it("in the middle of a long term there is often no rate at all", () => {
    const p = { credit: 300_000, months: 216, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 108 };
    const r = simulate(p);
    expect(r.rate).toBeNaN();
    expect(r.rateKind).toBeNull();
  });
  it("annual ↔ monthly", () => {
    expect(annualFromMonthly(monthlyFromAnnual(0.1234))).toBeCloseTo(0.1234, 12);
  });
});

describe("against investing", () => {
  const p: ConsortiumInput = { ...base, index: 0.05 };
  const invest = 1.05 * 1.04 - 1;
  it("value falls with the contemplation month within each year, and is rounded to the cent", () => {
    const v = valueVsInvesting(p, invest);
    expect(v).toHaveLength(100);
    // v[i] = assembleia i + 1, crédito do mês i. Dentro do ano cai mês a mês; no aniversário o
    // crédito reajustado dá um degrau para cima (receber o crédito recém-reajustado vale mais)
    for (let i = 1; i < v.length; i++) if (i % 12 !== 0) expect(v[i]).toBeLessThan(v[i - 1]);
    expect(v[0]).toBeGreaterThan(0);
    expect(v.at(-1)!).toBeLessThan(0);
    for (const x of v) expect(Math.round(x * 100) / 100).toBe(x);
    const ranges = gainRanges(v);
    expect(ranges).toHaveLength(1);
    expect(ranges[0][0]).toBe(1);
    expect(v[ranges[0][1] - 1]).toBeGreaterThanOrEqual(0);
    expect(v[ranges[0][1]]).toBeLessThan(0);
  });
  it("with an index above the investment return, late months win: ranges, not \"up to month X\"", () => {
    const v = valueVsInvesting({ ...base, months: 216, admin: 0.21, index: 0.1 }, 0.06);
    const ranges = gainRanges(v);
    expect(ranges.length).toBeGreaterThan(0);
    expect(ranges[0][0]).toBeGreaterThan(1);
    expect(gainRanges([-1, 0, 2, -3, 4, 5])).toEqual([[2, 3], [5, 6]]);
    expect(gainRanges([-1, -2])).toEqual([]);
  });
  it("all rates at zero: exactly zero, not float noise", () => {
    const v = valueVsInvesting({ ...base, admin: 0, reserve: 0 }, 0);
    for (const x of v) expect(Math.abs(x)).toBe(0);
  });
  it("saving the same installment reaches the credit before the end of the term", () => {
    const m = monthsBySaving(p, invest)!;
    expect(m).toBeGreaterThan(50);
    expect(m).toBeLessThan(100);
    expect(monthsBySaving(p, invest)).toBeGreaterThan(gainRanges(valueVsInvesting(p, invest))[0][1]);
    // investindo a zero, as parcelas (117% do crédito em 100 meses) chegam ao crédito na parcela 86
    // (paga no mês 86): a carta seria comprada no mês seguinte
    expect(monthsBySaving({ ...base }, 0)).toBe(87);
  });
});

describe("reduced installment and fee advance (a 'reduced 50%' property plan template, 2025 terms)", () => {
  // o modelo de plano: 240 meses, taxa 21%, fundo de reserva 2%, 50% do fundo comum até a
  // contemplação, 4,2 pontos da taxa antecipados nas parcelas 1 a 25; reajuste de 5,83% no 1º
  // aniversário (escalado para uma carta de 100 mil: 105.830 depois)
  const plan: ConsortiumInput = { credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0583, contemplation: 240, reduced: 0.5, advance: 0.042, advanceMonths: 25 };
  const pct = (r: ConsortiumResult, from: number, to: number) => r.rows.slice(from - 1, to).reduce((a, x) => a + x.payment / x.credit, 0);
  it("before contemplation it collects 50% of the fund, half the reserve and the whole fee", () => {
    const r = simulate(plan);
    // como na tabela "decomposição dos pagamentos": 50% + 1% + 21% em 240 parcelas
    expect(pct(r, 1, 240)).toBeCloseTo(0.72, 10);
    // regular depois da antecipação: 0,07% de taxa por parcela, como no contrato
    expect(r.rows[30].payment / r.rows[30].credit).toBeCloseTo(0.5 / 240 + 0.01 / 240 + 0.0007, 12);
    expect(r.rows[12].credit).toBeCloseTo(105_830, 6);
    expect(r.rows[11].credit).toBe(100_000);
  });
  it("contemplated, the rest is spread over the installments left", () => {
    const r = simulate({ ...plan, contemplation: 22 });
    const before = pct(r, 1, 22);
    expect(r.paymentAfter / r.rows[22].credit).toBeCloseTo((1.23 - before) / 218, 12);
    expect(r.paidMonths).toBe(240);
    expect(r.fundPaid / 105_830).toBeGreaterThan(0.99); // (o fundo pago segue o crédito reajustado)
    expect(pct(r, 1, 240)).toBeCloseTo(1.23, 10);
    // o fundo, a taxa e a reserva pagos fecham com o total
    expect(r.fundPaid + r.adminPaid + r.reservePaid).toBeCloseTo(r.totalPaid, 6);
  });
  it("the difference can be paid at once or deducted from the credit instead (the member chooses)", () => {
    const k = 22;
    const spread = simulate({ ...plan, contemplation: k });
    const pay = simulate({ ...plan, contemplation: k, settle: "pay" });
    const deduct = simulate({ ...plan, contemplation: k, settle: "deduct" });
    const credK = 100_000 * 1.0583;
    // diferença = 50% do crédito vigente
    expect(pay.settlePaid).toBeCloseTo(credK * 0.5, 4);
    expect(pay.received).toBeCloseTo(credK, 4);
    expect(deduct.settleDeducted).toBeCloseTo(credK * 0.5, 4);
    expect(deduct.received).toBeCloseTo(credK * 0.5, 4);
    // nos dois casos, a parcela depois da contemplação é menor que diluindo a diferença
    expect(pay.paymentAfter).toBeLessThan(spread.paymentAfter);
    expect(deduct.paymentAfter).toBeCloseTo(pay.paymentAfter, 6);
    // pagar à vista entra no total pago e no fluxo do mês da contemplação
    expect(pay.totalPaid - pay.settlePaid).toBeCloseTo(deduct.totalPaid, 4);
    expect(pay.flows[k]).toBeCloseTo(credK - credK * 0.5 - pay.rows[k - 1].payment, 4);
    // tudo o que entra no plano fecha em 123% em percentual
    expect(pct(deduct, 1, 240) + 0.5 * credK / credK).toBeCloseTo(1.23, 10);
    // embutido não passa do que sobra da carta
    expect(simulate({ ...plan, contemplation: k, settle: "deduct", bidEmbedded: 0.5 }).received).toBeGreaterThanOrEqual(-1e-6);
  });
  it("without a reduced plan the choice changes nothing", () => {
    const a = simulate({ ...base, contemplation: 10 });
    const b = simulate({ ...base, contemplation: 10, settle: "deduct" });
    expect(b.received).toBe(a.received);
    expect(b.totalPaid).toBeCloseTo(a.totalPaid, 8);
  });
  it("the reduced plan makes saving the same installment take longer", () => {
    const full = monthsBySaving({ ...plan, reduced: 1, advance: 0 }, 0.09);
    const reduced = monthsBySaving(plan, 0.09);
    expect(reduced === null || (full !== null && reduced > full)).toBe(true);
  });
});

describe("fund during the advance and cancellation (the same plan template)", () => {
  // como na tabela do contrato: fundo comum 0,1008% nas 25 parcelas da antecipação, 0,2208% depois
  const plan: ConsortiumInput = { credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0583, contemplation: 240, reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008 };
  it("matches the contract's fund shares", () => {
    const r = simulate(plan);
    expect(r.rows[0].fund / r.rows[0].credit).toBeCloseTo(0.001008, 12);
    expect(r.rows[24].fund / r.rows[24].credit).toBeCloseTo(0.001008, 12);
    expect(r.rows[25].fund / r.rows[25].credit).toBeCloseTo(0.0022084, 7);
    // antes da contemplação, 50% do fundo (a parcela 241 é a diferença, cobrada depois)
    expect(r.rows.slice(0, 240).reduce((a, x) => a + x.fund / x.credit, 0)).toBeCloseTo(0.5, 10);
    // as partes de cada parcela somam a parcela
    for (const x of r.rows.slice(0, 30)) expect(x.fund + x.reserve + x.admin).toBeCloseTo(x.payment, 8);
  });
  it("cancelling after 11 installments returns only the fund, minus the penalty", () => {
    const c = cancel(plan, { paid: 11, penalty: 0.3, invest: 0.09, discount: 0.5 });
    // extrato de exemplo: fundo comum pago 1,1088% do crédito; devolução cotada = 70% disso
    expect(c.fundShare).toBeCloseTo(0.011088, 10);
    expect(c.fund).toBeCloseTo(1108.8, 4);
    expect(c.soonest.value).toBeCloseTo(776.1, -1);
    expect(c.paid).toBeCloseTo(c.fund + c.reserve + c.admin + c.insurance, 6);
    // no fim do grupo o crédito está reajustado, mas a valor presente vale bem menos
    expect(c.latest.value).toBeGreaterThan(c.soonest.value);
    expect(c.latest.present).toBeLessThan(c.soonest.present);
    expect(c.sale).toBeCloseTo(c.paid / 2, 8);
    expect(c.penalty + c.soonest.value).toBeCloseTo(c.fund, 4);
  });
  it("the statement's fund share overrides the plan's estimate", () => {
    const even = cancel({ ...plan, advanceFund: undefined }, { paid: 11, penalty: 0.3, invest: 0.09, discount: 0.5 });
    expect(even.fundShare).toBeCloseTo((11 * 0.5) / 240, 10); // fundo igual: quase o dobro
    const typed = cancel({ ...plan, advanceFund: undefined }, { paid: 11, penalty: 0.3, invest: 0.09, discount: 0.5, fundPaid: 0.011088 });
    expect(typed.soonest.value).toBeCloseTo(0.011088 * 100_000 * 0.7, 6);
    // o fundo em dinheiro e o total pago seguem o % digitado
    expect(typed.fund).toBeCloseTo(0.011088 * 100_000, 4);
    expect(typed.paid).toBeCloseTo(typed.fund + typed.admin + typed.reserve + typed.insurance, 6);
    expect(typed.implausible).toBe(false);
    expect(cancel(plan, { paid: 11, penalty: 0.3, invest: 0.09, discount: 0.5, fundPaid: 0.2 }).implausible).toBe(true);
  });
});

describe("edge cases found in review", () => {
  it("a reduced plan contemplated at the last assembly pays the rest at once, no installment N + 1", () => {
    const r = simulate({ ...base, reduced: 0.5, contemplation: 100 });
    expect(r.paidMonths).toBe(100);
    expect(r.settlePaid).toBeGreaterThan(0);
    expect(r.totalPaid).toBeCloseTo(117_000, 6);
    expect(r.rows.at(-1)!.balance).toBeCloseTo(0, 6);
  });
  it("the contemplation row's balance already has the bid", () => {
    const r = simulate({ ...base, contemplation: 99, bidOwn: 0.5 });
    expect(r.rows[98].balance).toBeCloseTo(0, 6);
    const s = simulate({ ...base, contemplation: 10, bidOwn: 0.2 });
    expect(s.rows[9].balance).toBeCloseTo(100_000 * (1.17 - 0.117 - 0.234), 4);
  });
  it("a long advance with a low fund never creates a balloon installment", () => {
    const p: ConsortiumInput = { ...base, months: 216, admin: 0.21, contemplation: 216, advance: 0.04, advanceMonths: 216, advanceFund: 0.001 };
    const r = simulate(p);
    const fund = r.rows.map((x) => x.fund / x.credit);
    expect(Math.max(...fund)).toBeLessThanOrEqual((2 / 216) * 1.000001);
    expect(fund.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
  it("the credit at contemplation is the one the year's installments were paid on", () => {
    const p = { ...base, index: 0.05 };
    expect(simulate({ ...p, contemplation: 12 }).creditAtContemplation).toBe(100_000);
    expect(simulate({ ...p, contemplation: 13 }).creditAtContemplation).toBeCloseTo(105_000, 6);
    expect(simulate({ ...p, contemplation: 100 }).creditAtContemplation).toBeCloseTo(simulate({ ...p, contemplation: 100 }).rows[99].credit, 6);
  });
});

describe("the template's payments (scaled to a R$ 100 mil credit: 0,3949% of it per installment in 1–12)", () => {
  // tabela do contrato: taxa 0,29% (1–12) e 0,19% (13–25) = 0,07% regular + antecipação de
  // 0,22% e 0,12%; fundo comum 0,1008% nas 25 primeiras; fundo de reserva 0,0041% (o contrato
  // arredonda e acerta na parcela 239; aqui é 0,0041667%)
  const plan: ConsortiumInput = { credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0583, contemplation: 240, reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264 };
  it("installments 1–12 and 13–25 match the template's payment table", () => {
    const r = simulate(plan);
    expect(r.rows[0].payment).toBeCloseTo(394.9 + 0.0667, 2);
    expect(r.rows[0].admin).toBeCloseTo(290, 6); // 0,29%
    expect(r.rows[11].payment).toBeCloseTo(394.9667, 2);
    // 13ª, já com a carta reajustada: 0,2949% no contrato
    expect(r.rows[12].credit).toBeCloseTo(105_830, 6);
    expect(r.rows[12].admin / r.rows[12].credit).toBeCloseTo(0.0019, 12);
    expect(r.rows[12].payment).toBeCloseTo(312.0917 + 0.000000667 * 105_830, 1);
    // a taxa total do plano continua 21%
    expect(r.rows.reduce((a, x) => a + x.admin / x.credit, 0)).toBeCloseTo(0.21, 10);
  });
  it("11 installments: fee and fund as on a sample statement (+0,0000667% a month of reserve rounding), refund 70% of the fund", () => {
    const c = cancel(plan, { paid: 11, penalty: 0.3, invest: 0.09, discount: 0.5 });
    expect(c.admin).toBeCloseTo(3190, 6);
    expect(c.fund).toBeCloseTo(1108.8, 6);
    expect(c.paid).toBeCloseTo(4343.9 + 0.7333, 2);
    expect(c.soonest.value).toBeCloseTo(776.1, 0);
  });
});

describe("a plan started in the past (index and IPCA published so far, averages after)", async () => {
  const incc = (await import("../../data/indices/incc-m.json")).default.months as [string, number][];
  const ipca = (await import("../../data/indices/ipca.json")).default.months as [string, number][];
  const market = marketPaths({ start: "2025-02", now: "2026-12", months: 240, index: incc, indexAnnual: 0.0665, ipca, ipcaAnnual: 0.0495, invest: 0.0915 });
  const plan: ConsortiumInput = {
    credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 240,
    reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264,
    adjustments: market.adjustments, inflation: market.inflation, today: market.today,
  };
  it("the first adjustment is INCC-M from mar/2025 to feb/2026, 5,83%: credit +5,83% from installment 13", () => {
    expect(market.adjustments[0]).toBe(0.0583);
    expect(market.known[0]).toBe(true);
    expect(market.known[1]).toBe(false); // mar/2026–fev/2027 ainda não publicado
    expect(market.adjustments[1]).toBe(0.0665);
    expect(market.today).toBe(22);
    const r = simulate(plan);
    expect(r.rows[11].credit).toBe(100_000);
    expect(r.rows[12].credit).toBeCloseTo(105_830, 6);
    expect(r.rows[12].month).toBe(13); // mar/2026
  });
  it("the past uses realized IPCA, the future the average", () => {
    expect(market.inflation[0]).toBeCloseTo(incc.length ? ipca.find(([m]) => m === "2025-02")![1] / 100 : 0, 12);
    expect(market.inflation[200]).toBeCloseTo(monthlyFromAnnual(0.0495), 12);
    expect(market.invest[200]).toBeCloseTo(monthlyFromAnnual(0.0915), 12);
  });
  it("cancelled after 11 installments: refund at the next assembly (feb/2026) on the unadjusted credit", () => {
    const c = cancel(plan, { paid: 11, penalty: 0.3, invest: market.invest, discount: 0.5 });
    expect(c.soonest.value).toBeCloseTo(776.1, 0);
    expect(c.latest.value).toBeGreaterThan(c.soonest.value);
  });
  it("cancelling today vs staying: same scale as the chart, staying pays only if contemplated early", () => {
    const now = cancelNowValue(plan, market.invest, 0.3);
    expect(now.paid).toBe(22);
    // investimento acima do índice: a devolução mais cedo vale mais
    expect(now.soonest).toBeGreaterThan(now.latest);
    const v = valueVsInvesting(plan, market.invest);
    expect(v[21]).toBeGreaterThan(now.soonest); // contemplado hoje (assembleia 22)
    expect(v[239]).toBeLessThan(now.latest); // só no fim: sair hoje é bem melhor
    const r = gainRanges(v, now.soonest);
    expect(r[0][0]).toBe(1);
    expect(r[0][1]).toBeGreaterThan(30);
    expect(r.at(-1)![1]).toBeLessThan(80);
  });
  it("month helpers", () => {
    expect(addMonths("2025-02", 12)).toBe("2026-02");
    expect(addMonths("2025-12", 1)).toBe("2026-01");
    expect(monthsBetween("2025-02", "2026-12")).toBe(22);
    expect(average10(ipca)).toBeGreaterThan(0.03);
  });
});

describe("saving the money instead (a reduced plan compares with a full plan's installment)", () => {
  const plan: ConsortiumInput = {
    credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 240,
    reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264,
  };
  it("the reduced installment pays half the fund, so saving it never reaches the credit", () => {
    expect(monthsBySaving(plan, 0.0915)).toBeNull();
  });
  it("a full plan's installment, invested at 9,15%, reaches the INCC-adjusted credit in month 163", () => {
    expect(monthsBySaving({ ...plan, reduced: 1, advanceFund: undefined }, 0.0915)).toBe(163);
  });
});

describe("saving the down payment, then financing the rest (SAC)", () => {
  const plan: ConsortiumInput = {
    credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 240,
    reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264,
  };
  it("the template plan: saving its reduced installment, 20% is reached in month 60; the rest financed until the consórcio ends", () => {
    const e = entryThenFinance(plan, 0.0915, 0.1119, 0.2)!;
    expect(e.month).toBe(60);
    expect(e.saved).toBeGreaterThanOrEqual(0.2 * e.price);
    expect(e.loan).toBeCloseTo(e.price - e.saved, 6);
    expect(e.payments.length).toBe(240 - 60);
    // SAC: amortização constante, a soma das amortizações é o financiado
    expect(sum(e.payments.map((x, i) => x - (e.loan - (e.loan / e.payments.length) * i) * monthlyFromAnnual(0.1119)))).toBeCloseTo(e.loan, 4);
    expect(e.total).toBeCloseTo(e.deposit + sum(e.payments), 6);
  });
  it("a bigger down payment takes longer and finances a smaller share", () => {
    const a = entryThenFinance(plan, 0.0915, 0.1119, 0.2)!;
    const b = entryThenFinance(plan, 0.0915, 0.1119, 0.3)!;
    expect(b.month).toBeGreaterThan(a.month);
    expect(b.loan / b.price).toBeLessThan(a.loan / a.price);
  });
  it("without index, rates or inflation: down payment = the deposits, total = price", () => {
    const p: ConsortiumInput = { ...base, today: 0 };
    const e = entryThenFinance(p, 0, 0, 0.2)!;
    expect(e.saved).toBeCloseTo(e.deposit, 6);
    expect(e.total).toBeCloseTo(e.price, 6);
    expect(e.totalReal).toBeCloseTo(e.total, 6);
  });
  it("never reaching the down payment gives null; a non-reduced plan is its own saving plan", () => {
    expect(entryThenFinance(plan, 0, 0.1119, 1.5)).toBeNull();
    const full = { ...plan, reduced: 1 };
    expect(savingPlan(full)).toBe(full);
    expect(savingPlan(plan).reduced).toBe(1);
    expect(savingPlan(plan).advanceFund).toBeUndefined();
  });
});

describe("saving until the contemplation month, then financing the rest (SAC)", () => {
  const plan: ConsortiumInput = { credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 108 };
  it("buys in the contemplation month with what was saved, finances the rest until the end", () => {
    const e = saveUntilThenFinance(plan, 0.0915, 0.1119, 108)!;
    expect(e.month).toBe(108);
    expect(e.price).toBeCloseTo(100_000 * 1.0665 ** 8, 6);
    expect(e.loan).toBeCloseTo(e.price - e.saved, 6);
    expect(e.payments.length).toBe(240 - 108);
  });
  it("same month as reaching a down payment gives the same result as entryThenFinance", () => {
    const a = entryThenFinance(plan, 0.0915, 0.1119, 0.2)!;
    const b = saveUntilThenFinance(plan, 0.0915, 0.1119, a.month)!;
    expect(b).toEqual(a);
  });
  it("with a minimum down payment, an early month waits until the savings reach it (the same as the down-payment row)", () => {
    const entry = entryThenFinance(plan, 0.0915, 0.1119, 0.2)!;
    const early = saveUntilThenFinance(plan, 0.0915, 0.1119, 8, undefined, 0.2)!;
    expect(early.month).toBe(entry.month);
    expect(early).toEqual(entry);
    // depois de ter juntado 20%, o mês pedido vale
    expect(saveUntilThenFinance(plan, 0.0915, 0.1119, 108, undefined, 0.2)!.month).toBe(108);
    // com um preço dado, o bem comprado depois segue o reajuste da carta
    const later = saveUntilThenFinance(plan, 0.0915, 0.1119, 8, 80_000, 0.2)!;
    expect(later.month).toBeGreaterThan(8);
    expect(later.price).toBeCloseTo((80_000 * creditAt(plan, later.month)) / creditAt(plan, 8), 6);
    expect(later.saved).toBeGreaterThanOrEqual(0.2 * later.price - 1e-6);
    expect(saveUntilThenFinance(plan, 0, 0.1119, 8, undefined, 1.5)).toBeNull();
  });
  it("the same, financed by Price: same month and loan, a fixed installment and more interest", () => {
    const sac = saveUntilThenFinance(plan, 0.0915, 0.1119, 108)!;
    const price = saveUntilThenFinance(plan, 0.0915, 0.1119, 108, undefined, 0, "price")!;
    expect(price.month).toBe(sac.month);
    expect(price.loan).toBeCloseTo(sac.loan, 6);
    expect(new Set(price.payments.map((x) => x.toFixed(6))).size).toBe(1);
    expect(price.payments[0]).toBeCloseTo(pricePayment(sac.loan, monthlyFromAnnual(0.1119), 240 - 108), 6);
    expect(price.total).toBeGreaterThan(sac.total);
    const e = entryThenFinance(plan, 0.0915, 0.1119, 0.2, "price")!;
    expect(e.month).toBe(entryThenFinance(plan, 0.0915, 0.1119, 0.2)!.month);
  });
  it("waiting for the down payment after contemplation, the savings follow the consórcio's installment after it", () => {
    const reduced: ConsortiumInput = { ...plan, reduced: 0.5, contemplation: 16 };
    const r = simulate(reduced, { rate: false });
    const e = saveUntilThenFinance(reduced, 0.0915, 0.1119, 16, undefined, 0.2)!;
    expect(e.month).toBeGreaterThan(16);
    // depositado = as parcelas do consórcio até o mês anterior à compra (inclusive as de depois da contemplação)
    const due = r.rows.filter((x) => x.month < e.month).reduce((a, x) => a + x.payment + x.insurance, 0);
    expect(e.deposit).toBeCloseTo(due, 6);
    // e guardar a parcela de quem nunca é contemplado levaria mais tempo
    const waiting = waitingRows(reduced).filter((x) => x.month < e.month).reduce((a, x) => a + x.payment, 0);
    expect(due).toBeGreaterThan(waiting);
  });
  it("an own bid at contemplation is money the saver puts aside too", () => {
    const withBid: ConsortiumInput = { ...plan, contemplation: 16, bidOwn: 0.1, bidBase: "credit" };
    const a = saveUntilThenFinance(withBid, 0.0915, 0.1119, 16, undefined, 0.2)!;
    const b = saveUntilThenFinance({ ...withBid, bidOwn: 0 }, 0.0915, 0.1119, 16, undefined, 0.2)!;
    // os 10% do lance entram na poupança no mês 16, então a entrada de 20% chega antes
    expect(a.month).toBeLessThan(b.month);
    expect(a.deposit).toBeGreaterThan(10_000);
  });
  it("own money at contemplation counts for a purchase in that same month (table and chart)", () => {
    const p3: ConsortiumInput = { credit: 300_000, months: 216, admin: 0.21, reserve: 0.02, index: 0.065, contemplation: 24, bidOwn: 0.3 };
    const r = simulate(p3, { rate: false });
    const a = saveUntilThenFinance(p3, 0.0975, 0.12, 24, r.received)!;
    const b = saveUntilThenFinance({ ...p3, bidOwn: 0 }, 0.0975, 0.12, 24, r.received)!;
    expect(a.month).toBe(24);
    expect(b.loan - a.loan).toBeCloseTo(r.bidOwn, 6);
    // a barra do gráfico = custo da alternativa − custo do consórcio, com a mesma entrada
    const bar = compareSaveFinance(p3, 0.0975, 0.12).values[23];
    expect(costBeyondAsset(p3, saveFinanceFlows(p3, a), 0.0975) - costBeyondAsset(p3, r.flows, 0.0975)).toBeCloseTo(bar, 0);
  });
  it("a reduced plan's difference paid in cash or deducted from the credit compare the same in the chart", () => {
    const red: ConsortiumInput = { credit: 300_000, months: 216, admin: 0.21, reserve: 0.02, index: 0.065, contemplation: 24, reduced: 0.5 };
    const pay = compareSaveFinance({ ...red, settle: "pay" }, 0.0975, 0.12).values[23];
    const deduct = compareSaveFinance({ ...red, settle: "deduct" }, 0.0975, 0.12).values[23];
    expect(pay).toBeCloseTo(deduct, 0);
  });
  it("contemplated at the last assembly: the rest is paid at once; saved more than the price: no loan", () => {
    const last = saveUntilThenFinance(plan, 0.0915, 0.1119, 240)!;
    expect(last.month).toBe(240);
    expect(last.payments).toEqual(last.loan > 0 ? [last.loan] : []);
    const rich = saveUntilThenFinance({ ...plan, months: 120 }, 0.3, 0.1119, 119)!;
    expect(rich.loan).toBe(0);
    expect(rich.payments).toEqual([]);
    expect(rich.total).toBeCloseTo(rich.deposit, 6);
  });
});

describe("consórcio against saving and financing the same asset in the same month", () => {
  const plan: ConsortiumInput = {
    credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 108,
    reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264,
  };
  it("financing at the investment rate costs nothing in present value: same as against investing", () => {
    const { values } = compareSaveFinance(plan, 0.0915, 0.0915);
    const inv = valueVsInvesting(plan, 0.0915);
    values.forEach((x, i) => expect(x).toBeCloseTo(inv[i], 1));
  });
  it("the template plan: early contemplation beats saving and financing, late doesn't", () => {
    const { values } = compareSaveFinance(plan, 0.0915, 0.1119);
    expect(values[8]).toBeGreaterThan(0);
    expect(values[107]).toBeLessThan(0);
    expect(values[239]).toBeLessThan(0);
    // pior que contra investir não fica: o financiamento custa mais que investir
    const inv = valueVsInvesting(plan, 0.0915);
    values.forEach((x, i) => expect(x).toBeGreaterThanOrEqual(inv[i] - 0.01));
  });
  it("the loan matches saveUntilThenFinance for the same month and price", () => {
    const k = 60;
    const r = simulate({ ...plan, contemplation: k }, { rate: false });
    const u = saveUntilThenFinance(savingPlan(plan), 0.0915, 0.1119, k, r.received)!;
    expect(u.price).toBe(r.received);
    expect(u.loan).toBeGreaterThan(0);
    expect(u.payments.length).toBe(240 - k);
  });
  it("leaving today: at the investment rate it is the old flat cancel-today value", () => {
    const p = { ...plan, today: 22 };
    const { leave } = compareSaveFinance(p, 0.0915, 0.0915, 0.3);
    const flat = cancelNowValue(p, 0.0915, 0.3);
    expect(leave!.soonest[20]).toBeNaN(); // assembleia 21 já passou
    for (const i of [21, 60, 200]) {
      expect(leave!.soonest[i]).toBeCloseTo(flat.soonest, 0);
      expect(leave!.latest[i]).toBeCloseTo(flat.latest, 0);
    }
  });
  it("no leave line for a plan that hasn't started or without a penalty", () => {
    expect(compareSaveFinance(plan, 0.0915, 0.1119, 0.3).leave).toBeNull();
    expect(compareSaveFinance({ ...plan, today: 22 }, 0.0915, 0.1119).leave).toBeNull();
  });
});

describe("cost beyond the asset (present value at the investment return)", () => {
  const plan: ConsortiumInput = {
    credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 108,
    reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264,
  };
  it("a loan at the investment rate costs nothing beyond the asset", () => {
    const i = monthlyFromAnnual(0.0915);
    const pmt = pricePayment(80_000, i, 240);
    expect(costBeyondAsset(plan, financingFlows(100_000, 20_000, Array(240).fill(pmt)), 0.0915)).toBeCloseTo(0, 1);
    const e = saveUntilThenFinance(plan, 0.0915, 0.0915, 108)!;
    expect(costBeyondAsset(plan, saveFinanceFlows(plan, e), 0.0915)).toBeCloseTo(0, 1);
  });
  it("the chart's bar is the difference of the two costs (consórcio vs saving and financing in the same month)", () => {
    const r = simulate(plan, { rate: false });
    const e = saveUntilThenFinance(plan, 0.0915, 0.1119, 108, r.received)!;
    const bar = compareSaveFinance(plan, 0.0915, 0.1119).values[107];
    expect(costBeyondAsset(plan, saveFinanceFlows(plan, e), 0.0915) - costBeyondAsset(plan, r.flows, 0.0915)).toBeCloseTo(bar, 0);
  });
  it("costs are positive when financing costs more than investing pays", () => {
    const e = saveUntilThenFinance(plan, 0.0915, 0.1119, 108)!;
    expect(costBeyondAsset(plan, saveFinanceFlows(plan, e), 0.0915)).toBeGreaterThan(0);
    expect(costBeyondAsset(plan, simulate(plan, { rate: false }).flows, 0.0915)).toBeGreaterThan(0);
  });
});

describe("cancelling at sign-up", () => {
  it("leaving in month 0 competes from assembly 1, which hasn't happened yet", () => {
    const p: ConsortiumInput = { ...base, contemplation: 100 };
    expect(cancel(p, { paid: 1, out: 0, penalty: 0.1, invest: 0.09, discount: 0.5 }).soonest.month).toBe(1);
    expect(cancel(p, { paid: 1, out: 1, penalty: 0.1, invest: 0.09, discount: 0.5 }).soonest.month).toBe(2);
    expect(cancel(p, { paid: 11, out: 11, penalty: 0.1, invest: 0.09, discount: 0.5 }).soonest.month).toBe(12);
    expect(cancel(p, { paid: 11, penalty: 0.1, invest: 0.09, discount: 0.5 }).soonest.month).toBe(12);
  });
});

describe("a plan that already ended", () => {
  it("is still brought to today without NaN", () => {
    const old: ConsortiumInput = { credit: 100_000, months: 90, admin: 0.15, reserve: 0.02, index: 0.05, contemplation: 45, today: 95 };
    const { values } = compareSaveFinance(old, 0.0915, 0.26);
    expect(values.every(Number.isFinite)).toBe(true);
    expect(values[44]).toBeCloseTo(compareSaveFinance({ ...old, today: 0 }, 0.0915, 0.26).values[44] * (1 + monthlyFromAnnual(0.0915)) ** 95, -1);
  });
});

describe("paying the consórcio's budget into a loan (extra amortization, shorter term)", () => {
  const i = monthlyFromAnnual(0.1119);
  it("with no budget it is the plain SAC or Price table", () => {
    const sac = budgetLoanPayments(100_000, i, 120, "sac", 1, () => 0);
    sacPayments(100_000, i, 120).forEach((x, j) => expect(sac[j]).toBeCloseTo(x, 6));
    const price = budgetLoanPayments(100_000, i, 120, "price", 1, () => 0);
    expect(price.length).toBe(120);
    price.forEach((x) => expect(x).toBeCloseTo(pricePayment(100_000, i, 120), 6));
  });
  it("a bigger budget ends the loan earlier and pays less interest; the amortizations add up to the loan", () => {
    const plain = sacPayments(100_000, i, 120);
    const fast = budgetLoanPayments(100_000, i, 120, "sac", 1, () => 2_500);
    expect(fast.length).toBeLessThan(120);
    expect(sum(fast)).toBeLessThan(sum(plain));
    // saldo final zero: o que foi pago, descontado à taxa do empréstimo, é o empréstimo
    expect(npv([-100_000, ...fast], i)).toBeCloseTo(0, 4);
    fast.slice(0, -1).forEach((x, j) => expect(x).toBeGreaterThanOrEqual(Math.max(2_500, plain[j]) - 1e-6));
  });
  it("the same works for the down-payment row and for Price", () => {
    const plan: ConsortiumInput = { credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 108, reduced: 0.5 };
    for (const sys of ["sac", "price"] as const) {
      const plain = entryThenFinance(plan, 0.0915, 0.1119, 0.2, sys)!;
      const am = entryThenFinance(plan, 0.0915, 0.1119, 0.2, sys, true)!;
      expect(am.month).toBe(plain.month);
      expect(am.payoff).toBeLessThan(plain.payoff);
      expect(costBeyondAsset(plan, saveFinanceFlows(plan, am), 0.0915)).toBeLessThan(costBeyondAsset(plan, saveFinanceFlows(plan, plain), 0.0915));
      const until = saveUntilThenFinance(plan, 0.0915, 0.1119, 108, undefined, 0, sys, true)!;
      expect(until.payoff).toBeLessThan(240);
    }
  });
  it("the save-and-finance row with amortization ends before the consórcio and costs less", () => {
    const plan: ConsortiumInput = { credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 108, reduced: 0.5 };
    const plain = saveUntilThenFinance(plan, 0.0915, 0.1119, 108)!;
    const am = saveUntilThenFinance(plan, 0.0915, 0.1119, 108, undefined, 0, "sac", true)!;
    expect(am.month).toBe(plain.month);
    expect(plain.payoff).toBe(240);
    expect(am.payoff).toBeLessThan(240);
    expect(costBeyondAsset(plan, saveFinanceFlows(plan, am), 0.0915)).toBeLessThan(costBeyondAsset(plan, saveFinanceFlows(plan, plain), 0.0915));
  });
});

describe("quit or stay, for whoever reaches month t without being contemplated", () => {
  const plan: ConsortiumInput = {
    credit: 100_000, months: 240, admin: 0.21, reserve: 0.02, index: 0.0665, contemplation: 240,
    reduced: 0.5, advance: 0.042, advanceMonths: 25, advanceFund: 0.001008, advanceFirstYear: 0.0264,
  };
  it("at today it is the average of the per-month stay − cancel-today differences", () => {
    const p = { ...plan, today: 22 };
    const { values, leave, quit } = compareSaveFinance(p, 0.0915, 0.1119, 0.3);
    let sum = 0;
    for (let k = 23; k <= 240; k++) sum += values[k - 1] - leave!.latest[k - 1];
    expect(quit![21]).toBeCloseTo(sum / 218, 0);
    expect(quit![20]).toBeNaN(); // o mês 21 já passou
  });
  it("the real-shaped plan: quitting early loses less, staying wins later; the switch is around month 65", () => {
    const { quit } = compareSaveFinance(plan, 0.0915, 0.1119, 0.3);
    expect(quit![1]).toBeLessThan(0);
    expect(quit![149]).toBeGreaterThan(0);
    const firstStay = quit!.findIndex((x) => x >= 0) + 1;
    expect(firstStay).toBeGreaterThan(55);
    expect(firstStay).toBeLessThan(75);
    expect(quit![239]).toBeNaN();
  });
  it("without a penalty there is no quit series", () => {
    expect(compareSaveFinance(plan, 0.0915, 0.1119).quit).toBeNull();
  });
});

describe("cancelling today", () => {
  it("without index, investment or penalty, it costs exactly the fees paid so far", () => {
    const p: ConsortiumInput = { ...base, insurance: 0.0003, today: 10 };
    const now = cancelNowValue(p, 0, 0);
    const rows = simulate({ ...p, contemplation: p.months }).rows.slice(0, 10);
    const fees = sum(rows.map((r) => r.admin + r.reserve + r.insurance));
    expect(now.paid).toBe(10);
    expect(now.soonest).toBeCloseTo(-fees, 1);
    expect(now.latest).toBeCloseTo(-fees, 1);
  });
  it("the penalty comes off the refunded fund", () => {
    const p: ConsortiumInput = { ...base, today: 10 };
    const fund = sum(simulate({ ...p, contemplation: p.months }).rows.slice(0, 10).map((r) => r.fund));
    expect(cancelNowValue(p, 0, 0).latest - cancelNowValue(p, 0, 0.1).latest).toBeCloseTo(fund * 0.1, 1);
  });
});

describe("exit month", () => {
  it("installments due by the exit month (1st at sign-up, none the month after, the n-th in month n)", () => {
    expect(installmentsBy(0, 240)).toBe(1);
    expect(installmentsBy(1, 240)).toBe(1);
    expect(installmentsBy(2, 240)).toBe(2);
    // adesão em fev/2025, saída em jan/2026 (mês 11): 11 parcelas
    expect(installmentsBy(11, 240)).toBe(11);
    expect(installmentsBy(500, 240)).toBe(239);
    for (let n = 1; n < 240; n++) expect(installmentsBy(monthOf(n), 240)).toBe(n);
  });
});
