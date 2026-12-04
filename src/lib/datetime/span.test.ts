import { describe, expect, it } from "vitest";
import { parseYMD } from "./calendar";
import { addSpan, offsetChanges, parseHM, spanBetween, type DateTime } from "./span";

const dt = (s: string): DateTime => {
  const [d, t] = s.split(" ");
  const hm = parseHM(t ?? "00:00")!;
  return { date: parseYMD(d)!, ...hm };
};
const SP = "America/Sao_Paulo";
const NY = "America/New_York";
const show = (x: DateTime) =>
  `${x.date.y}-${String(x.date.m).padStart(2, "0")}-${String(x.date.d).padStart(2, "0")} ${String(x.hour).padStart(2, "0")}:${String(x.minute).padStart(2, "0")}`;

describe("spanBetween", () => {
  it("dias, horas e minutos", () => {
    expect(spanBetween(dt("2026-12-04 19:30"), dt("2026-12-06 22:45"), SP)).toMatchObject({
      sign: 1,
      years: 0,
      months: 0,
      days: 2,
      hours: 3,
      minutes: 15,
      totalMinutes: 2 * 1440 + 195,
      changes: [],
    });
  });

  it("hora antes da inicial no último dia", () => {
    expect(spanBetween(dt("2026-12-04 19:30"), dt("2026-12-06 08:00"), SP)).toMatchObject({ days: 1, hours: 12, minutes: 30 });
  });

  it("meses e anos junto com horas", () => {
    expect(spanBetween(dt("2025-10-01 08:00"), dt("2026-12-06 12:00"), SP)).toMatchObject({
      years: 1,
      months: 2,
      days: 5,
      hours: 4,
      minutes: 0,
    });
  });

  it("ordem invertida dá sinal negativo", () => {
    expect(spanBetween(dt("2026-12-06 22:45"), dt("2026-12-04 19:30"), SP)).toMatchObject({ sign: -1, days: 2, hours: 3, minutes: 15 });
  });

  it("noite em que o relógio adianta: 01:00 → 03:00 é 1 hora real", () => {
    const s = spanBetween(dt("2026-03-08 01:00"), dt("2026-03-08 03:00"), NY);
    expect(s).toMatchObject({ days: 0, hours: 1, minutes: 0, totalMinutes: 60 });
    expect(s.changes).toHaveLength(1);
    expect(s.changes[0].delta).toBe(60);
  });

  it("um dia de calendário com 23 e com 25 horas reais", () => {
    expect(spanBetween(dt("2026-03-07 12:00"), dt("2026-03-08 12:00"), NY)).toMatchObject({ days: 1, hours: 0, totalMinutes: 23 * 60 });
    expect(spanBetween(dt("2026-10-31 12:00"), dt("2026-11-01 12:00"), NY)).toMatchObject({ days: 1, hours: 0, totalMinutes: 25 * 60 });
  });

  it("São Paulo sem horário de verão desde 2019, com ele em 2018", () => {
    expect(spanBetween(dt("2026-01-01 00:00"), dt("2026-12-31 00:00"), SP).changes).toEqual([]);
    const old = spanBetween(dt("2018-11-03 12:00"), dt("2018-11-05 12:00"), SP);
    expect(old.changes).toHaveLength(1);
    expect(old.totalMinutes).toBe(47 * 60);
  });
});

describe("offsetChanges", () => {
  it("acha as duas trocas de Nova York em 2026, no minuto certo", () => {
    const ch = offsetChanges(Date.parse("2026-01-01T00:00:00Z"), Date.parse("2027-01-01T00:00:00Z"), NY);
    expect(ch.map((c) => [new Date(c.at).toISOString(), c.delta])).toEqual([
      ["2026-03-08T07:00:00.000Z", 60],
      ["2026-11-01T06:00:00.000Z", -60],
    ]);
  });
});

describe("addSpan", () => {
  it("horas e minutos são tempo real", () => {
    expect(show(addSpan(dt("2026-12-04 19:30"), 36, "h", SP, "national").result)).toBe("2026-12-06 07:30");
    expect(show(addSpan(dt("2026-12-04 19:30"), -90, "min", SP, "national").result)).toBe("2026-12-04 18:00");
    // 24 h depois de sábado 12:00 em NY, atravessando a troca: domingo 13:00
    expect(show(addSpan(dt("2026-03-07 12:00"), 24, "h", NY, "national").result)).toBe("2026-03-08 13:00");
  });

  it("dias mantêm o horário de parede, mesmo na troca", () => {
    const r = addSpan(dt("2026-03-07 12:00"), 1, "d", NY, "national");
    expect(show(r.result)).toBe("2026-03-08 12:00");
    expect(r.changes).toHaveLength(1);
  });

  it("horário que não existe é empurrado para frente", () => {
    const r = addSpan(dt("2026-03-07 02:30"), 1, "d", NY, "national");
    expect(show(r.result)).toBe("2026-03-08 03:30");
    expect(r.shifted).toBe(true);
  });

  it("dias úteis com hora", () => {
    expect(show(addSpan(dt("2026-12-24 14:00"), 1, "bd", SP, "national").result)).toBe("2026-12-28 14:00");
  });

  it("parseHM", () => {
    expect(parseHM("9:05")).toEqual({ hour: 9, minute: 5 });
    expect(parseHM("24:00")).toBeNull();
    expect(parseHM("12:60")).toBeNull();
  });
});
