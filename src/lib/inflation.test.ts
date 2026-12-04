import { describe, expect, it } from "vitest";
import { indices } from "./indices";
import { byYear, correct as correctIn, currencies, currencyAt, formatMonth, parseAmount, type Month, type Series } from "./inflation";
import { loadSeries } from "./series";

const all: Record<string, Series> = {};
for (const i of indices) all[i.slug] = await loadSeries(i.slug);
const series = all.ipca;
const correct = (v: number, from: Month, to: Month) => correctIn(v, from, to, series);

describe("séries", () => {
  it.each(indices.map((i) => [i.slug]))("%s existe, é contígua e começa no cruzeiro ou depois", (slug) => {
    const s = all[slug];
    expect(s.length).toBeGreaterThan(100);
    expect(s[0][0] >= currencies[0].month).toBe(true);
    for (let i = 1; i < s.length; i++) {
      const [py, pm] = s[i - 1][0].split("-").map(Number);
      const next = pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, "0")}`;
      expect(s[i][0]).toBe(next);
    }
  });

  it("início de cada série bate com a calculadora do BCB", () => {
    const starts = Object.fromEntries(indices.map((i) => [i.slug, all[i.slug][0][0]]));
    expect(starts).toMatchObject({
      ipca: "1980-01",
      "ipca-15": "2000-05",
      "igp-10": "1994-09",
      inpc: "1979-04",
      "ipca-e": "1992-01",
      "igp-m": "1989-06",
      "igp-di": "1944-02",
      "ipc-br": "1990-01",
      "ipc-fipe": "1942-11",
    });
  });

  // Variação de 2020 divulgada por IBGE/FGV/Fipe — conferência contra fonte independente
  // (e garante que cada slug aponta para a série SGS certa).
  it.each([
    ["ipca", 4.52],
    ["inpc", 5.45],
    ["ipca-15", 4.23],
    ["ipca-e", 4.23],
    ["igp-10", 24.16],
    ["igp-m", 23.14],
    ["igp-di", 23.08],
    ["ipc-fipe", 5.62],
    ["incc-di", 8.81],
    ["incc-m", 8.66],
  ])("%s em 2020 = %s%%", (slug, pct) => {
    expect(correctIn(100, "2020-01", "2020-12", all[slug]).percent).toBeCloseTo(pct, 1);
  });
});

describe("correct", () => {
  // IPCA anual divulgado pelo IBGE.
  it.each([
    ["2020", 4.52],
    ["2021", 10.06],
    ["2022", 5.79],
    ["2023", 4.62],
  ])("IPCA de %s = %s%%", (y, pct) => {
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
    expect(currencyAt("1942-11").code).toBe("Cr$");
    expect(currencyAt("1967-02").code).toBe("Cr$"); // cruzeiro novo só em 13/02
    expect(currencyAt("1967-03").code).toBe("NCr$");
    expect(currencyAt("1970-05").code).toBe("NCr$"); // cruzeiro de novo só em 15/05
    expect(currencyAt("1970-06").code).toBe("Cr$");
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

  it("1944 → hoje passa pelas sete trocas", () => {
    const c = correctIn(1, "1944-02", "2026-01", all["igp-di"]);
    expect(c.reforms.map((r) => r.code)).toEqual(["NCr$", "Cr$", "Cz$", "NCz$", "Cr$", "CR$", "R$"]);
    expect(c.divisor).toBe(2.75e15);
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
