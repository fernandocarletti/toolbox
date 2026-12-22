// JSON.parse/stringify que não perdem dígitos de inteiros longos (IDs acima de 2^53): eles viram
// BigInt na leitura e saem com os mesmos dígitos. Sem o `context.source` do reviver, que nem todo
// navegador tem: os números longos são marcados no texto antes do parse e desmarcados depois.
import { locateJsonError } from "./json-error";
import { fail, lineCol, type Result } from "./types";

// caractere de uso privado: não aparece em texto de verdade
const MARK = "\uE000";
const MARKED = new RegExp(`^${MARK}(-?\\d+)${MARK}$`);
const TOKENS = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const longInteger = (s: string) => /^-?\d+$/.test(s) && !Number.isSafeInteger(Number(s));

export function parseJson(text: string): { ok: true; value: unknown } | { ok: false; result: Result } {
  try {
    const value: unknown = JSON.parse(text);
    if (!/\d{16}/.test(text)) return { ok: true, value };
    let found = false;
    const marked = text.replace(TOKENS, (tok) => (longInteger(tok) ? ((found = true), `"${MARK}${tok}${MARK}"`) : tok));
    if (!found) return { ok: true, value };
    return {
      ok: true,
      value: JSON.parse(marked, (_, v) => {
        const m = typeof v === "string" ? MARKED.exec(v) : null;
        return m ? BigInt(m[1]) : v;
      }),
    };
  } catch (e) {
    const at = locateJsonError(text);
    if (at) return { ok: false, result: fail(`json.${at.code}`, at.params, lineCol(text, at.offset)) };
    return { ok: false, result: fail("jsonInvalid", { detail: (e as Error).message }) };
  }
}

/** JSON.stringify que escreve BigInt como número (undefined quando não há JSON equivalente). */
export function toJson(value: unknown, indent?: number): string | undefined {
  const json = JSON.stringify(value, (_, v) => (typeof v === "bigint" ? `${MARK}${v}${MARK}` : v), indent) as string | undefined;
  return json?.replace(new RegExp(`"${MARK}(-?\\d+)${MARK}"`, "g"), "$1");
}
