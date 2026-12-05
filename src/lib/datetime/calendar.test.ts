import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  addMonths,
  businessDaysBetween,
  calendarDiff,
  easter,
  formatYMD,
  holidaysBetween,
  holidaysOf,
  parseYMD,
  weekday,
  ymd,
} from "./calendar";
import { formatOffset, isoOffset, offsetMinutes, wallAt, wallToEpoch } from "./tz";

const d = (s: string) => parseYMD(s)!;
const f = formatYMD;

describe("calendário", () => {
  it("parseYMD valida o dia do mês", () => {
    expect(parseYMD("2024-02-29")).toEqual(ymd(2024, 2, 29));
    expect(parseYMD("2023-02-29")).toBeNull();
    expect(parseYMD("2026-13-01")).toBeNull();
  });

  it("dia da semana", () => {
    expect(weekday(d("2026-12-04"))).toBe(5); // sexta
    expect(weekday(d("1970-01-01"))).toBe(4); // quinta
    expect(weekday(d("1900-01-01"))).toBe(1); // segunda
  });

  it("addMonths limita ao fim do mês", () => {
    expect(f(addMonths(d("2024-01-31"), 1))).toBe("2024-02-29");
    expect(f(addMonths(d("2023-01-31"), 1))).toBe("2023-02-28");
    expect(f(addMonths(d("2026-03-15"), -3))).toBe("2025-12-15");
  });

  it.each([
    ["2024-01-31", "2024-03-01", 1, 0, 1, 1, 30],
    ["2024-01-31", "2024-02-29", 1, 0, 1, 0, 29],
    ["2000-02-29", "2026-12-04", 1, 26, 9, 5, 9775],
    ["2026-12-04", "2026-12-04", 1, 0, 0, 0, 0],
    ["2026-12-04", "2025-12-04", -1, 1, 0, 0, 365],
  ])("%s → %s", (a, b, sign, years, months, days, total) => {
    expect(calendarDiff(d(a), d(b))).toEqual({ sign, years, months, days, totalDays: total });
  });
});

describe("feriados", () => {
  it.each([
    [2024, "2024-03-31"],
    [2025, "2025-04-20"],
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2000, "2000-04-23"],
  ])("Páscoa de %s", (y, s) => {
    expect(f(easter(y))).toBe(s);
  });

  it("2026: nacional e bancário", () => {
    const nat = holidaysOf(2026, "national").map((h) => f(h.date));
    expect(nat).toContain("2026-04-03"); // Sexta-feira Santa
    expect(nat).toContain("2026-11-20"); // Consciência Negra (desde 2024)
    expect(nat).not.toContain("2026-02-16");
    const bank = holidaysOf(2026, "bank").map((h) => f(h.date));
    expect(bank).toEqual(expect.arrayContaining(["2026-02-16", "2026-02-17", "2026-06-04"]));
    expect(bank.length).toBe(nat.length + 3);
  });

  it("Consciência Negra só a partir de 2024", () => {
    expect(holidaysOf(2023, "national").some((h) => h.id === "br.blackConsciousness")).toBe(false);
  });

  it("dias úteis: não conta o dia inicial, pula fim de semana e feriado", () => {
    expect(f(addBusinessDays(d("2026-12-04"), 5, "national"))).toBe("2026-12-11");
    expect(f(addBusinessDays(d("2026-12-24"), 1, "national"))).toBe("2026-12-28"); // 25 é feriado
    expect(f(addBusinessDays(d("2026-02-13"), 1, "national"))).toBe("2026-02-16");
    expect(f(addBusinessDays(d("2026-02-13"), 1, "bank"))).toBe("2026-02-18"); // Carnaval
    expect(f(addBusinessDays(d("2026-12-11"), -5, "national"))).toBe("2026-12-04");
    expect(f(addBusinessDays(d("2026-12-05"), 0, "national"))).toBe("2026-12-05");
  });

  it("businessDaysBetween é o inverso de addBusinessDays", () => {
    for (const [a, n] of [["2026-01-01", 30], ["2026-11-13", 7], ["2025-12-20", 12]] as const) {
      for (const cal of ["weekdays", "national", "bank"] as const) {
        const b = addBusinessDays(d(a), n, cal);
        expect(businessDaysBetween(d(a), b, cal)).toBe(n);
        expect(businessDaysBetween(b, d(a), cal)).toBe(-n);
      }
    }
  });

  it("lista feriados no intervalo", () => {
    expect(holidaysBetween(d("2026-12-01"), d("2027-01-05"), "national").map((h) => h.id)).toEqual(["christmas", "br.newYear"]);
  });
});

describe("México e EUA", () => {
  const ids = (y: number, cal: Parameters<typeof holidaysOf>[1]) => holidaysOf(y, cal).map((h) => `${f(h.date)} ${h.id}${h.observed ? "*" : ""}`);

  it("México 2026 (LFT art. 74): segundas móveis", () => {
    expect(ids(2026, "mx")).toEqual([
      "2026-01-01 newYear",
      "2026-02-02 mx.constitution",
      "2026-03-16 mx.juarez",
      "2026-05-01 labour",
      "2026-09-16 mx.independence",
      "2026-11-16 mx.revolution",
      "2026-12-25 christmas",
    ]);
  });

  it("México: posse presidencial a cada 6 anos (1/out desde 2024, 1/dez antes)", () => {
    expect(ids(2024, "mx")).toContain("2024-10-01 mx.inauguration");
    expect(ids(2030, "mx")).toContain("2030-10-01 mx.inauguration");
    expect(ids(2018, "mx")).toContain("2018-12-01 mx.inauguration");
    expect(ids(2026, "mx").some((x) => x.includes("inauguration"))).toBe(false);
  });

  it("México: datas fixas antes de 2006", () => {
    expect(ids(2005, "mx")).toEqual(expect.arrayContaining(["2005-02-05 mx.constitution", "2005-03-21 mx.juarez", "2005-11-20 mx.revolution"]));
  });

  it("México bancário (CNBV) 2026: Semana Santa, Finados e Guadalupe", () => {
    expect(ids(2026, "mx-bank")).toEqual(
      expect.arrayContaining(["2026-04-02 holyThursday", "2026-04-03 goodFriday", "2026-11-02 mx.dayOfTheDead", "2026-12-12 mx.guadalupe"]),
    );
    expect(ids(2026, "mx-bank")).toHaveLength(11);
  });

  it("EUA 2026 (OPM), com 4 de julho observado na sexta 3", () => {
    expect(ids(2026, "us")).toEqual([
      "2026-01-01 newYear",
      "2026-01-19 us.mlk",
      "2026-02-16 us.washington",
      "2026-05-25 us.memorial",
      "2026-06-19 us.juneteenth",
      "2026-07-03 us.independence*",
      "2026-09-07 us.labor",
      "2026-10-12 us.columbus",
      "2026-11-11 us.veterans",
      "2026-11-26 us.thanksgiving",
      "2026-12-25 christmas",
    ]);
  });

  it("EUA: 1/jan num sábado é observado em 31/dez do ano anterior", () => {
    // 1/jan/2022 caiu num sábado
    expect(ids(2021, "us")).toContain("2021-12-31 newYear*");
    expect(ids(2022, "us").some((x) => x.startsWith("2022-01-01"))).toBe(false);
  });

  it("dias úteis nos EUA pulam o feriado observado", () => {
    expect(f(addBusinessDays(d("2026-07-02"), 1, "us"))).toBe("2026-07-06");
  });
});

describe("fusos", () => {
  const at = (iso: string) => Date.parse(iso);

  it("offset com e sem horário de verão", () => {
    expect(offsetMinutes(at("2026-07-01T12:00:00Z"), "America/Sao_Paulo")).toBe(-180);
    expect(offsetMinutes(at("2026-07-01T12:00:00Z"), "America/New_York")).toBe(-240);
    expect(offsetMinutes(at("2026-01-15T12:00:00Z"), "America/New_York")).toBe(-300);
    expect(offsetMinutes(at("2026-01-15T12:00:00Z"), "Asia/Kolkata")).toBe(330);
    expect(offsetMinutes(at("2018-12-01T12:00:00Z"), "America/Sao_Paulo")).toBe(-120); // horário de verão antigo
  });

  it("wallAt", () => {
    expect(wallAt(at("2026-12-04T22:30:15Z"), "America/Sao_Paulo")).toEqual({ year: 2026, month: 12, day: 4, hour: 19, minute: 30, second: 15 });
  });

  it("wallToEpoch: normal, hora repetida e hora que não existe", () => {
    const w = (y: number, mo: number, da: number, h: number, mi = 0) => ({ year: y, month: mo, day: da, hour: h, minute: mi, second: 0 });
    expect(wallToEpoch(w(2026, 12, 4, 19, 30), "America/Sao_Paulo")).toBe(at("2026-12-04T22:30:00Z"));
    // Nova York, 1/nov/2026: 01:30 acontece duas vezes → a primeira (EDT, -4)
    expect(wallToEpoch(w(2026, 11, 1, 1, 30), "America/New_York")).toBe(at("2026-11-01T05:30:00Z"));
    // Nova York, 8/mar/2026: 02:30 não existe → 03:30 EDT
    expect(wallToEpoch(w(2026, 3, 8, 2, 30), "America/New_York")).toBe(at("2026-03-08T07:30:00Z"));
    // São Paulo, 4/nov/2018: 00:30 não existia (saltou para 01:00)
    expect(wallToEpoch(w(2018, 11, 4, 0, 30), "America/Sao_Paulo")).toBe(at("2018-11-04T03:30:00Z"));
  });

  it("formatação do offset", () => {
    expect(formatOffset(-180)).toBe("UTC−03:00");
    expect(formatOffset(330)).toBe("UTC+05:30");
    expect(isoOffset(-180)).toBe("-03:00");
    expect(isoOffset(0)).toBe("Z");
  });
});
