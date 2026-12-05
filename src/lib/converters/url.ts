import { fail, lineCol, ok, type Converter, type OptionValues, type Result } from "./types";

// Modos:
// - component: encodeURIComponent (valor de parâmetro, pedaço de caminho)
// - uri: encodeURI (URL inteira; mantém : / ? # & = etc.)
// - form: application/x-www-form-urlencoded do WHATWG (espaço vira +; só
//   letras, dígitos e * - . _ ficam como estão)

const formEncode = (s: string) =>
  encodeURIComponent(s)
    .replace(/[!'()~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");

/** Primeira sequência % malformada ou que não forma UTF-8 válido. */
function badEscape(s: string): { offset: number; code: string; seq: string } | null {
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "%") continue;
    if (!/^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) {
      return { offset: i, code: "urlBadPercent", seq: s.slice(i, i + 3) };
    }
    // junta a sequência de bytes %XX%XX… e testa se é UTF-8
    let j = i;
    const bytes: number[] = [];
    while (s[j] === "%" && /^[0-9a-fA-F]{2}$/.test(s.slice(j + 1, j + 3))) {
      bytes.push(parseInt(s.slice(j + 1, j + 3), 16));
      j += 3;
    }
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    } catch {
      return { offset: i, code: "urlBadUtf8", seq: s.slice(i, j) };
    }
    i = j - 1;
  }
  return null;
}

export const url: Converter = {
  toB(a: string, opts: OptionValues): Result {
    try {
      if (opts.mode === "uri") return ok(encodeURI(a));
      if (opts.mode === "form") return ok(formEncode(a));
      return ok(encodeURIComponent(a));
    } catch {
      // só acontece com surrogate solto (ex.: meio emoji colado)
      return fail("urlLoneSurrogate");
    }
  },

  toA(b: string, opts: OptionValues): Result {
    const s = opts.mode === "form" ? b.replace(/\+/g, " ") : b;
    const bad = badEscape(s);
    if (bad) return fail(bad.code, { seq: bad.seq }, lineCol(b, bad.offset));
    try {
      return ok(opts.mode === "uri" ? decodeURI(s) : decodeURIComponent(s));
    } catch {
      return fail("urlInvalid");
    }
  },
};
