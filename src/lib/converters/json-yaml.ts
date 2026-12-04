import { parseAllDocuments, stringify, visit, type Document } from "yaml";
import { locateJsonError } from "./json-error";
import { fail, lineCol, ok, type Converter, type OptionValues, type Result } from "./types";

// Ordena as chaves de objetos em qualquer profundidade (listas mantêm a ordem).
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort((a, b) => a.localeCompare(b))
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false; result: Result } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    const at = locateJsonError(text);
    if (at) return { ok: false, result: fail(at.message, lineCol(text, at.offset)) };
    return { ok: false, result: fail(`JSON inválido: ${(e as Error).message}`) };
  }
}

function hasComments(doc: Document): boolean {
  if (doc.commentBefore || doc.comment) return true;
  let found = false;
  visit(doc, (_, node) => {
    if (node && typeof node === "object" && ("commentBefore" in node || "comment" in node)) {
      const n = node as { commentBefore?: string | null; comment?: string | null };
      if (n.commentBefore || n.comment) {
        found = true;
        return visit.BREAK;
      }
    }
  });
  return found;
}

export const jsonYaml: Converter = {
  toB(a: string, opts: OptionValues): Result {
    if (a.trim() === "") return ok("");
    const parsed = parseJson(a);
    if (!parsed.ok) return parsed.result;
    const value = opts.sort === "sort" ? sortKeys(parsed.value) : parsed.value;
    return ok(stringify(value, { indent: Number(opts.indent) || 2, lineWidth: 0 }));
  },

  toA(b: string, opts: OptionValues): Result {
    if (b.trim() === "") return ok("");
    // prettyErrors (padrão) preenche linePos; a mensagem traz um trecho do texto depois da 1ª linha
    const docs = parseAllDocuments(b);
    if (!Array.isArray(docs)) return ok(""); // só comentários/diretivas, sem documento
    for (const d of docs) {
      const err = d.errors[0];
      if (err) {
        const [line, column] = err.linePos?.[0] ? [err.linePos[0].line, err.linePos[0].col] : [undefined, undefined];
        // a 1ª linha da mensagem termina em " at line N, column M:"; a posição vai à parte
        const msg = err.message.split("\n")[0].replace(/ at line \d+, column \d+:?$/, "");
        return fail(`YAML inválido: ${msg}`, line ? { line, column: column! } : undefined);
      }
    }
    const warnings: string[] = [];
    let values: unknown[];
    try {
      values = docs.map((d) => d.toJS({ maxAliasCount: 1000 }));
    } catch (e) {
      return fail(`YAML inválido: ${(e as Error).message}`);
    }
    if (docs.some(hasComments)) warnings.push("JSON não tem comentários: os comentários do YAML ficaram de fora.");
    let value: unknown = values[0];
    if (docs.length > 1) {
      warnings.push(`O YAML tem ${docs.length} documentos (separados por ---): viraram uma lista em JSON.`);
      value = values;
    }
    if (opts.sort === "sort") value = sortKeys(value);
    const json = JSON.stringify(value, (_, v) => (typeof v === "bigint" ? Number(v) : v), Number(opts.indent) || 2);
    if (json === undefined) return fail("Esse YAML não tem equivalente em JSON.");
    return ok(json, warnings);
  },
};
