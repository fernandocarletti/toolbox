import { describe, expect, it } from "vitest";
import { blockSize, formatCidr, formatIp, netmask, parseCidr, parseIp, rangeToCidrs } from "./ipv4";
import { parseSize, plan, type Plan, type PlanInput } from "./plan";

describe("IPv4", () => {
  it("lê e escreve endereços", () => {
    expect(parseIp("10.0.0.1")).toBe(167772161);
    expect(formatIp(167772161)).toBe("10.0.0.1");
    expect(parseIp("255.255.255.255")).toBe(2 ** 32 - 1);
    for (const bad of ["10.0.0", "10.0.0.256", "10.0.0.01", "a.b.c.d", "10.0.0.1.2"]) expect(parseIp(bad)).toBeNull();
  });
  it("CIDR: alinha o início do bloco e diz se precisou", () => {
    expect(parseCidr("10.0.0.0/16")).toMatchObject({ ok: true, prefix: 16, aligned: true });
    const r = parseCidr("10.0.1.7/16");
    expect(r.ok && formatCidr(r)).toBe("10.0.0.0/16");
    expect(r).toMatchObject({ aligned: false });
    expect(parseCidr("10.0.0.0/33")).toMatchObject({ ok: false, error: "prefix" });
    expect(parseCidr("10.0.0.0")).toMatchObject({ ok: false, error: "format" });
    expect(netmask(20)).toBe("255.255.240.0");
  });
  it("faixa em blocos CIDR", () => {
    const s = parseIp("10.0.4.0")!;
    const e = parseIp("10.0.64.0")!;
    expect(rangeToCidrs(s, e).map(formatCidr)).toEqual(["10.0.4.0/22", "10.0.8.0/21", "10.0.16.0/20", "10.0.32.0/19"]);
  });
});

describe("tamanho da sub-rede", () => {
  it("prefixo ou hosts (com os reservados do provedor)", () => {
    expect(parseSize("/24", "aws")).toEqual({ prefix: 24 });
    expect(parseSize("251", "aws")).toEqual({ prefix: 24, hosts: 251 }); // 256 − 5
    expect(parseSize("252", "aws")).toEqual({ prefix: 23, hosts: 252 });
    expect(parseSize("254", "generic")).toEqual({ prefix: 24, hosts: 254 }); // 256 − 2
    expect(parseSize("252", "gcp")).toEqual({ prefix: 24, hosts: 252 }); // 256 − 4
    expect(parseSize("abc", "aws")).toBeNull();
    expect(parseSize("0", "aws")).toBeNull();
  });
});

const base: PlanInput = {
  cidr: "10.0.0.0/16",
  azs: 3,
  provider: "aws",
  growth: true,
  tiers: [
    { name: "public", size: "/24" },
    { name: "private", size: "/20" },
    { name: "database", size: "/24" },
  ],
};
const ok = (p: ReturnType<typeof plan>): Plan => {
  if (!p.ok) throw new Error(JSON.stringify(p.error));
  return p;
};
const cidrs = (p: Plan, tier: number) => p.tiers.find((t) => t.tier === tier)!.subnets.map((s) => formatCidr(s.cidr));

describe("plano", () => {
  it("AWS, 3 zonas, com espaço para crescer: blocos para 4 zonas, na ordem digitada", () => {
    const p = ok(plan(base));
    expect(cidrs(p, 0)).toEqual(["10.0.0.0/24", "10.0.1.0/24", "10.0.2.0/24"]);
    expect(formatCidr(p.tiers[0].block)).toBe("10.0.0.0/22");
    expect(formatCidr(p.tiers[0].spare[0])).toBe("10.0.3.0/24"); // vaga da 4ª zona
    // a privada (/20 × 4 = /18) se alinha em 10.0.64.0
    expect(cidrs(p, 1)).toEqual(["10.0.64.0/20", "10.0.80.0/20", "10.0.96.0/20"]);
    expect(cidrs(p, 2)).toEqual(["10.0.128.0/24", "10.0.129.0/24", "10.0.130.0/24"]);
    expect(p.free.map(formatCidr)).toEqual(["10.0.4.0/22", "10.0.8.0/21", "10.0.16.0/20", "10.0.32.0/19", "10.0.132.0/22", "10.0.136.0/21", "10.0.144.0/20", "10.0.160.0/19", "10.0.192.0/18"]);
    expect(p.reordered).toBe(false);
  });
  it("reservados da AWS: 4 no começo e 1 no fim", () => {
    const s = ok(plan(base)).tiers[0].subnets[0];
    expect(formatIp(s.first)).toBe("10.0.0.4");
    expect(formatIp(s.last)).toBe("10.0.0.254");
    expect(s.usable).toBe(251);
  });
  it("GCP: rede e gateway no começo, penúltimo e último no fim", () => {
    const s = ok(plan({ ...base, provider: "gcp" })).tiers[0].subnets[0];
    expect(formatIp(s.first)).toBe("10.0.0.2");
    expect(formatIp(s.last)).toBe("10.0.0.253");
    expect(s.usable).toBe(252);
  });
  it("sem crescimento: sub-redes seguidas, sem vagas", () => {
    const p = ok(plan({ ...base, growth: false }));
    expect(cidrs(p, 0)).toEqual(["10.0.0.0/24", "10.0.1.0/24", "10.0.2.0/24"]);
    expect(cidrs(p, 1)).toEqual(["10.0.16.0/20", "10.0.32.0/20", "10.0.48.0/20"]); // alinhada a /20
    expect(cidrs(p, 2)).toEqual(["10.0.64.0/24", "10.0.65.0/24", "10.0.66.0/24"]);
    expect(p.tiers.every((t) => t.spare.length === 0)).toBe(true);
  });
  it("nada se sobrepõe, tudo alinhado, e a soma fecha com a VPC", () => {
    for (const growth of [true, false])
      for (const azs of [1, 2, 3, 4, 5, 6]) {
        const p = plan({ ...base, azs, growth, tiers: [...base.tiers, { name: "monitoring", size: "/26" }] });
        if (!p.ok) continue;
        const all = p.tiers.flatMap((t) => [...t.subnets.map((s) => s.cidr), ...t.spare]).concat(p.free);
        const sorted = all.sort((a, b) => a.base - b.base);
        for (const c of sorted) expect(c.base % blockSize(c.prefix)).toBe(0);
        for (let i = 1; i < sorted.length; i++) expect(sorted[i].base).toBeGreaterThanOrEqual(sorted[i - 1].base + blockSize(sorted[i - 1].prefix));
        expect(p.used + p.spare + p.freeCount).toBe(blockSize(16));
      }
  });
  it("quando não cabe na ordem digitada, arruma da maior para a menor", () => {
    // /20 = 4096. Blocos (4 vagas): pública /26 → 256, privada /23 → 2048, banco /24 → 1024.
    // Na ordem: pública em 0, privada alinhada em 2048 (até o fim), banco não cabe.
    // Da maior para a menor: privada em 0, banco em 2048, pública em 3072.
    const tiers = [
      { name: "public", size: "/26" },
      { name: "private", size: "/23" },
      { name: "database", size: "/24" },
    ];
    const p = ok(plan({ ...base, cidr: "10.0.0.0/20", tiers }));
    expect(p.reordered).toBe(true);
    expect(cidrs(p, 1)).toEqual(["10.0.0.0/23", "10.0.2.0/23", "10.0.4.0/23"]);
    expect(cidrs(p, 2)).toEqual(["10.0.8.0/24", "10.0.9.0/24", "10.0.10.0/24"]);
    expect(cidrs(p, 0)).toEqual(["10.0.12.0/26", "10.0.12.64/26", "10.0.12.128/26"]);
    // com espaço de sobra, mantém a ordem digitada
    expect(ok(plan({ ...base, cidr: "10.0.0.0/19", tiers })).reordered).toBe(false);
  });
  it("erros: não cabe, tamanho inválido, menor/maior que o provedor aceita, CIDR inválido", () => {
    expect(plan({ ...base, cidr: "10.0.0.0/24" })).toMatchObject({ ok: false, error: { code: "noFit" } });
    expect(plan({ ...base, tiers: [{ name: "x", size: "/2a" }] })).toMatchObject({ ok: false, error: { code: "size", tier: 0 } });
    expect(plan({ ...base, tiers: [{ name: "x", size: "/29" }] })).toMatchObject({ ok: false, error: { code: "tooSmall", smallest: 28 } });
    expect(plan({ ...base, tiers: [{ name: "x", size: "/15" }] })).toMatchObject({ ok: false, error: { code: "tooLarge", largest: 16 } });
    expect(plan({ ...base, cidr: "10.0.0/16" })).toMatchObject({ ok: false, error: { code: "cidr", reason: "ip" } });
    expect(plan({ ...base, azs: 0 })).toMatchObject({ ok: false, error: { code: "azs" } });
  });
  it("CIDR fora do alinhamento é corrigido e avisado", () => {
    expect(ok(plan({ ...base, cidr: "10.0.5.0/16" }))).toMatchObject({ normalized: true });
  });
});
