import { describe, expect, it } from "vitest";
import { indices, indexBySlug, DEFAULT_INDEX } from "./indices";

describe("indices", () => {
  it("slugs e códigos SGS são únicos", () => {
    expect(new Set(indices.map((i) => i.slug)).size).toBe(indices.length);
    expect(new Set(indices.map((i) => JSON.stringify(i.source))).size).toBe(indices.length);
  });

  it("o padrão existe", () => {
    expect(indexBySlug(DEFAULT_INDEX)).toBeDefined();
  });

  it.each(indices.map((i) => [i.slug, i]))("%s tem todos os textos preenchidos", (_, i) => {
    for (const k of ["name", "fullName", "description", "measures", "coverage", "collection", "release"] as const) {
      expect(i[k].trim(), k).not.toBe("");
    }
    expect(i.uses.length).toBeGreaterThan(0);
    expect(i.url).toMatch(/^https:\/\//);
    // a descrição curta cabe numa linha da lista de escolha
    expect(i.description.length).toBeLessThanOrEqual(45);
  });
});
