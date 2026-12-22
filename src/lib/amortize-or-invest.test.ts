import { describe, expect, it } from "vitest";
import { account, compare, decideMonth, exampleMonth, EXAMPLE_RATE, loanCost, validate, validateMonth, type Investment, type MonthInput, type Plan } from "./amortize-or-invest";
import { monthlyRate } from "./mortgage/mortgage";

const exempt = (annual: number): Investment => ({ annual, taxed: false });
const taxed = (annual: number): Investment => ({ annual, taxed: true });
const plan = (over: Partial<Plan> = {}): Plan => ({
  balance: 300_000,
  months: 240,
  rate: monthlyRate(0.1, "effective"),
  system: "price",
  lump: 50_000,
  monthly: 0,
  mode: "term",
  invest: exempt(0.1),
  ...over,
});

describe("rendimento de amortizar", () => {
  it("sem TR nem seguro é a taxa do contrato", () => {
    expect(loanCost({ rate: monthlyRate(0.1, "effective") })).toBeCloseTo(0.1, 10);
  });
  it("com TR e MIP: (1 + TR) × (1 + juros) − 1 + MIP sobre o saldo atualizado, ao mês", () => {
    const month = 1.0017 * 1.008 - 1 + 1.0017 * 0.0002;
    expect(loanCost({ rate: 0.008, index: 0.0017, mipRate: 0.0002 })).toBeCloseTo(Math.pow(1 + month, 12) - 1, 12);
  });
});

describe("conta de investimento", () => {
  it("um aporte, isento: juros compostos mês a mês", () => {
    const a = account([1000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], exempt(0.12));
    expect(a.net[0]).toBe(1000);
    expect(a.final).toBeCloseTo(1120, 6);
    expect(a.tax).toBe(0);
  });
  it("IR regressivo pela idade de cada aporte", () => {
    const g = Math.pow(1.12, 1 / 12) - 1;
    const a = account([1000, 0, 0, 0], taxed(0.12)); // 3 meses → 22,5%
    const gain = 1000 * Math.pow(1 + g, 3) - 1000;
    expect(a.tax).toBeCloseTo(gain * 0.225, 8);
    expect(a.final).toBeCloseTo(1000 + gain * 0.775, 8);
    // 25 meses (760 dias) → 15%; 24 meses (730 dias) também; 12 meses (365 dias) → 17,5%; 6 meses (183) → 20%
    const at = (months: number) => account([1000, ...new Array(months).fill(0)], taxed(0.12)).tax / (1000 * Math.pow(1 + g, months) - 1000);
    expect(at(25)).toBeCloseTo(0.15, 10);
    expect(at(12)).toBeCloseTo(0.175, 10);
    expect(at(6)).toBeCloseTo(0.2, 10);
    expect(at(5)).toBeCloseTo(0.225, 10);
    // dois aportes: o novo paga a alíquota maior
    const two = account([1000, ...new Array(23).fill(0), 1000, 0, 0], taxed(0.12));
    const old = 1000 * Math.pow(1 + g, 26) - 1000;
    const young = 1000 * Math.pow(1 + g, 2) - 1000;
    expect(two.tax).toBeCloseTo(old * 0.15 + young * 0.225, 8);
  });
  it("custódia: descontada do saldo antes do IR; isenta até o limite", () => {
    const flat = new Array(12).fill(0);
    const lci = account([1000, ...new Array(12).fill(0)], { annual: 0.12, taxed: false, flatTax: 0.05 });
    expect(lci.tax).toBeCloseTo(120 * 0.05, 8); // LCI de 2027: 5% em qualquer prazo
    const free = account([5000, ...flat], { annual: 0.1, taxed: true, custody: 0.002, custodyExempt: 10_000 });
    expect(free.final).toBeCloseTo(account([5000, ...flat], taxed(0.1)).final, 8);
    const paid = account([50_000, ...flat], { annual: 0.1, taxed: false, custody: 0.002 });
    expect(paid.final).toBeCloseTo(50_000 * 1.1 * (1 - 0.002), 6);
    const part = account([50_000, ...flat], { annual: 0.1, taxed: false, custody: 0.002, custodyExempt: 10_000 });
    expect(part.final).toBeGreaterThan(paid.final);
    expect(part.final).toBeLessThan(50_000 * 1.1);
  });
});

describe("amortizar ou investir", () => {
  it("PRICE sem encargos, investimento isento rendendo a taxa do contrato: empate", () => {
    const o = compare(plan());
    expect(Math.abs(o.diff)).toBeLessThan(5); // centavos das parcelas arredondadas, capitalizados
    expect(o.tie).toBeCloseTo(0.1, 3);
    expect(o.loanCost).toBeCloseTo(0.1, 10);
    expect(o.amortize.debtFree).toBeLessThan(240);
  });
  it("rendendo menos que o contrato, amortizar ganha; rendendo mais, investir ganha", () => {
    expect(compare(plan({ invest: exempt(0.08) })).diff).toBeGreaterThan(1000);
    expect(compare(plan({ invest: exempt(0.12) })).diff).toBeLessThan(-1000);
    // quem investe e rende mais fica livre da dívida antes de quem amortiza
    const rich = compare(plan({ invest: exempt(0.2) }));
    expect(rich.invest.debtFree).toBeLessThan(rich.amortize.debtFree);
    const poor = compare(plan({ invest: exempt(0.04) }));
    expect(poor.invest.debtFree).toBeGreaterThan(poor.amortize.debtFree);
  });
  it("com IR, o investimento precisa render mais que o contrato, mas menos que taxa ÷ 0,775", () => {
    const o = compare(plan({ invest: taxed(0.1) }));
    expect(o.diff).toBeGreaterThan(0);
    expect(o.tie!).toBeGreaterThan(0.1);
    expect(o.tie!).toBeLessThan(0.1 / 0.775);
    // no rendimento de empate, os dois caminhos terminam iguais
    const tied = compare(plan({ invest: taxed(o.tie!) }));
    expect(Math.abs(tied.diff)).toBeLessThan(1);
  });
  it("encargos fixos e MIP aumentam a vantagem de amortizar", () => {
    const base = compare(plan({ invest: taxed(0.1) }));
    expect(compare(plan({ invest: taxed(0.1), fixed: 50 })).tie!).toBeGreaterThan(base.tie!);
    const mip = compare(plan({ invest: taxed(0.1), mipRate: 0.0002 }));
    expect(mip.tie!).toBeGreaterThan(base.tie!);
    expect(mip.loanCost).toBeGreaterThan(base.loanCost);
    const tr = compare(plan({ invest: taxed(0.1), index: 0.0017 }));
    expect(tr.tie!).toBeGreaterThan(base.tie!);
  });
  it("os dois caminhos gastam o mesmo: parcela normal + o dinheiro disponível", () => {
    const p = plan({ system: "sac", monthly: 500, fixed: 40, mipRate: 0.0002, invest: taxed(0.09) });
    const o = compare(p);
    expect(o.months).toBe(240);
    expect(o.amortize.balance).toHaveLength(240);
    expect(o.invest.balance).toHaveLength(240);
    expect(o.amortize.balance.at(-1)).toBe(0);
    expect(o.invest.balance.at(-1)).toBe(0);
    // quem amortiza quita antes e paga menos juros
    expect(o.amortize.debtFree).toBeLessThan(o.invest.debtFree);
    expect(o.amortize.interest).toBeLessThan(o.invest.interest);
    // patrimônio do mês 1: o dinheiro está no saldo menor ou na aplicação, dá no mesmo
    expect(o.amortize.invested[0] - o.amortize.balance[0]).toBeCloseTo(o.invest.invested[0] - o.invest.balance[0], 1);
  });
  it("reduzir a parcela: o prazo fica igual e a diferença de parcela vai para o investimento", () => {
    const o = compare(plan({ mode: "installment", invest: taxed(0.08) }));
    expect(o.installmentAfter).toBeLessThan(o.installment);
    expect(o.amortize.balance[238]).toBeGreaterThan(0);
    expect(o.amortize.invested[5]).toBeGreaterThan(0);
    // com o investimento rendendo menos que o contrato, reduzir o prazo termina com mais
    expect(o.otherModeFinal).toBeGreaterThan(o.amortize.final);
    const term = compare(plan({ mode: "term", invest: taxed(0.08) }));
    expect(term.amortize.final).toBeCloseTo(o.otherModeFinal, 6);
    expect(term.installmentAfter).toBeCloseTo(term.installment, 2);
  });
  it("só um valor mensal, sem valor inicial", () => {
    const o = compare(plan({ lump: 0, monthly: 800, system: "sac", invest: taxed(0.09) }));
    expect(o.diff).toBeGreaterThan(0);
    expect(o.amortize.debtFree).toBeLessThan(240);
    expect(o.invest.tax).toBeGreaterThan(0);
  });
  it("valor maior que o saldo: quita no mês 1 e o resto é aplicado", () => {
    const o = compare(plan({ lump: 400_000 }));
    expect(o.amortize.debtFree).toBe(1);
    expect(o.amortize.invested[0]).toBeGreaterThan(90_000);
    expect(o.invest.debtFree).toBe(1);
  });
  it("erros", () => {
    expect(validate(plan())).toBeNull();
    expect(validate(plan({ balance: 0 }))).toBe("balance");
    expect(validate(plan({ months: 0 }))).toBe("months");
    expect(validate(plan({ months: 601 }))).toBe("months");
    expect(validate(plan({ rate: -0.01 }))).toBe("rate");
    expect(validate(plan({ lump: 0, monthly: 0 }))).toBe("money");
    expect(validate(plan({ lump: -1 }))).toBe("money");
    expect(validate(plan({ invest: exempt(-2) }))).toBe("return");
  });
});

describe("neste mês", () => {
  const month = (over: Partial<MonthInput> = {}): MonthInput => ({ rate: monthlyRate(0.1, "effective"), invest: exempt(0.1), amount: 10_000, months: 60, ...over });
  it("isento rendendo a taxa do contrato: empate", () => {
    const o = decideMonth(month());
    expect(o.loanCost).toBeCloseTo(0.1, 10);
    expect(o.investNet).toBeCloseTo(0.1, 10);
    expect(o.diff).toBeCloseTo(0, 6);
    expect(o.tieGross).toBeCloseTo(0.1, 8);
    expect(o.tieLoanRate).toBeCloseTo(0.1, 8);
    expect(o.taxRate).toBe(0);
    expect(o.amortizeValue).toBeCloseTo(10_000 * Math.pow(1.1, 5), 6);
  });
  it("com IR: o líquido cai conforme o prazo (22,5% a 15%)", () => {
    const net = (months: number) => decideMonth(month({ invest: taxed(0.12), months }));
    expect(net(3).taxRate).toBe(0.225);
    expect(net(6).taxRate).toBe(0.2);
    expect(net(12).taxRate).toBe(0.175);
    expect(net(24).taxRate).toBe(0.15);
    // 1 ano: 12% bruto − 17,5% de IR = 9,9% líquido
    expect(net(12).investNet).toBeCloseTo(0.12 * 0.825, 10);
    // 2 anos: (1,12² − 1) × 0,85 de ganho líquido
    expect(net(24).investNet).toBeCloseTo(Math.sqrt(1 + (1.12 * 1.12 - 1) * 0.85) - 1, 10);
    expect(net(12).diff).toBeGreaterThan(0);
  });
  it("o rendimento de empate devolve o mesmo valor que amortizar; abaixo dele amortizar ganha", () => {
    const o = decideMonth(month({ invest: taxed(0.1), months: 24, index: 0.0016, mipRate: 0.0002 }));
    expect(o.diff).toBeGreaterThan(0);
    const tied = decideMonth(month({ invest: taxed(o.tieGross!), months: 24, index: 0.0016, mipRate: 0.0002 }));
    expect(tied.diff).toBeCloseTo(0, 4);
    expect(tied.investNet).toBeCloseTo(tied.loanCost, 8);
  });
  it("os juros de empate do contrato: com eles, o custo do saldo é o rendimento líquido", () => {
    const base = month({ invest: taxed(0.1365), months: 60, index: 0.0016, mipRate: 0.0002 });
    const o = decideMonth(base);
    expect(o.tieLoanRate!).toBeLessThan(0.1);
    const at = decideMonth({ ...base, rate: monthlyRate(o.tieLoanRate!, "effective") });
    expect(at.loanCost).toBeCloseTo(o.investNet, 10);
    // contrato barato: investir ganha
    expect(decideMonth({ ...base, rate: monthlyRate(0.07, "effective") }).diff).toBeLessThan(0);
    // investimento que não rende nada: nenhuma taxa de contrato perde para ele
    expect(decideMonth(month({ invest: exempt(0), mipRate: 0.001 })).tieLoanRate).toBeNull();
  });
  it("Tesouro Selic: sem custódia até R$ 10 mil, com custódia acima", () => {
    const selic = (amount: number) => decideMonth(month({ amount, invest: { annual: 0.1, taxed: true, custody: 0.002, custodyExempt: 10_000 }, months: 6 }));
    expect(selic(5_000).investNet).toBeCloseTo(decideMonth(month({ amount: 5_000, invest: taxed(0.1), months: 6 })).investNet, 10);
    expect(selic(100_000).investNet).toBeLessThan(selic(5_000).investNet);
  });
  it("erros", () => {
    expect(validateMonth(month())).toBeNull();
    expect(validateMonth(month({ rate: -1 }))).toBe("rate");
    expect(validateMonth(month({ amount: 0 }))).toBe("amount");
    expect(validateMonth(month({ months: 0 }))).toBe("months");
    expect(validateMonth(month({ invest: exempt(-2) }))).toBe("return");
  });

  it("exemplo com que a página abre: contrato a 11,5%, Tesouro Selic por 5 anos", () => {
    const m = exampleMonth(13.65, 1.95);
    expect(validateMonth(m)).toBeNull();
    expect(m.rate).toBeCloseTo(monthlyRate(EXAMPLE_RATE / 100, "effective"), 12);
    const o = decideMonth(m);
    // custo do saldo: (1 + TR)(1 + juros) − 1 + MIP ≈ 13,94% ao ano; Selic líquida de 15% de IR e custódia ≈ 11,94%
    expect(o.loanCost * 100).toBeCloseTo(13.94, 1);
    expect(o.investNet * 100).toBeCloseTo(11.94, 1);
    expect(o.diff).toBeGreaterThan(0);
    expect(o.tieLoanRate! * 100).toBeCloseTo(9.53, 1);
  });
});
