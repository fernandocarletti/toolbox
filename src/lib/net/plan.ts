// Planejador de sub-redes: uma VPC (ou rede), N zonas de disponibilidade e camadas
// (pública, privada, banco, monitoramento…). Cada camada ganha um bloco contíguo com uma
// sub-rede por zona, alinhada ao próprio tamanho; nada se sobrepõe. Sem DOM, sem texto.
//
// Endereços reservados por sub-rede, por provedor:
// - AWS: os 4 primeiros (rede, roteador da VPC, DNS, reservado) e o último → 5; sub-redes de /16 a /28.
// - Azure: os 4 primeiros (rede, gateway, 2 de DNS) e o último → 5; a menor é /29.
// - GCP: rede, gateway, o penúltimo e o último → 4; a menor é /29. Sub-redes são regionais.
// - Genérico: rede e broadcast → 2; a menor é /30.
//
// "Espaço para crescer": cada camada reserva vagas para a próxima potência de 2 de zonas
// (3 zonas → 4 vagas), para dar para acrescentar uma zona sem renumerar nada.
import { blockSize, formatCidr, formatIp, parseCidr, rangeToCidrs, type Cidr, type CidrError } from "./ipv4";

export type Provider = "aws" | "azure" | "gcp" | "generic";
export const PROVIDERS: Provider[] = ["aws", "azure", "gcp", "generic"];

export const PROVIDER_RULES: Record<Provider, { reserved: number; headReserved: number; tailReserved: number; smallest: number; largest: number }> = {
  aws: { reserved: 5, headReserved: 4, tailReserved: 1, smallest: 28, largest: 16 },
  azure: { reserved: 5, headReserved: 4, tailReserved: 1, smallest: 29, largest: 8 },
  gcp: { reserved: 4, headReserved: 2, tailReserved: 2, smallest: 29, largest: 8 },
  generic: { reserved: 2, headReserved: 1, tailReserved: 1, smallest: 30, largest: 1 },
};

export interface TierInput {
  name: string;
  /** "/24" (prefixo) ou "200" (hosts necessários). */
  size: string;
}

export interface PlanInput {
  cidr: string;
  azs: number;
  tiers: TierInput[];
  provider: Provider;
  growth: boolean;
}

export interface Subnet {
  tier: number;
  name: string;
  /** Zona: 0 = a (ou 1 no Azure). */
  az: number;
  cidr: Cidr;
  /** Primeiro e último endereços que dá para usar (sem os reservados). */
  first: number;
  last: number;
  usable: number;
}

export interface TierBlock {
  tier: number;
  name: string;
  /** Bloco da camada (com as vagas de crescimento, se houver). */
  block: Cidr;
  /** Tamanho de cada sub-rede da camada. */
  prefix: number;
  /** Hosts pedidos, quando o tamanho veio como número de hosts. */
  hosts?: number;
  subnets: Subnet[];
  /** Vagas reservadas para crescer (zonas a mais), já dentro do bloco. */
  spare: Cidr[];
}

export type PlanError =
  | { code: "cidr"; reason: CidrError }
  | { code: "azs" }
  | { code: "noTiers" }
  | { code: "size"; tier: number }
  | { code: "tooSmall"; tier: number; smallest: number }
  | { code: "tooLarge"; tier: number; largest: number }
  | { code: "noFit"; tier: number; needs: number; free: number };

export interface Plan {
  ok: true;
  vpc: Cidr;
  /** O CIDR digitado não estava alinhado e foi corrigido para o início do bloco. */
  normalized: boolean;
  tiers: TierBlock[];
  /** Blocos livres, maiores possíveis, em ordem de endereço. */
  free: Cidr[];
  /** Endereços em sub-redes, nas vagas de crescimento e livres. */
  used: number;
  spare: number;
  freeCount: number;
  /** As camadas não couberam na ordem digitada e foram arrumadas da maior para a menor. */
  reordered: boolean;
}

/** "/24" → 24; "200" → menor prefixo com 200 hosts utilizáveis; null se inválido. */
export function parseSize(size: string, provider: Provider): { prefix: number; hosts?: number } | null {
  const s = size.trim();
  const m = /^\/(\d{1,2})$/.exec(s);
  if (m) {
    const p = Number(m[1]);
    return p >= 0 && p <= 32 ? { prefix: p } : null;
  }
  if (!/^\d+$/.test(s)) return null;
  const hosts = Number(s);
  if (!(hosts >= 1)) return null;
  const { reserved } = PROVIDER_RULES[provider];
  for (let p = 32; p >= 0; p--) if (blockSize(p) - reserved >= hosts) return { prefix: p, hosts };
  return null;
}

const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

export function plan(input: PlanInput): Plan | { ok: false; error: PlanError } {
  const vpc = parseCidr(input.cidr);
  if (!vpc.ok) return { ok: false, error: { code: "cidr", reason: vpc.error } };
  if (!Number.isInteger(input.azs) || input.azs < 1 || input.azs > 16) return { ok: false, error: { code: "azs" } };
  if (!input.tiers.length) return { ok: false, error: { code: "noTiers" } };
  const rules = PROVIDER_RULES[input.provider];

  // tamanho de cada camada
  const reqs: { tier: number; prefix: number; hosts?: number; size: number; align: number; slots: number }[] = [];
  for (const [i, t] of input.tiers.entries()) {
    const s = parseSize(t.size, input.provider);
    if (!s) return { ok: false, error: { code: "size", tier: i } };
    if (s.prefix > rules.smallest) return { ok: false, error: { code: "tooSmall", tier: i, smallest: rules.smallest } };
    if (s.prefix < rules.largest) return { ok: false, error: { code: "tooLarge", tier: i, largest: rules.largest } };
    const sub = blockSize(s.prefix);
    // com crescimento, o bloco da camada é uma potência de 2 (alinhado ao próprio tamanho);
    // sem, são N sub-redes seguidas, cada uma alinhada ao seu tamanho
    const slots = input.growth ? nextPow2(input.azs) : input.azs;
    const size = slots * sub;
    reqs.push({ tier: i, prefix: s.prefix, hosts: s.hosts, size, align: input.growth ? size : sub, slots });
  }

  const start = vpc.base;
  const end = vpc.base + blockSize(vpc.prefix);
  // 1º: na ordem digitada (mais fácil de ler; pode sobrar buraco entre camadas)
  // 2º: se não couber, da maior para a menor (encaixa sem buracos)
  const place = (order: typeof reqs) => {
    let at = start;
    const pos = new Map<number, number>();
    for (const r of order) {
      at = Math.ceil((at - start) / r.align) * r.align + start;
      if (at + r.size > end) return { ok: false as const, tier: r.tier, needs: r.size, free: Math.max(0, end - at) };
      pos.set(r.tier, at);
      at += r.size;
    }
    return { ok: true as const, pos };
  };
  let placed = place(reqs);
  let reordered = false;
  if (!placed.ok) {
    const sorted = [...reqs].sort((a, b) => b.align - a.align || a.tier - b.tier);
    const second = place(sorted);
    if (!second.ok) {
      const p = placed; // o erro da ordem digitada é o mais fácil de entender
      return { ok: false, error: { code: "noFit", tier: p.tier, needs: p.needs, free: p.free } };
    }
    placed = second;
    reordered = true;
  }

  const tiers: TierBlock[] = reqs.map((r) => {
    const at = placed.pos.get(r.tier)!;
    const sub = blockSize(r.prefix);
    const subnets: Subnet[] = Array.from({ length: input.azs }, (_, az) => {
      const base = at + az * sub;
      return {
        tier: r.tier,
        name: input.tiers[r.tier].name.trim(),
        az,
        cidr: { base, prefix: r.prefix },
        first: base + rules.headReserved,
        last: base + sub - 1 - rules.tailReserved,
        usable: Math.max(0, sub - rules.reserved),
      };
    });
    const spare = Array.from({ length: r.slots - input.azs }, (_, k) => ({ base: at + (input.azs + k) * sub, prefix: r.prefix }));
    const block = input.growth ? { base: at, prefix: 32 - Math.log2(r.size) } : { base: at, prefix: r.prefix };
    return { tier: r.tier, name: input.tiers[r.tier].name.trim(), block, prefix: r.prefix, hosts: r.hosts, subnets, spare };
  });

  // espaço livre: o que ficou fora dos blocos das camadas
  const taken = reqs.map((r) => [placed.pos.get(r.tier)!, placed.pos.get(r.tier)! + r.size] as const).sort((a, b) => a[0] - b[0]);
  const free: Cidr[] = [];
  let at = start;
  for (const [a, b] of taken) {
    if (a > at) free.push(...rangeToCidrs(at, a));
    at = Math.max(at, b);
  }
  if (at < end) free.push(...rangeToCidrs(at, end));

  const used = tiers.reduce((n, t) => n + t.subnets.length * blockSize(t.prefix), 0);
  const spare = tiers.reduce((n, t) => n + t.spare.length * blockSize(t.prefix), 0);
  const freeCount = free.reduce((n, c) => n + blockSize(c.prefix), 0);
  return { ok: true, vpc: { base: vpc.base, prefix: vpc.prefix }, normalized: !vpc.aligned, tiers, free, used, spare, freeCount, reordered };
}

/** Rótulo da zona: a, b, c… (Azure numera: 1, 2, 3). */
export const azLabel = (az: number, provider: Provider) => (provider === "azure" ? String(az + 1) : String.fromCharCode(97 + az));

export { formatCidr, formatIp };
