import { describe, expect, it } from "vitest";
import { indexBySlug, indices } from "./indices";
import { byYear, correct as correctIn, currencies, currencyAt, InflationError, parseAmount, recentStats, type Month, type Series } from "./inflation";
import { loadSeries } from "./series";

const all: Record<string, Series> = {};
const estimated: Record<string, ReadonlySet<string>> = {};
for (const i of indices) {
  const l = await loadSeries(i.slug);
  all[i.slug] = l.months;
  estimated[i.slug] = l.estimated;
}
// corrige com a convenção e a moeda do próprio índice
const correctBy = (slug: string, v: number, from: Month, to: Month) =>
  correctIn(v, from, to, all[slug], { convention: indexBySlug(slug)!.convention, currency: indexBySlug(slug)!.currency });
const series = all.ipca;
const correct = (v: number, from: Month, to: Month) => correctIn(v, from, to, series);

describe("séries", () => {
  it.each(indices.map((i) => [i.slug]))("%s existe, é contígua e (se em R$) começa no cruzeiro ou depois", (slug) => {
    const s = all[slug];
    expect(s.length).toBeGreaterThan(100);
    if (indexBySlug(slug)!.currency === "BRL") expect(s[0][0] >= currencies[0].month).toBe(true);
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

describe("US$ e € (convenção do BLS: índice de B ÷ índice de A)", () => {
  // Variação em 12 meses até dezembro divulgada pelo BLS (CPI-U) e pelo Eurostat (HICP),
  // arredondada a 1 casa; a tolerância cobre o arredondamento.
  it.each([
    ["cpi-u", "2020", 1.4],
    ["cpi-u", "2021", 7.0],
    ["cpi-u", "2022", 6.5],
    ["cpi-u", "2023", 3.4],
    ["hicp-ea", "2020", -0.3],
    ["hicp-ea", "2021", 5.0],
    ["hicp-ea", "2022", 9.2],
    ["hicp-ea", "2023", 2.9],
  ])("%s dez/%s em 12 meses = %s%%", (slug, y, pct) => {
    const c = correctBy(slug, 100, `${Number(y) - 1}-12`, `${y}-12`);
    expect(c.months).toBe(12);
    expect(Math.abs(c.percent - pct)).toBeLessThan(0.06);
  });

  it("CPI-U: US$ 1 de jan/2020 vale o mesmo que US$ 1,014 em jan/2021 (calculadora do BLS)", () => {
    // números-índice publicados: jan/2020 = 257,971; jan/2021 = 261,582
    expect(correctBy("cpi-u", 1, "2020-01", "2021-01").corrected).toBeCloseTo(261.582 / 257.971, 5);
  });

  it("mesmo mês não corrige e o mês-base da série é aceito como início", () => {
    const same = correctBy("cpi-u", 50, "2024-05", "2024-05");
    expect(same.months).toBe(0);
    expect(same.corrected).toBe(50);
    expect(() => correctBy("cpi-u", 1, "1913-01", "1914-01")).not.toThrow();
    expect(() => correctBy("cpi-u", 1, "1912-12", "1914-01")).toThrow();
    expect(() => correctBy("hicp-ea", 1, "1996-01", "1997-01")).not.toThrow();
  });

  it("sem trocas de moeda e com o símbolo certo", () => {
    const usd = correctBy("cpi-u", 1, "1980-01", "2026-01");
    expect(usd.reforms).toEqual([]);
    expect(usd.divisor).toBe(1);
    expect(usd.fromCurrency.code).toBe("US$");
    expect(usd.corrected).toBeCloseTo(usd.factor, 10);
    expect(correctBy("hicp-ea", 1, "2000-01", "2026-01").toCurrency.code).toBe("€");
  });

  it("CPI-U out/2025 (sem coleta) é estimado sem mudar set → nov", () => {
    expect([...estimated["cpi-u"]]).toEqual(["2025-10", "2025-11"]);
    // números-índice publicados: set/2025 = 324,800; nov/2025 = 324,122
    expect(correctBy("cpi-u", 1, "2025-09", "2025-11").factor).toBeCloseTo(324.122 / 324.8, 6);
  });
});

describe("México (INPC, convenção do INEGI: índice de B ÷ índice de A)", () => {
  // Inflação de dezembro a dezembro divulgada pelo INEGI.
  it.each([
    ["1995", 51.97],
    ["2020", 3.15],
    ["2021", 7.36],
    ["2022", 7.82],
    ["2023", 4.66],
    ["2024", 4.21],
  ])("INPC dez/%s em 12 meses = %s%%", (y, pct) => {
    expect(Math.abs(correctBy("inpc-mx", 100, `${Number(y) - 1}-12`, `${y}-12`).percent - pct)).toBeLessThan(0.006);
  });

  it("nuevo peso em 1993 corta três zeros; em 1996 só muda o nome", () => {
    const c = correctBy("inpc-mx", 1000, "1992-12", "1993-01");
    expect(c.fromCurrency.code).toBe("$");
    expect(c.toCurrency.code).toBe("N$");
    expect(c.divisor).toBe(1000);
    const long = correctBy("inpc-mx", 1, "1980-01", "2026-01");
    expect(long.reforms.map((r) => r.code)).toEqual(["N$", "MX$"]);
    expect(long.divisor).toBe(1000);
    expect(long.toCurrency.name).toBe("curname.peso-mx");
    expect(correctBy("inpc-mx", 1, "2000-01", "2026-01").reforms).toEqual([]);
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
    expect(currencyAt("1990-04").name).toBe("curname.cruzeiro");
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
    ["1.234,56", ",", 1234.56],
    ["R$ 1.234,56", ",", 1234.56],
    ["1234,5", ",", 1234.5],
    ["1234.56", ",", 1234.56],
    ["1.000", ",", 1000],
    ["100", ",", 100],
    ["1,234.56", ".", 1234.56],
    ["US$ 1,234", ".", 1234],
    ["1,000", ".", 1000],
    ["1.000", ".", 1],
    ["1,5", ".", 1.5],
    ["1,234,567.8", ".", 1234567.8],
    ["1.234.567", ",", 1234567],
    ["", ",", NaN],
    ["abc", ".", NaN],
    ["1.2.3", ",", NaN],
  ] as const)("%s (decimal '%s') → %s", (s, dec, n) => {
    expect(parseAmount(s, dec)).toEqual(n);
  });
});

it("erros têm código e parâmetros", () => {
  try {
    correct(1, "1979-12", "1980-05");
    throw new Error("devia falhar");
  } catch (e) {
    expect(e).toBeInstanceOf(InflationError);
    expect((e as InflationError).code).toBe("seriesStarts");
    expect((e as InflationError).params).toEqual({ month: "1980-01" });
  }
});

describe("números recentes (página de cada índice)", () => {
  it("último mês, acumulado no ano e em 12 meses", () => {
    const s: Series = [
      ["2025-11", 1],
      ...Array.from({ length: 11 }, (_, k) => [`2026-${String(k + 1).padStart(2, "0")}`, 1] as const),
    ];
    const r = recentStats(s);
    expect(r.last).toBe("2026-11");
    expect(r.lastRate).toBe(1);
    expect(r.ytd).toBeCloseTo((1.01 ** 11 - 1) * 100, 10);
    expect(r.y12).toBeCloseTo((1.01 ** 12 - 1) * 100, 10);
    expect(recentStats([["2026-01", 0.5]]).y12).toBeNull();
  });
});
