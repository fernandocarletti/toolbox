import { describe, expect, it } from "vitest";
import { convertLine, formatsFor, isoWeek, parseInstant, relative } from "./timestamp";

const SP = "America/Sao_Paulo";
const NOW = Date.parse("2026-12-04T22:30:00Z"); // 19:30 em São Paulo
const ok = (s: string, tz = SP) => {
  const r = parseInstant(s, tz, NOW);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("parseInstant", () => {
  it.each([
    ["1733340600", "unix-s", 1733340600000],
    ["1733340600.5", "unix-s", 1733340600500],
    ["1733340600000", "unix-ms", 1733340600000],
    ["1733340600000000", "unix-us", 1733340600000],
    ["1733340600000000000", "unix-ns", 1733340600000],
    ["0", "unix-s", 0],
    ["-86400", "unix-s", -86400000],
  ])("%s → %s", (s, kind, ms) => {
    expect(ok(s)).toMatchObject({ kind, epochMs: ms, usedZone: false });
  });

  it("ISO com fuso no texto ignora o fuso escolhido", () => {
    expect(ok("2026-12-04T19:30:00-03:00", "Asia/Tokyo").epochMs).toBe(NOW);
    expect(ok("2026-12-04T22:30:00Z").epochMs).toBe(NOW);
    expect(ok("2026-12-04 22:30:00.250+00:00").epochMs).toBe(NOW + 250);
    expect(ok("2026-12-04T19:30-0300").epochMs).toBe(NOW);
  });

  it("sem fuso no texto, usa o escolhido", () => {
    expect(ok("2026-12-04T19:30")).toMatchObject({ epochMs: NOW, usedZone: true });
    expect(ok("2026-12-04 22:30", "UTC").epochMs).toBe(NOW);
    expect(ok("04/12/2026 19:30")).toMatchObject({ epochMs: NOW, kind: "br", usedZone: true });
    expect(ok("4/12/2026 19h30").epochMs).toBe(NOW);
    expect(ok("2026-12-04").epochMs).toBe(Date.parse("2026-12-04T03:00:00Z"));
  });

  it("datas em inglês com fuso", () => {
    expect(ok("Fri, 04 Dec 2026 22:30:00 GMT")).toMatchObject({ epochMs: NOW, kind: "rfc" });
    expect(ok("Fri Dec 04 2026 19:30:00 GMT-0300 (Horário Padrão de Brasília)").epochMs).toBe(NOW);
  });

  it("agora", () => {
    expect(ok("agora")).toMatchObject({ epochMs: NOW, kind: "now" });
  });

  it("erros", () => {
    expect(parseInstant("31/02/2026", SP).ok).toBe(false);
    expect(parseInstant("2026-13-01", SP).ok).toBe(false);
    expect(parseInstant("ontem", SP).ok).toBe(false);
    expect(parseInstant("123456789012345678901", SP).ok).toBe(false);
    expect(parseInstant("Dec 4 2026", SP).ok).toBe(false); // em inglês sem fuso: ambíguo
  });
});

describe("saída", () => {
  it("formatos", () => {
    const rows = Object.fromEntries(formatsFor(NOW, SP, NOW).map((r) => [r.key, r.value]));
    expect(rows["unix-s"]).toBe("1796423400");
    expect(rows["iso-zone"]).toBe("2026-12-04T19:30:00-03:00");
    expect(rows["iso-utc"]).toBe("2026-12-04T22:30:00.000Z");
    expect(rows["long-zone"]).toMatch(/sexta-feira, 4 de dezembro de 2026/);
    expect(rows.week).toBe("2026-W49, dia 338 do ano");
    expect(rows.relative).toBe("agora");
  });

  it.each([
    [2026, 1, 1, 2026, 1],
    [2027, 1, 1, 2026, 53],
    [2024, 12, 30, 2025, 1],
    [2026, 12, 4, 2026, 49],
  ])("semana ISO de %s-%s-%s = %s-W%s", (y, m, d, wy, w) => {
    expect(isoWeek(y, m, d)).toEqual({ year: wy, week: w });
  });

  it("relativo", () => {
    expect(relative(NOW - 3 * 86400_000, NOW)).toBe("há 3 dias");
    expect(relative(NOW + 2 * 3600_000, NOW)).toBe("em 2 horas");
    expect(relative(NOW - 86400_000, NOW)).toBe("ontem");
  });

  it("modo lista", () => {
    expect(convertLine("1796423400", SP, NOW)).toBe("2026-12-04T19:30:00-03:00");
    expect(convertLine("", SP, NOW)).toBe("");
    expect(convertLine("xyz", SP, NOW)).toMatch(/^⚠/);
  });
});
