import { describe, expect, it } from "vitest";
import { formatCidr, parseCidr, type Cidr } from "./ipv4";
import { plan } from "./plan";
import { applyNames, decode, depth, divide, encode, fromPlan, insert, join, joinCells, leaves, nameGroup, names, newTree, rename, tiersFromTree, MAX_LEAVES } from "./tree";

const root16 = (() => {
  const c = parseCidr("192.168.0.0/16");
  if (!c.ok) throw new Error();
  return { base: c.base, prefix: c.prefix } as Cidr;
})();
const list = (t: ReturnType<typeof newTree>) => leaves(t, root16).map((l) => formatCidr(l.cidr));

describe("dividir e juntar", () => {
  it("dividir troca um bloco pelas duas metades, em ordem de endereço", () => {
    const t = newTree();
    expect(divide(t, "", 16, 30)).toBe(true);
    expect(list(t)).toEqual(["192.168.0.0/17", "192.168.128.0/17"]);
    divide(t, "1", 16, 30);
    divide(t, "10", 16, 30);
    expect(list(t)).toEqual(["192.168.0.0/17", "192.168.128.0/19", "192.168.160.0/19", "192.168.192.0/18"]);
    expect(depth(t)).toBe(3);
  });
  it("não divide além do menor prefixo do provedor nem o que já está dividido", () => {
    const t = newTree();
    expect(divide(t, "", 28, 28)).toBe(false);
    divide(t, "", 16, 30);
    expect(divide(t, "", 16, 30)).toBe(false);
  });
  it("juntar desfaz tudo abaixo (e os nomes de baixo)", () => {
    const t = newTree();
    divide(t, "", 16, 30);
    divide(t, "0", 16, 30);
    rename(t, "00", "app");
    expect(join(t, "0")).toBe(true);
    expect(list(t)).toEqual(["192.168.0.0/17", "192.168.128.0/17"]);
    expect(names(t)).toEqual(["", ""]);
    expect(join(t, "1")).toBe(false); // folha
  });
  it("limite de blocos", () => {
    const t = newTree();
    const all = () => leaves(t, root16).map((l) => l.path);
    while (all().length < MAX_LEAVES) for (const p of all()) if (all().length < MAX_LEAVES) divide(t, p, 8, 30);
    expect(divide(t, all()[0], 8, 30)).toBe(false);
  });
});

describe("coluna de juntar", () => {
  it("cada nó dividido aparece na linha da sua primeira folha, cobrindo as folhas de baixo", () => {
    // o exemplo do davidc.net: /16 → /17s; a de baixo em /18s, a 1ª /18 inteira; a 2ª em /19s…
    const t = newTree();
    divide(t, "", 16, 30);
    divide(t, "0", 16, 30);
    divide(t, "01", 16, 30);
    const cells = joinCells(t, 16);
    expect(cells.length).toBe(4);
    expect(cells[0].map((c) => [c.prefix, c.rows])).toEqual([
      [17, 3],
      [16, 4],
    ]);
    expect(cells[1].map((c) => [c.prefix, c.rows])).toEqual([[18, 2]]);
    expect(cells[2]).toEqual([]);
    expect(cells[3]).toEqual([]);
  });
});

describe("link", () => {
  it("codifica e lê de volta a mesma árvore, com os nomes", () => {
    const t = newTree();
    divide(t, "", 16, 30);
    divide(t, "1", 16, 30);
    divide(t, "10", 16, 30);
    rename(t, "0", "app");
    rename(t, "11", "db");
    const s = encode(t);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = decode(s, 14)!;
    applyNames(back, names(t));
    expect(list(back)).toEqual(list(t));
    expect(names(back)).toEqual(["app", "", "", "db"]);
  });
  it("um bloco só, e lixo no link", () => {
    expect(encode(newTree())).toBe("AA");
    expect(decode("AA", 14)).toEqual({});
    expect(decode("!!", 14)).toBeNull();
    expect(decode("", 14)).toBeNull();
    const deep = newTree();
    divide(deep, "", 16, 30);
    divide(deep, "0", 16, 30);
    expect(decode(encode(deep), 1)).toBeNull(); // mais fundo que o permitido
  });
});

describe("do plano automático para a árvore", () => {
  it("cada sub-rede vira um bloco nomeado; o resto fica livre", () => {
    const p = plan({ cidr: "10.0.0.0/16", azs: 3, provider: "aws", growth: true, tiers: [{ name: "public", size: "/24" }, { name: "private", size: "/20" }] });
    if (!p.ok) throw new Error();
    const t = fromPlan(p, (az) => "abcd"[az]);
    const ls = leaves(t, p.vpc);
    const named = ls.filter((l) => l.name).map((l) => `${l.name} ${formatCidr(l.cidr)}`);
    expect(named).toEqual([
      "public-a 10.0.0.0/24",
      "public-b 10.0.1.0/24",
      "public-c 10.0.2.0/24",
      "public-d 10.0.3.0/24",
      "private-a 10.0.64.0/20",
      "private-b 10.0.80.0/20",
      "private-c 10.0.96.0/20",
      "private-d 10.0.112.0/20",
    ]);
    // sem buracos: as folhas cobrem a VPC inteira
    const total = ls.reduce((n, l) => n + 2 ** (32 - l.cidr.prefix), 0);
    expect(total).toBe(2 ** 16);
  });
  it("insert recusa bloco fora da raiz ou dentro de um bloco nomeado", () => {
    const t = newTree();
    const c = (s: string) => {
      const r = parseCidr(s);
      if (!r.ok) throw new Error();
      return { base: r.base, prefix: r.prefix };
    };
    expect(insert(t, root16, c("10.0.0.0/24"), "x")).toBe(false);
    expect(insert(t, root16, c("192.168.0.0/24"), "a")).toBe(true);
    expect(insert(t, root16, c("192.168.0.0/25"), "b")).toBe(false);
  });
});

describe("da tabela para as camadas", () => {
  const vpc = (() => {
    const c = parseCidr("10.0.0.0/16");
    if (!c.ok) throw new Error();
    return { base: c.base, prefix: c.prefix };
  })();
  const tiers = [
    { name: "public", size: "/24" },
    { name: "private", size: "4000" },
    { name: "database", size: "/24" },
  ];
  const auto = () => {
    const p = plan({ cidr: "10.0.0.0/16", azs: 3, provider: "aws", growth: true, tiers });
    if (!p.ok) throw new Error();
    return fromPlan(p, (az) => "abcd"[az]);
  };

  it("grupo do nome: tira o sufixo de zona", () => {
    expect(nameGroup("public-a")).toBe("public");
    expect(nameGroup("db-1-2")).toBe("db-1");
    expect(nameGroup(" monitoring ")).toBe("monitoring");
  });
  it("sem edições, devolve as mesmas camadas (e o tamanho digitado em hosts)", () => {
    const r = tiersFromTree(auto(), vpc, tiers, "aws");
    expect(r.map(({ name, size }) => ({ name, size }))).toEqual(tiers);
    expect(r.every((x) => !x.mixed && x.count === 4)).toBe(true); // 3 zonas + 1 vaga
  });
  it("bloco novo vira camada no fim; camada sem blocos sai; tamanhos diferentes avisam", () => {
    const t = auto();
    const ls = () => leaves(t, vpc);
    // um bloco livre (sem nome) dividido e nomeado "monitoring"
    const free = ls().find((l) => !l.name)!;
    divide(t, free.path, 16, 28);
    rename(t, free.path + "0", "monitoring");
    // banco some (nomes apagados)
    for (const l of ls()) if (l.name.startsWith("database")) rename(t, l.path, "");
    // uma pública dividida: tamanhos misturados
    divide(t, ls().find((l) => l.name === "public-d")!.path, 16, 28);
    rename(t, ls().find((l) => l.path.endsWith("0") && l.cidr.prefix === 25)!.path, "public-e");
    const r = tiersFromTree(t, vpc, tiers, "aws");
    expect(r.map((x) => x.name)).toEqual(["public", "private", "monitoring"]);
    expect(r[0]).toMatchObject({ size: "/24", mixed: true, count: 4 });
    expect(r[1]).toMatchObject({ size: "4000", mixed: false });
    expect(r[2]).toMatchObject({ size: `/${free.cidr.prefix + 1}`, count: 1 });
  });
});
