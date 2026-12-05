// UUIDs (RFC 9562): gerar todas as versões, ler e formatar. Sem DOM, sem texto.
// Aleatoriedade injetável (`rand`) para os testes; na página, crypto.getRandomValues.
//
// Versões:
//   1  tempo (100 ns desde 15/10/1582, em ordem trocada) + sequência + nó (aqui aleatório,
//      com o bit de multicast ligado, porque o navegador não dá o MAC)
//   3  MD5 de namespace + nome (determinístico)
//   4  aleatório (122 bits)
//   5  SHA-1 de namespace + nome (determinístico)
//   6  o mesmo conteúdo do v1, com o tempo em ordem (ordenável)
//   7  milissegundos Unix + aleatório (ordenável; o recomendado para chaves de banco)
//   8  formato livre (só versão e variante fixas); aqui, aleatório
//   nil / max  todos os bits 0 / 1

import { md5, sha1 } from "@noble/hashes/legacy.js";

export type Version = "1" | "3" | "4" | "5" | "6" | "7" | "8" | "nil" | "max";
export const VERSIONS: Version[] = ["4", "7", "1", "6", "3", "5", "8", "nil", "max"];
export type Rand = (n: number) => Uint8Array;

export const cryptoRand: Rand = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Namespaces do RFC 9562 (seção 6.6). */
export const NAMESPACES = {
  dns: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  url: "6ba7b811-9dad-11d1-80b4-00c04fd430c8",
  oid: "6ba7b812-9dad-11d1-80b4-00c04fd430c8",
  x500: "6ba7b814-9dad-11d1-80b4-00c04fd430c8",
} as const;

// ------------------------------------------------------------------ bytes ⇄ texto

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function toString(b: Uint8Array): string {
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Aceita com ou sem hífens, maiúsculas, chaves {…} e o prefixo urn:uuid:. */
export function parse(text: string): Uint8Array | null {
  const t = text
    .trim()
    .replace(/^urn:uuid:/i, "")
    .replace(/^\{(.*)\}$/, "$1");
  const h = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(t) ? t.replace(/-/g, "") : null;
  if (!h) return null;
  return new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
}

export interface Format {
  upper?: boolean;
  hyphens?: boolean;
  braces?: boolean;
  urn?: boolean;
}

export function format(b: Uint8Array, f: Format = {}): string {
  let s = f.hyphens === false ? hex(b) : toString(b);
  if (f.upper) s = s.toUpperCase();
  if (f.braces) s = `{${s}}`;
  if (f.urn) s = `urn:uuid:${s}`;
  return s;
}

// ------------------------------------------------------------------ versões

/** Grava versão (nibble alto do byte 6) e variante RFC (bits 10 no byte 8). */
function stamp(b: Uint8Array, version: number): Uint8Array {
  b[6] = (b[6] & 0x0f) | (version << 4);
  b[8] = (b[8] & 0x3f) | 0x80;
  return b;
}

export const v4 = (rand: Rand = cryptoRand) => stamp(rand(16), 4);
export const v8 = (rand: Rand = cryptoRand) => stamp(rand(16), 8);
export const nil = () => new Uint8Array(16);
export const max = () => new Uint8Array(16).fill(0xff);

/**
 * v7: 48 bits de milissegundos Unix, depois 12 bits (rand_a) e 62 bits (rand_b) aleatórios.
 * `rnd` tem 10 bytes: os 2 primeiros viram rand_a, os outros 8 viram rand_b.
 */
export function v7(ms: number, rnd: Uint8Array = cryptoRand(10)): Uint8Array {
  const b = new Uint8Array(16);
  let t = ms;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = rnd[0] & 0x0f;
  b[7] = rnd[1];
  b.set(rnd.subarray(2, 10), 8);
  return stamp(b, 7);
}

/**
 * Vários v7 em ordem: no mesmo milissegundo, o rand_a vira contador (RFC 9562, método 1),
 * então a lista sai ordenada mesmo gerada de uma vez.
 */
export function v7Batch(count: number, ms: number, rand: Rand = cryptoRand): Uint8Array[] {
  const out: Uint8Array[] = [];
  const first = rand(10);
  let counter = ((first[0] & 0x0f) << 8) | first[1];
  // começa na metade de baixo para ter folga antes de estourar os 12 bits
  counter &= 0x7ff;
  let t = ms;
  for (let i = 0; i < count; i++) {
    if (counter > 0xfff) {
      t++; // estourou os 12 bits: passa para o próximo milissegundo
      counter = 0;
    }
    const rnd = rand(10);
    rnd[0] = counter >> 8;
    rnd[1] = counter & 0xff;
    out.push(v7(t, rnd));
    counter++;
  }
  return out;
}

/** Intervalos de 100 ns entre 15/10/1582 (início do calendário gregoriano) e 01/01/1970. */
const GREGORIAN_OFFSET = 0x01b21dd213814000n;

/** Tempo do v1/v6 em intervalos de 100 ns desde 1582. */
export const gregorian = (ms: number, sub100ns = 0) => BigInt(ms) * 10000n + GREGORIAN_OFFSET + BigInt(sub100ns);

/** v1 a partir das partes: tempo (60 bits), sequência do relógio (14 bits) e nó (48 bits). */
export function v1From(time: bigint, clockSeq: number, node: Uint8Array): Uint8Array {
  const b = new Uint8Array(16);
  const low = Number(time & 0xffffffffn);
  const mid = Number((time >> 32n) & 0xffffn);
  const high = Number((time >> 48n) & 0x0fffn);
  b[0] = low >>> 24;
  b[1] = (low >>> 16) & 0xff;
  b[2] = (low >>> 8) & 0xff;
  b[3] = low & 0xff;
  b[4] = mid >> 8;
  b[5] = mid & 0xff;
  b[6] = high >> 8;
  b[7] = high & 0xff;
  b[8] = (clockSeq >> 8) & 0x3f;
  b[9] = clockSeq & 0xff;
  b.set(node, 10);
  return stamp(b, 1);
}

/** v6: os mesmos campos do v1, com o tempo do mais significativo para o menos (ordenável). */
export function v6From(time: bigint, clockSeq: number, node: Uint8Array): Uint8Array {
  const b = new Uint8Array(16);
  const top = time >> 12n; // 48 bits altos
  for (let i = 5; i >= 0; i--) b[5 - i] = Number((top >> BigInt(i * 8)) & 0xffn);
  const low12 = Number(time & 0xfffn);
  b[6] = low12 >> 8;
  b[7] = low12 & 0xff;
  b[8] = (clockSeq >> 8) & 0x3f;
  b[9] = clockSeq & 0xff;
  b.set(node, 10);
  return stamp(b, 6);
}

/** Nó aleatório com o bit de multicast ligado (RFC 9562, 6.10): não se passa por um MAC real. */
export function randomNode(rand: Rand = cryptoRand): Uint8Array {
  const n = rand(6);
  n[0] |= 0x01;
  return n;
}

/** v1 ou v6 em lote: sequência e nó fixos, tempo crescente (+1 a cada UUID no mesmo ms). */
export function timeBatch(version: 1 | 6, count: number, ms: number, rand: Rand = cryptoRand): Uint8Array[] {
  const seqBytes = rand(2);
  const clockSeq = ((seqBytes[0] << 8) | seqBytes[1]) & 0x3fff;
  const node = randomNode(rand);
  const make = version === 1 ? v1From : v6From;
  return Array.from({ length: count }, (_, i) => make(gregorian(ms, i), clockSeq, node));
}

/** v3 (MD5) e v5 (SHA-1): hash de namespace + nome (UTF-8), cortado em 16 bytes. */
export function nameBased(version: 3 | 5, namespace: Uint8Array, name: string): Uint8Array {
  const data = new Uint8Array([...namespace, ...new TextEncoder().encode(name)]);
  const h = version === 3 ? md5(data) : sha1(data);
  return stamp(h.slice(0, 16), version);
}

// ------------------------------------------------------------------ leitura

export interface Inspection {
  version: number;
  /** "rfc" (10xx), "ncs" (0xxx), "microsoft" (110x), "future" (111x). */
  variant: "rfc" | "ncs" | "microsoft" | "future";
  nil: boolean;
  max: boolean;
  /** v1, v6, v7: instante em ms Unix. */
  timeMs?: number;
  /** v1, v6: sequência do relógio e nó (MAC ou aleatório). */
  clockSeq?: number;
  node?: string;
  /** Nó com bit de multicast: aleatório, não é um MAC. */
  nodeRandom?: boolean;
}

export function inspect(b: Uint8Array): Inspection {
  const v = b[6] >> 4;
  const x = b[8];
  const variant = (x & 0x80) === 0 ? "ncs" : (x & 0xc0) === 0x80 ? "rfc" : (x & 0xe0) === 0xc0 ? "microsoft" : "future";
  const out: Inspection = { version: v, variant, nil: b.every((y) => y === 0), max: b.every((y) => y === 0xff) };
  if (variant !== "rfc" || out.nil || out.max) return out;
  const toMs = (t: bigint) => Number((t - GREGORIAN_OFFSET) / 10000n);
  if (v === 1 || v === 6) {
    let t: bigint;
    if (v === 1) {
      const low = BigInt((b[0] << 24) >>> 0) + BigInt((b[1] << 16) | (b[2] << 8) | b[3]);
      const mid = BigInt((b[4] << 8) | b[5]);
      const high = BigInt(((b[6] & 0x0f) << 8) | b[7]);
      t = (high << 48n) | (mid << 32n) | low;
    } else {
      let top = 0n;
      for (let i = 0; i < 6; i++) top = (top << 8n) | BigInt(b[i]);
      t = (top << 12n) | BigInt(((b[6] & 0x0f) << 8) | b[7]);
    }
    out.timeMs = toMs(t);
    out.clockSeq = ((b[8] & 0x3f) << 8) | b[9];
    out.node = Array.from(b.subarray(10), (y) => y.toString(16).padStart(2, "0")).join(":");
    out.nodeRandom = (b[10] & 0x01) === 1;
  }
  if (v === 7) {
    let ms = 0;
    for (let i = 0; i < 6; i++) ms = ms * 256 + b[i];
    out.timeMs = ms;
  }
  return out;
}

// ------------------------------------------------------------------ geração para a página

export interface GenerateOptions {
  version: Version;
  count: number;
  /** v3/v5 */
  namespace?: Uint8Array;
  name?: string;
  now?: number;
  rand?: Rand;
}

export function generate(o: GenerateOptions): Uint8Array[] {
  const rand = o.rand ?? cryptoRand;
  const now = o.now ?? Date.now();
  const n = Math.max(1, Math.min(1000, Math.floor(o.count)));
  switch (o.version) {
    case "4":
      return Array.from({ length: n }, () => v4(rand));
    case "8":
      return Array.from({ length: n }, () => v8(rand));
    case "7":
      return v7Batch(n, now, rand);
    case "1":
      return timeBatch(1, n, now, rand);
    case "6":
      return timeBatch(6, n, now, rand);
    case "3":
    case "5":
      // determinístico: o mesmo namespace + nome dá sempre o mesmo UUID
      return [nameBased(o.version === "3" ? 3 : 5, o.namespace ?? parse(NAMESPACES.dns)!, o.name ?? "")];
    case "nil":
      return [nil()];
    case "max":
      return [max()];
  }
}
