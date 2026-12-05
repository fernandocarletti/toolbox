import { describe, expect, it } from "vitest";
import { LOCALES, t, tList } from "../i18n";
import "../i18n/indices";
import { indices, indexBySlug, DEFAULT_INDEX } from "./indices";

describe("indices", () => {
  it("slugs e códigos SGS são únicos", () => {
    expect(new Set(indices.map((i) => i.slug)).size).toBe(indices.length);
    expect(new Set(indices.map((i) => JSON.stringify(i.source))).size).toBe(indices.length);
  });

  it("o padrão existe", () => {
    expect(indexBySlug(DEFAULT_INDEX)).toBeDefined();
  });

  it.each(indices.map((i) => [i.slug, i]))("%s tem todos os textos nos três idiomas", (_, i) => {
    for (const l of LOCALES) {
      for (const k of ["description", "measures", "coverage", "collection", "release", "uses"]) {
        const key = `idx.${i.slug}.${k}`;
        expect(t(key, undefined, l), `${l} ${key}`).not.toBe(key);
      }
      // a descrição curta cabe numa linha da lista de escolha
      expect(t(`idx.${i.slug}.description`, undefined, l).length, `${l} ${i.slug}`).toBeLessThanOrEqual(48);
      expect(tList(`idx.${i.slug}.uses`, l).length).toBeGreaterThan(0);
    }
    expect(i.fullName.trim()).not.toBe("");
    expect(i.url).toMatch(/^https:\/\//);
  });
});
