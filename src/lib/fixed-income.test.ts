import { describe, expect, it } from "vitest";
import { breakEven, iofRate, irRate, period, savingsMonthly, simulate, validate, type Scenario, SELIC_CUSTODY_EXEMPT, lciTie } from "./fixed-income";

const base: Scenario = {
  amount: 10000,
  start: "2026-12-07",
  end: "2028-12-07",
  cdi: 0.1365,
  selic: 0.1365,
  selicTarget: 0.1375,
  ipca: 0.045,
  tr: 0.0015,
};

describe("tabelas", () => {
  it("IR regressivo por dias corridos", () => {
    expect([180, 181, 360, 361, 720, 721].map(irRate)).toEqual([0.225, 0.2, 0.2, 0.175, 0.175, 0.15]);
  });
  it("IOF regressivo só até o 29º dia", () => {
    expect(iofRate(1)).toBe(0.96);
    expect(iofRate(10)).toBe(0.66);
    expect(iofRate(29)).toBe(0.03);
    expect(iofRate(30)).toBe(0);
  });
  it("poupança: 0,5% + TR quando a Selic meta passa de 8,5%; 70% da Selic senão", () => {
    // BCB série 195, aniversário 01/12/2026: TR 0,1705% → 0,6714%
    expect(savingsMonthly(0.1375, 0.001705) * 100).toBeCloseTo(0.6714, 4);
    expect(savingsMonthly(0.08, 0)).toBeCloseTo(Math.pow(1.056, 1 / 12) - 1, 12);
  });
});

describe("prazo", () => {
  it("dias úteis contam a aplicação e não o resgate, sem Carnaval", () => {
    // sex 13/02/2026 → qui 19/02: rendem sex 13 e qua 18 (seg/ter de Carnaval, fim de semana)
    expect(period("2026-02-13", "2026-02-19")).toEqual({ businessDays: 2, calendarDays: 6, months: 0 });
  });
  it("meses completos para a poupança", () => {
    expect(period("2026-01-31", "2026-03-30")!.months).toBe(1);
    expect(period("2026-01-15", "2027-01-15")!.months).toBe(12);
  });
  it("datas inválidas", () => expect(period("2026-03-01", "2026-03-01")).toBeNull());
});

describe("simulação", () => {
  it("CDB 100% do CDI em 252 dias úteis rende o CDI bruto", () => {
    const s: Scenario = { ...base, start: "2026-01-02" };
    const p = period(s.start, "2027-01-04")!;
    const r = simulate({ kind: "cdb", rate: 1 }, { ...s, end: "2027-01-04" });
    expect(r.gross / s.amount).toBeCloseTo(Math.pow(1.1365, p.businessDays / 252), 10);
  });

  it("IR e IOF: resgate em 10 dias paga 66% de IOF e 22,5% de IR sobre o resto", () => {
    const r = simulate({ kind: "cdb", rate: 1 }, { ...base, end: "2026-12-17" });
    expect(r.iof).toBeCloseTo(r.grossYield * 0.66, 8);
    expect(r.ir).toBeCloseTo((r.grossYield - r.iof) * 0.225, 8);
    expect(r.irRate).toBe(0.225);
  });

  it("LCI isenta: sem IR, e o % do CDI equivalente sobe com o IR evitado", () => {
    const lci = simulate({ kind: "lci", rate: 0.9 }, base); // 731 dias: IR seria 15%
    expect(lci.ir).toBe(0);
    // acima dos 90%, mas abaixo da conta ingênua 90% ÷ 0,85 (o % incide por dia, com juros compostos)
    expect(lci.cdiEquivalent).toBeGreaterThan(0.9);
    expect(lci.cdiEquivalent).toBeLessThan(0.9 / 0.85);
    expect(lci.cdiEquivalent).toBeCloseTo(1.0395, 3);
    // e um CDB nesse % dá o mesmo líquido
    const cdb = simulate({ kind: "cdb", rate: lci.cdiEquivalent }, base);
    expect(cdb.net).toBeCloseTo(lci.net, 4);
  });

  it("CDB: % do CDI equivalente é o próprio %", () => {
    expect(simulate({ kind: "cdb", rate: 1.1 }, base).cdiEquivalent).toBeCloseTo(1.1, 6);
  });

  it("Tesouro Selic: custódia só sobre o que passa de R$ 10 mil", () => {
    const sel = (amount: number, custodyExempt?: number) => simulate({ kind: "selic", rate: 1, custody: 0.002, custodyExempt }, { ...base, amount });
    expect(SELIC_CUSTODY_EXEMPT).toBe(10000);
    // saldo final abaixo da isenção: nada
    expect(sel(5000, SELIC_CUSTODY_EXEMPT).custody).toBe(0);
    expect(sel(5000, SELIC_CUSTODY_EXEMPT).net).toBe(simulate({ kind: "selic", rate: 1 }, { ...base, amount: 5000 }).net);
    // acima: a mesma taxa, só sobre o excedente do saldo final
    const full = sel(50000);
    const part = sel(50000, SELIC_CUSTODY_EXEMPT);
    expect(part.custody).toBeCloseTo(full.custody * (1 - 10000 / full.gross), 8);
    expect(part.net).toBeGreaterThan(full.net);
  });
  it("custódia sai antes do IR e reduz o líquido", () => {
    const a = simulate({ kind: "selic", rate: 1 }, base);
    const b = simulate({ kind: "selic", rate: 1, custody: 0.002 }, base);
    expect(b.custody).toBeGreaterThan(0);
    expect(b.ir).toBeLessThan(a.ir);
    expect(b.net).toBeLessThan(a.net);
  });

  it("IPCA+: líquido real perto da taxa real menos o IR", () => {
    const r = simulate({ kind: "ipca", rate: 0.07 }, base);
    expect(r.realAnnual).toBeGreaterThan(0.04);
    expect(r.realAnnual).toBeLessThan(0.07);
  });

  it("poupança: meses completos, isenta", () => {
    const r = simulate({ kind: "savings", rate: 1 }, base);
    expect(r.ir).toBe(0);
    expect(r.net / base.amount).toBeCloseTo(Math.pow(1 + savingsMonthly(0.1375, 0.0015), 24), 10);
  });

  it("validação", () => {
    expect(validate(base)).toBeNull();
    expect(validate({ ...base, amount: 0 })).toBe("amount");
    expect(validate({ ...base, end: base.start })).toBe("dates");
    expect(validate({ ...base, cdi: Number.NaN })).toBe("rate");
  });
});

describe("ponto de equilíbrio", () => {
  it("IPCA+ × prefixado: o IPCA em que os dois empatam", () => {
    const ipca = { kind: "ipca" as const, rate: 0.075 };
    const pre = { kind: "pre" as const, rate: 0.135 };
    const be = breakEven(ipca, pre, base, "ipca")!;
    // sem impostos diferentes, (1,075)(1+i) = 1,135 → i ≈ 5,58%
    expect(be.value).toBeCloseTo(1.135 / 1.075 - 1, 4);
    expect(be.aboveWins).toBe("a");
    expect(simulate(ipca, { ...base, ipca: be.value }).net).toBeCloseTo(simulate(pre, { ...base, ipca: be.value }).net, 4);
  });

  it("prefixado × CDB: o CDI médio abaixo do qual o prefixado ganha", () => {
    const pre = { kind: "pre" as const, rate: 0.135 };
    const cdb = { kind: "cdb" as const, rate: 1 };
    const be = breakEven(pre, cdb, base, "cdi")!;
    expect(be.value).toBeCloseTo(0.135, 4); // mesmo IR: empata quando o CDI = 13,5%
    expect(be.aboveWins).toBe("b"); // CDI acima disso: o CDB ganha
  });

  it("LCI isenta × prefixado tributado: o CDI de empate fica abaixo da taxa", () => {
    const be = breakEven({ kind: "lci", rate: 0.92 }, { kind: "pre", rate: 0.135 }, base, "cdi")!;
    expect(be.value).toBeLessThan(0.135);
    expect(be.aboveWins).toBe("a");
  });

  it("sem sentido quando os dois dependem (ou nenhum) da variável", () => {
    expect(breakEven({ kind: "cdb", rate: 1 }, { kind: "lci", rate: 0.9 }, base, "cdi")).toBeNull();
    expect(breakEven({ kind: "pre", rate: 0.1 }, { kind: "savings", rate: 0 }, base, "ipca")).toBeNull();
  });
});

describe("LCI e LCA em 2027 (Lei 15.588/2026)", () => {
  const s = (start: string, end: string): Scenario => ({ amount: 10_000, start, end, cdi: 0.1365, selic: 0.1365, selicTarget: 0.1375, ipca: 0.05, tr: 0.0016 });
  it("isenta até 31/12/2026, 5% do rendimento a partir de 01/01/2027", () => {
    const old = simulate({ kind: "lci", rate: 0.9 }, s("2026-12-31", "2028-12-29"));
    expect([old.ir, old.irRate]).toEqual([0, 0]);
    const now = simulate({ kind: "lci", rate: 0.9 }, s("2027-01-01", "2028-12-29"));
    expect(now.irRate).toBe(0.05);
    expect(now.ir).toBeCloseTo(now.grossYield * 0.05, 8);
    expect(simulate({ kind: "lci", rate: 0.9 }, s("2027-01-04", "2027-01-14")).iof).toBe(0);
  });
  it("poupança segue isenta e o CDB na tabela regressiva", () => {
    expect(simulate({ kind: "savings", rate: 0 }, s("2027-01-04", "2029-01-04")).ir).toBe(0);
    expect(simulate({ kind: "cdb", rate: 1 }, s("2027-01-04", "2029-01-04")).irRate).toBe(0.15);
  });
  it("lciTie: a LCI nessa taxa rende o mesmo que o CDB de 100%", () => {
    const x = s("2027-01-04", "2029-01-04");
    const cdb = simulate({ kind: "cdb", rate: 1 }, x).net;
    expect(simulate({ kind: "lci", rate: lciTie(x, 0.05) }, x).net).toBeCloseTo(cdb, 6);
    expect(lciTie(x, 0)).toBeLessThan(lciTie(x, 0.05));
  });
});
