import { describe, expect, it } from "vitest";
import cities from "../../../data/cities.json";
import { cityName, classify, countryName, dayGrid, decodePlace, encodePlace, localizePlaceName, searchPlaces, summary, type City, type Place } from "./meeting";
import { isValidTimeZone } from "./tz";

const P = (name: string, tz: string, start = 9, end = 18): Place => ({ name, tz, start, end });
const SP = P("São Paulo", "America/Sao_Paulo");
const NY = P("Nova York", "America/New_York");
const LIS = P("Lisboa", "Europe/Lisbon");
const TOK = P("Tóquio", "Asia/Tokyo");

describe("cidades", () => {
  it("todos os fusos da lista existem", () => {
    for (const c of cities as City[]) expect(isValidTimeZone(c.tz), cityName(c)).toBe(true);
  });
});

describe("classify", () => {
  it("expediente, borda e madrugada", () => {
    expect(classify(9 * 60, 9, 18)).toBe("work");
    expect(classify(17 * 60 + 59, 9, 18)).toBe("work");
    expect(classify(18 * 60, 9, 18)).toBe("edge");
    expect(classify(7 * 60, 9, 18)).toBe("edge");
    expect(classify(6 * 60 + 59, 9, 18)).toBe("night");
    expect(classify(3 * 60, 9, 18)).toBe("night");
  });

  it("expediente que atravessa a meia-noite", () => {
    expect(classify(23 * 60, 22, 6)).toBe("work");
    expect(classify(2 * 60, 22, 6)).toBe("work");
    expect(classify(7 * 60, 22, 6)).toBe("edge");
    expect(classify(12 * 60, 22, 6)).toBe("night");
  });
});

describe("dayGrid", () => {
  it("24 colunas num dia comum, alinhadas pelo 1º fuso", () => {
    const g = dayGrid({ y: 2026, m: 12, d: 9 }, [SP, NY, LIS]);
    expect(g).toHaveLength(24);
    // 11:00 em São Paulo = 09:00 em Nova York = 14:00 em Lisboa (dezembro)
    expect(g[11].cells.map((c) => c.hour)).toEqual([11, 9, 14]);
    expect(g[11].allWork).toBe(true);
    // 22:00 em SP = 01:00 do dia seguinte em Lisboa
    expect(g[22].cells[2]).toMatchObject({ hour: 1, dayShift: 1, kind: "night" });
  });

  it("dias de troca de horário têm 23 ou 25 colunas", () => {
    expect(dayGrid({ y: 2026, m: 3, d: 8 }, [NY])).toHaveLength(23);
    expect(dayGrid({ y: 2026, m: 11, d: 1 }, [NY])).toHaveLength(25);
  });

  it("fuso de meia hora", () => {
    const g = dayGrid({ y: 2026, m: 12, d: 9 }, [SP, P("Mumbai", "Asia/Kolkata")]);
    expect(g[9].cells[1]).toMatchObject({ hour: 17, minute: 30 });
  });

  it("sem horário em comum para SP e Tóquio no expediente padrão", () => {
    expect(dayGrid({ y: 2026, m: 12, d: 9 }, [SP, TOK]).some((s) => s.allWork)).toBe(false);
  });
});

describe("summary e URL", () => {
  it("resumo para colar no convite", () => {
    const t = Date.parse("2026-12-09T14:00:00Z");
    expect(summary(t, [SP, NY, LIS], "pt-BR")).toBe("qua, 9 de dez\n11:00 São Paulo\n09:00 Nova York\n14:00 Lisboa");
    expect(summary(Date.parse("2026-12-10T01:00:00Z"), [SP, TOK], "pt-BR")).toBe("qua, 9 de dez\n22:00 São Paulo\n10:00 Tóquio (qui, 10 de dez)");
  });

  it("ida e volta pela URL, rejeitando lixo", () => {
    expect(decodePlace(encodePlace(P("Lisboa", "Europe/Lisbon", 8, 17)))).toEqual(P("Lisboa", "Europe/Lisbon", 8, 17));
    expect(decodePlace("Not/A_Zone,X,9,18")).toBeNull();
    expect(decodePlace("Asia/Tokyo")).toEqual(P("Tokyo", "Asia/Tokyo"));
    expect(decodePlace("Asia/Tokyo,Tóquio,99,-1")).toEqual(P("Tóquio", "Asia/Tokyo"));
  });
});

describe("busca", () => {
  const zones = ["America/Sao_Paulo", "Asia/Kolkata", "America/Argentina/Cordoba", "Pacific/Chatham"];
  it("acha por nome sem acento, país e fuso IANA", () => {
    const list = cities as City[];
    expect(cityName(searchPlaces("sao p", list, zones)[0])).toBe("São Paulo");
    // nome em qualquer idioma, resultado no idioma pedido
    expect(cityName(searchPlaces("toquio", list, zones)[0], "en")).toBe("Tokyo");
    expect(cityName(searchPlaces("tokio", list, zones)[0], "pt")).toBe("Tóquio");
    expect(searchPlaces("portugal", list, zones, 8, "pt").map((c) => cityName(c, "pt"))).toContain("Lisboa");
    expect(searchPlaces("mexico", list, zones, 8, "es").map((c) => cityName(c, "es"))).toContain("Ciudad de México");
    expect(searchPlaces("chatham", list, zones)[0]).toMatchObject({ tz: "Pacific/Chatham", name: "Chatham" });
    expect(searchPlaces("cordoba", list, zones)[0].tz).toBe("America/Argentina/Cordoba");
  });

  it("país pelo código ISO e nome salvo traduzido", () => {
    expect(countryName("BR", "en")).toBe("Brazil");
    expect(countryName("US", "pt")).toBe("Estados Unidos");
    expect(localizePlaceName("Nova York", "America/New_York", cities as City[], "en")).toBe("New York");
    expect(localizePlaceName("Minha casa", "America/New_York", cities as City[], "en")).toBe("Minha casa");
  });
});
