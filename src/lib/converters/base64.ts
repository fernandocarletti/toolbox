import { fail, lineCol, ok, type Converter, type OptionValues, type Result } from "./types";

// Texto ↔ Base64 sempre via UTF-8 (btoa/atob sozinhos quebram com acentos).

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000; // evita estourar a pilha com String.fromCharCode(...grande)
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

export const base64: Converter = {
  toB(a: string, opts: OptionValues): Result {
    const b64 = bytesToBase64(new TextEncoder().encode(a));
    if (opts.variant === "url") return ok(b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
    return ok(b64);
  },

  toA(b: string): Result {
    // aceita as duas variantes, com ou sem padding, com espaços e quebras de linha (MIME)
    const bad = /[^A-Za-z0-9+/\-_=\s]/.exec(b);
    if (bad) return fail("b64BadChar", { ch: bad[0] }, lineCol(b, bad.index));
    let s = b.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    const pad = s.indexOf("=");
    if (pad >= 0 && !/^=+$/.test(s.slice(pad))) return fail("b64PadMiddle");
    s = s.replace(/=+$/, "");
    if (s.length % 4 === 1) return fail("b64Length");
    s += "=".repeat((4 - (s.length % 4)) % 4);
    let bin: string;
    try {
      bin = atob(s);
    } catch {
      return fail("b64Invalid");
    }
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    try {
      return ok(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return fail("b64NotText", { bytes: bytes.length });
    }
  },
};
