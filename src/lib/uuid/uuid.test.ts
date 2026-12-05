import { describe, expect, it } from "vitest";
import { format, generate, inspect, nameBased, NAMESPACES, parse, toString, v1From, v6From, v7, v7Batch, type Rand } from "./uuid";

const bytes = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
/** "Aleatoriedade" fixa, para os testes darem sempre o mesmo resultado. */
const seq: Rand = (() => {
  let i = 0;
  return (n) => new Uint8Array(Array.from({ length: n }, () => (i = (i * 37 + 11) % 256)));
})();

describe("vetores do RFC 9562 (apêndice A)", () => {
  // A.1/A.5: terça 22/02/2022 14:22:22 −05:00, sequência 0x33C8, nó 9F:6B:DE:CE:D8:46
  const time = 0x1ec9414c232ab00n;
  const node = bytes("9f6bdeced846");
  it("v1", () => expect(toString(v1From(time, 0x33c8, node))).toBe("c232ab00-9414-11ec-b3c8-9f6bdeced846"));
  it("v6 (mesmos campos, tempo em ordem)", () => expect(toString(v6From(time, 0x33c8, node))).toBe("1ec9414c-232a-6b00-b3c8-9f6bdeced846"));
  it("v3 (MD5, namespace DNS, www.example.com)", () => {
    expect(toString(nameBased(3, parse(NAMESPACES.dns)!, "www.example.com"))).toBe("5df41881-3aed-3515-88a7-2f4a814cf09e");
  });
  it("v5 (SHA-1, namespace DNS, www.example.com)", () => {
    expect(toString(nameBased(5, parse(NAMESPACES.dns)!, "www.example.com"))).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2");
  });
  it("v7 (A.6)", () => {
    const rnd = new Uint8Array([0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f]);
    expect(toString(v7(0x017f22e279b0, rnd))).toBe("017f22e2-79b0-7cc3-98c4-dc0c0c07398f");
  });
});

describe("leitura", () => {
  it("v1 e v6 devolvem o instante e o nó", () => {
    const at = Date.UTC(2022, 1, 22, 19, 22, 22);
    for (const u of ["C232AB00-9414-11EC-B3C8-9F6BDECED846", "1EC9414C-232A-6B00-B3C8-9F6BDECED846"]) {
      const i = inspect(parse(u)!);
      expect(i.variant).toBe("rfc");
      expect(i.timeMs).toBe(at);
      expect(i.clockSeq).toBe(0x33c8);
      expect(i.node).toBe("9f:6b:de:ce:d8:46");
      expect(i.nodeRandom).toBe(true); // 0x9f é ímpar: bit de multicast
    }
  });
  it("v7 devolve os milissegundos", () => {
    expect(inspect(parse("017f22e2-79b0-7cc3-98c4-dc0c0c07398f")!)).toMatchObject({ version: 7, timeMs: 0x017f22e279b0 });
  });
  it("nil, max e variantes", () => {
    expect(inspect(parse("00000000-0000-0000-0000-000000000000")!).nil).toBe(true);
    expect(inspect(parse("ffffffff-ffff-ffff-ffff-ffffffffffff")!).max).toBe(true);
    expect(inspect(parse("00000000-0000-4000-c000-000000000000")!).variant).toBe("microsoft");
  });
  it("aceita hífens, chaves, URN e maiúsculas; rejeita lixo", () => {
    const u = "2ed6657d-e927-568b-95e1-2665a8aea6a2";
    for (const t of [u, u.toUpperCase(), u.replace(/-/g, ""), `{${u}}`, `urn:uuid:${u}`]) expect(toString(parse(t)!)).toBe(u);
    expect(parse("2ed6657d-e927-568b-95e1")).toBeNull();
    expect(parse("not-a-uuid")).toBeNull();
  });
});

describe("geração", () => {
  it("versão e variante certas em todas as versões aleatórias e de tempo", () => {
    for (const v of ["1", "4", "6", "7", "8"] as const) {
      for (const u of generate({ version: v, count: 50, rand: seq })) {
        const i = inspect(u);
        expect(i.version, v).toBe(Number(v));
        expect(i.variant, v).toBe("rfc");
      }
    }
  });
  it("v7 em lote sai ordenado e com o instante pedido", () => {
    const now = Date.UTC(2026, 11, 5, 12);
    const list = v7Batch(1000, now, seq).map(toString);
    expect([...list].sort()).toEqual(list);
    expect(new Set(list).size).toBe(1000);
    expect(inspect(parse(list[0])!).timeMs).toBe(now);
  });
  it("v6 em lote sai ordenado; v1 não (o tempo fica embaralhado)", () => {
    const now = Date.UTC(2026, 11, 5, 12);
    const v6 = generate({ version: "6", count: 300, now, rand: seq }).map(toString);
    expect([...v6].sort()).toEqual(v6);
    expect(inspect(parse(v6[0])!).timeMs).toBe(now);
    expect(inspect(generate({ version: "1", count: 1, now, rand: seq })[0]).timeMs).toBe(now);
  });
  it("v3/v5 são determinísticos", () => {
    const a = generate({ version: "5", count: 1, namespace: parse(NAMESPACES.url)!, name: "https://example.com" });
    const b = generate({ version: "5", count: 5, namespace: parse(NAMESPACES.url)!, name: "https://example.com" });
    expect(b).toHaveLength(1);
    expect(toString(a[0])).toBe(toString(b[0]));
  });
  it("formatos", () => {
    const u = parse("2ed6657d-e927-568b-95e1-2665a8aea6a2")!;
    expect(format(u, { upper: true })).toBe("2ED6657D-E927-568B-95E1-2665A8AEA6A2");
    expect(format(u, { hyphens: false })).toBe("2ed6657de927568b95e12665a8aea6a2");
    expect(format(u, { braces: true })).toBe("{2ed6657d-e927-568b-95e1-2665a8aea6a2}");
    expect(format(u, { urn: true })).toBe("urn:uuid:2ed6657d-e927-568b-95e1-2665a8aea6a2");
  });
});
