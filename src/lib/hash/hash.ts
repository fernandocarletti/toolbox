// Hashes de texto e arquivos, tudo no navegador. Implementações do @noble/hashes (auditado,
// sem dependências), exceto o CRC32, que é daqui. Sem DOM, sem texto.

import { blake2b, blake2s } from "@noble/hashes/blake2.js";
import { blake3 } from "@noble/hashes/blake3.js";
import { hmac } from "@noble/hashes/hmac.js";
import { md5, ripemd160, sha1 } from "@noble/hashes/legacy.js";
import { sha224, sha256, sha384, sha512, sha512_256 } from "@noble/hashes/sha2.js";
import { keccak_256, sha3_256, sha3_512 } from "@noble/hashes/sha3.js";

/** O que o noble chama de CHash: função com `.create()` que devolve um hash incremental. */
interface NobleHash {
  (msg: Uint8Array): Uint8Array;
  create(): Incremental;
  outputLen: number;
  blockLen: number;
}
interface Incremental {
  update(buf: Uint8Array): Incremental;
  digest(): Uint8Array;
}

export interface Algo {
  id: string;
  name: string;
  /** Quebrado para segurança (colisões práticas): serve para checksum, não para assinar/senha. */
  insecure?: boolean;
  /** Aparece sem precisar abrir "todos". */
  common?: boolean;
  /** Aceita HMAC (os da família MD/SHA). */
  hmac: boolean;
  bits: number;
  impl: NobleHash | "crc32";
}

export const ALGOS: Algo[] = [
  { id: "md5", name: "MD5", insecure: true, common: true, hmac: true, bits: 128, impl: md5 as NobleHash },
  { id: "sha1", name: "SHA-1", insecure: true, common: true, hmac: true, bits: 160, impl: sha1 as NobleHash },
  { id: "sha224", name: "SHA-224", hmac: true, bits: 224, impl: sha224 as NobleHash },
  { id: "sha256", name: "SHA-256", common: true, hmac: true, bits: 256, impl: sha256 as NobleHash },
  { id: "sha384", name: "SHA-384", hmac: true, bits: 384, impl: sha384 as NobleHash },
  { id: "sha512", name: "SHA-512", common: true, hmac: true, bits: 512, impl: sha512 as NobleHash },
  { id: "sha512-256", name: "SHA-512/256", hmac: true, bits: 256, impl: sha512_256 as NobleHash },
  { id: "sha3-256", name: "SHA3-256", common: true, hmac: true, bits: 256, impl: sha3_256 as NobleHash },
  { id: "sha3-512", name: "SHA3-512", hmac: true, bits: 512, impl: sha3_512 as NobleHash },
  { id: "keccak256", name: "Keccak-256", hmac: true, bits: 256, impl: keccak_256 as NobleHash },
  { id: "blake2b", name: "BLAKE2b-512", hmac: false, bits: 512, impl: blake2b as NobleHash },
  { id: "blake2s", name: "BLAKE2s-256", hmac: false, bits: 256, impl: blake2s as NobleHash },
  { id: "blake3", name: "BLAKE3", common: true, hmac: false, bits: 256, impl: blake3 as NobleHash },
  { id: "ripemd160", name: "RIPEMD-160", hmac: true, bits: 160, impl: ripemd160 as NobleHash },
  { id: "crc32", name: "CRC32", insecure: true, common: true, hmac: false, bits: 32, impl: "crc32" },
];
export const algoById = (id: string) => ALGOS.find((a) => a.id === id);

// ------------------------------------------------------------------ CRC32 (IEEE 802.3, como zip/gzip/PNG)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(): Incremental {
  let c = 0xffffffff;
  const self: Incremental = {
    update(buf) {
      for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return self;
    },
    digest() {
      const v = (c ^ 0xffffffff) >>> 0;
      return new Uint8Array([v >>> 24, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
    },
  };
  return self;
}

// ------------------------------------------------------------------ cálculo

function create(a: Algo, key?: Uint8Array): Incremental {
  if (a.impl === "crc32") return crc32();
  if (key && a.hmac) return hmac.create(a.impl as never, key) as unknown as Incremental;
  return a.impl.create();
}

/**
 * Vários hashes de uma vez, alimentados em pedaços (arquivos grandes não cabem na memória
 * de uma vez). Com `key`, os algoritmos que aceitam HMAC calculam o HMAC; os outros ficam de
 * fora do resultado.
 */
export function multiHasher(ids: string[], key?: Uint8Array) {
  const algos = ids.map(algoById).filter((a): a is Algo => !!a && (!key || a.hmac));
  const hs = algos.map((a) => create(a, key));
  return {
    update(chunk: Uint8Array) {
      for (const h of hs) h.update(chunk);
    },
    digest(): Record<string, Uint8Array> {
      return Object.fromEntries(algos.map((a, i) => [a.id, hs[i].digest()]));
    },
  };
}

export const utf8 = (text: string) => new TextEncoder().encode(text);

export function hashBytes(data: Uint8Array, ids: string[], key?: Uint8Array): Record<string, Uint8Array> {
  const m = multiHasher(ids, key);
  m.update(data);
  return m.digest();
}

// ------------------------------------------------------------------ saída e conferência

export type Encoding = "hex" | "HEX" | "base64";

export function encode(bytes: Uint8Array, enc: Encoding): string {
  if (enc === "base64") {
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return enc === "HEX" ? hex.toUpperCase() : hex;
}

/** Hash esperado (colado de um site, de um .sha256…) → bytes. Aceita hex (com espaços ou ":") ou Base64. */
export function decodeExpected(text: string): Uint8Array | null {
  // "abc123…  arquivo.iso" → só o hash; "sha384-…" (Subresource Integrity) → sem o prefixo
  const t = (text.trim().split(/\s+/)[0] ?? "").replace(/^sha(?:1|224|256|384|512)-(?=[A-Za-z0-9+/]+={0,2}$)/i, "");
  const hex = t.replace(/[:\-]/g, "");
  if (/^[0-9a-f]+$/i.test(hex) && hex.length % 2 === 0 && hex.length >= 8) {
    return new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
  }
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(t) && t.length >= 8) {
    try {
      const bin = atob(t.replace(/-/g, "+").replace(/_/g, "/"));
      return new Uint8Array(Array.from(bin, (c) => c.charCodeAt(0)));
    } catch {
      return null;
    }
  }
  return null;
}

/** Algoritmos cujo resultado é igual ao hash esperado. */
export function matches(expected: string, results: Record<string, Uint8Array>): string[] {
  const want = decodeExpected(expected);
  if (!want) return [];
  return Object.entries(results)
    .filter(([, got]) => got.length === want.length && got.every((b, i) => b === want[i]))
    .map(([id]) => id);
}
