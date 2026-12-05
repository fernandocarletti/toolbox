import { describe, expect, it } from "vitest";
import { layout, linkPath, spreadLabels } from "./sankey";

const groups = [
  { id: "a", leaves: [{ id: "a1", value: 60 }, { id: "a2", value: 20 }, { id: "a3", value: 0 }] },
  { id: "b", leaves: [{ id: "b1", value: 20 }] },
];

describe("layout", () => {
  const L = layout(groups, { width: 500, height: 200, nodeWidth: 10, gap: 5, groupGap: 15 });
  it("omite folhas zeradas e usa a mesma escala em todas as colunas", () => {
    expect(L.leaves.map((l) => l.id)).toEqual(["a1", "a2", "b1"]);
    // 200 − 5 (entre a1 e a2) − 15 (entre grupos) = 180 para 100 de valor
    expect(L.root.h).toBeCloseTo(180);
    expect(L.groups[0].h).toBeCloseTo(144);
    expect(L.leaves[0].h).toBeCloseTo(108);
  });
  it("folhas ocupam a altura toda, com os espaços", () => {
    const last = L.leaves[L.leaves.length - 1];
    expect(L.leaves[0].y).toBe(0);
    expect(last.y + last.h).toBeCloseTo(200);
    expect(L.leaves[1].y).toBeCloseTo(108 + 5);
    expect(L.leaves[2].y).toBeCloseTo(108 + 5 + 36 + 15);
  });
  it("ligações saem coladas umas nas outras e chegam no nó inteiro", () => {
    const fromRoot = L.links.filter((l) => l.x0 === 10);
    expect(fromRoot[0].y0a).toBeCloseTo(L.root.y);
    expect(fromRoot[1].y0a).toBeCloseTo(fromRoot[0].y0b);
    expect(fromRoot[1].y0b).toBeCloseTo(L.root.y + L.root.h);
    const toB1 = L.links.find((l) => l.to === "b1")!;
    expect(toB1.y1a).toBeCloseTo(L.leaves[2].y);
    expect(toB1.y1b - toB1.y1a).toBeCloseTo(L.leaves[2].h);
    expect(toB1.y0b - toB1.y0a).toBeCloseTo(L.groups[1].h);
  });
  it("caminho fechado", () => {
    expect(linkPath(L.links[0])).toMatch(/^M[\d.]+,[\d.]+ C.* Z$/);
  });
});

describe("spreadLabels", () => {
  it("afasta rótulos próximos e respeita os limites", () => {
    expect(spreadLabels([10, 12, 100], 20, 0, 200)).toEqual([10, 30, 100]);
    expect(spreadLabels([180, 190, 195], 20, 0, 200)).toEqual([160, 180, 200]);
    expect(spreadLabels([-5], 20, 8, 200)).toEqual([8]);
  });
});
