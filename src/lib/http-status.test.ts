import { describe, expect, it } from "vitest";
import { t } from "../i18n";
import "../i18n/http-status";
import { classOf, matches, STATUSES } from "./http-status";

const official = STATUSES.filter((s) => !s.unofficial).map((s) => s.code);

describe("lista", () => {
  it("todos os códigos do registro da IANA (09/12/2026; o 104 é temporário, até 13/11/2027)", () => {
    expect(official).toEqual([
      100, 101, 102, 103, 104, 200, 201, 202, 203, 204, 205, 206, 207, 208, 226, 300, 301, 302, 303, 304, 305, 306, 307, 308, 400, 401, 402, 403, 404, 405, 406, 407,
      408, 409, 410, 411, 412, 413, 414, 415, 416, 417, 418, 421, 422, 423, 424, 425, 426, 428, 429, 431, 451, 500, 501, 502, 503, 504, 505, 506, 507, 508, 510, 511,
    ]);
  });
  it("o 104 vem marcado como temporário", () => {
    expect(STATUSES.filter((s) => s.temporary).map((s) => s.code)).toEqual([104]);
  });
  it("em ordem, sem repetir", () => {
    const codes = STATUSES.map((s) => s.code);
    expect(codes).toEqual([...codes].sort((a, b) => a - b));
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("cacheáveis por padrão: a lista do RFC 9110 §15.1", () => {
    expect(STATUSES.filter((s) => s.cacheable).map((s) => s.code)).toEqual([200, 203, 204, 206, 300, 301, 308, 404, 405, 410, 414, 501]);
  });
  it("cada código tem descrição nos três idiomas", () => {
    for (const s of STATUSES) for (const l of ["en", "pt", "es"] as const) expect(t(`hs.${s.code}`, undefined, l), `${l} ${s.code}`).not.toBe(`hs.${s.code}`);
  });
});

describe("busca", () => {
  const s404 = STATUSES.find((s) => s.code === 404)!;
  const s504 = STATUSES.find((s) => s.code === 504)!;
  it("por número, prefixo e classe", () => {
    expect(matches(s404, "", "404")).toBe(true);
    expect(matches(s404, "", "40")).toBe(true);
    expect(matches(s404, "", "41")).toBe(false);
    expect(matches(s504, "", "5xx")).toBe(true);
    expect(classOf(504)).toBe(5);
  });
  it("por palavras, sem acento, todas precisam aparecer", () => {
    expect(matches(s504, "Um proxy ou gateway desistiu de esperar", "gateway timeout")).toBe(true);
    expect(matches(s504, "Um proxy ou gateway desistiu de esperar", "GATEWAY esperar")).toBe(true);
    expect(matches(s404, "Não há nada nesta URL", "nao ha")).toBe(true);
    expect(matches(s404, "Não há nada nesta URL", "gateway")).toBe(false);
  });
});
