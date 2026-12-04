import { describe, expect, it } from "vitest";
import { byYear, correct, currencyAt, firstMonth, formatMonth, parseAmount, series } from "./ipca";

describe("série", () => {
  it("começa em 1980 e é contígua", () => {
    expect(firstMonth).toBe("1980-01");
    for (let i = 1; i < series.length; i++) {
      const [py, pm] = series[i - 1][0].split("-").map(Number);
      const next = pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, "0")}`;
      expect(series[i][0]).toBe(next);
    }
  });
});

describe("correct", () => {
  // IPCA anual divulgado pelo IBGE — conferência contra fonte independente.
  it.each([
    ["2020", 4.52],
    ["2021", 10.06],
    ["2022", 5.79],
    ["2023", 4.62],
  ])("ano cheio de %s = %s%%", (y, pct) => {
    expect(correct(100, `${y}-01`, `${y}-12`).percent).toBeCloseTo(pct, 1);
  });

  it("inclui o mês inicial e o final", () => {
    const c = correct(1000, "2024-01", "2024-01");
    expect(c.months).toBe(1);
    expect(c.corrected).toBeCloseTo(1000 * (1 + series.find(([m]) => m === "2024-01")![1] / 100), 8);
  });

  it("rejeita intervalo invertido e fora da série", () => {
    expect(() => correct(1, "2024-05", "2024-01")).toThrow();
    expect(() => correct(1, "1979-12", "1980-05")).toThrow();
    expect(() => correct(1, "2020-01", "2999-01")).toThrow();
  });
});

describe("moedas", () => {
  it("usa a moeda vigente no dia 1º do mês", () => {
    expect(currencyAt("1980-01").code).toBe("Cr$");
    expect(currencyAt("1986-02").code).toBe("Cr$"); // cruzado só em 28/02
    expect(currencyAt("1986-03").code).toBe("Cz$");
    expect(currencyAt("1989-01").code).toBe("Cz$"); // cruzado novo só em 16/01
    expect(currencyAt("1989-02").code).toBe("NCz$");
    expect(currencyAt("1990-04").name).toBe("cruzeiro");
    expect(currencyAt("1993-08").code).toBe("CR$");
    expect(currencyAt("1994-06").code).toBe("CR$");
    expect(currencyAt("1994-07").code).toBe("R$");
  });

  it("1980 → hoje divide por 2,75 trilhões (Cr$ 1 ≈ R$ 0,35)", () => {
    const c = correct(1, "1980-01", "2026-01");
    expect(c.divisor).toBe(2.75e12);
    expect(c.reforms.map((r) => r.code)).toEqual(["Cz$", "NCz$", "Cr$", "CR$", "R$"]);
    expect(c.toCurrency.code).toBe("R$");
    expect(c.corrected).toBeCloseTo(c.factor / 2.75e12, 12);
    expect(c.corrected).toBeGreaterThan(0.3);
    expect(c.corrected).toBeLessThan(0.4);
  });

  it("não converte dentro da mesma moeda", () => {
    const c = correct(100, "2000-01", "2020-12");
    expect(c.divisor).toBe(1);
    expect(c.reforms).toEqual([]);
    expect(c.corrected).toBeCloseTo(100 * c.factor, 8);
  });

  it("aplica a troca só a partir do mês dela", () => {
    const c = correct(2750, "1994-06", "1994-07");
    expect(c.rows[0].currency.code).toBe("CR$");
    expect(c.rows[0].value).toBeCloseTo(2750 * c.rows[0].factor, 6);
    expect(c.rows[1].currency.code).toBe("R$");
    expect(c.rows[1].value).toBeCloseTo(c.factor, 8);
    // começar no mês da troca não converte: o valor já está em R$
    expect(correct(1, "1994-07", "1994-08").divisor).toBe(1);
  });
});

describe("byYear", () => {
  it("agrupa e soma o acumulado do ano", () => {
    const g = byYear(correct(1, "2021-11", "2022-12").rows);
    expect(g.map((x) => x.year)).toEqual(["2021", "2022"]);
    expect(g[0].rows).toHaveLength(2);
    expect(g[1].percent).toBeCloseTo(5.79, 1);
  });
});

describe("parseAmount", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["R$ 1.234,56", 1234.56],
    ["1234,5", 1234.5],
    ["1234.56", 1234.56],
    ["1.000", 1000],
    ["100", 100],
    ["", NaN],
    ["abc", NaN],
  ])("%s → %s", (s, n) => {
    expect(parseAmount(s)).toEqual(n);
  });
});

it("formatMonth", () => {
  expect(formatMonth("2024-03")).toBe("mar/2024");
});
