// IPv4 e CIDR: endereços como inteiros de 32 bits sem sinal (0 … 2^32 − 1). Sem DOM.

export const ADDRESS_SPACE = 2 ** 32;

/** "10.0.0.1" → 167772161; null se não for um IPv4 válido (4 octetos de 0 a 255, sem zeros à esquerda). */
export function parseIp(s: string): number | null {
  const parts = s.trim().split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

export function formatIp(n: number): string {
  return [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
}

/** Quantos endereços tem um bloco /prefix. */
export const blockSize = (prefix: number) => 2 ** (32 - prefix);

export interface Cidr {
  base: number;
  prefix: number;
}

export type CidrError = "format" | "ip" | "prefix";

/**
 * "10.0.0.0/16" → { base, prefix }. Um endereço dentro do bloco (10.0.1.0/16) é aceito e
 * vira o início do bloco; `aligned` diz se já estava alinhado.
 */
export function parseCidr(s: string): ({ ok: true; aligned: boolean } & Cidr) | { ok: false; error: CidrError } {
  const m = /^\s*([^/\s]+)\s*\/\s*(\d{1,2})\s*$/.exec(s);
  if (!m) return { ok: false, error: "format" };
  const ip = parseIp(m[1]);
  if (ip === null) return { ok: false, error: "ip" };
  const prefix = Number(m[2]);
  if (prefix > 32) return { ok: false, error: "prefix" };
  const size = blockSize(prefix);
  const base = Math.floor(ip / size) * size;
  return { ok: true, base, prefix, aligned: base === ip };
}

export const formatCidr = (c: Cidr) => `${formatIp(c.base)}/${c.prefix}`;

/** Máscara (255.255.255.0) de um prefixo. */
export const netmask = (prefix: number) => formatIp(ADDRESS_SPACE - blockSize(prefix));

/**
 * Faixa [start, end) em blocos CIDR alinhados e maiores possíveis, em ordem. Usado para
 * descrever o espaço livre (10.0.4.0 … 10.0.63.255 = /22 + /21 + /19 + …).
 */
export function rangeToCidrs(start: number, end: number): Cidr[] {
  const out: Cidr[] = [];
  let at = start;
  while (at < end) {
    let prefix = 32;
    // o maior bloco alinhado em `at` que ainda cabe até `end`
    while (prefix > 0) {
      const size = blockSize(prefix - 1);
      if (at % size !== 0 || at + size > end) break;
      prefix--;
    }
    out.push({ base: at, prefix });
    at += blockSize(prefix);
  }
  return out;
}
