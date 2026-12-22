import { parseAllDocuments, stringify, visit, type Document } from "yaml";
import { parseJson, toJson } from "./json-value";
import { fail, ok, type Converter, type Msg, type OptionValues, type Result } from "./types";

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

// Com intAsBigInt todo inteiro do YAML chega como BigInt: volta a number o que cabe sem perda.
function shrink(v: unknown): unknown {
  if (typeof v === "bigint") return v >= Number.MIN_SAFE_INTEGER && v <= Number.MAX_SAFE_INTEGER ? Number(v) : v;
  if (Array.isArray(v)) return v.map(shrink);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shrink(x)]));
  return v;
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
    // compat: textos que o YAML 1.1 (PyYAML, Ruby…) leria como outra coisa (no, on, 12:30) saem entre aspas
    return ok(stringify(value, { indent: Number(opts.indent) || 2, lineWidth: 0, compat: "yaml-1.1" }));
  },

  toA(b: string, opts: OptionValues): Result {
    if (b.trim() === "") return ok("");
    // prettyErrors (padrão) preenche linePos; a mensagem traz um trecho do texto depois da 1ª linha
    const docs = parseAllDocuments(b, { intAsBigInt: true, merge: true });
    if (!Array.isArray(docs)) return ok(""); // só comentários/diretivas, sem documento
    for (const d of docs) {
      const err = d.errors[0];
      if (err) {
        const [line, column] = err.linePos?.[0] ? [err.linePos[0].line, err.linePos[0].col] : [undefined, undefined];
        // a 1ª linha da mensagem termina em " at line N, column M:"; a posição vai à parte
        const msg = err.message.split("\n")[0].replace(/ at line \d+, column \d+:?$/, "");
        return fail("yamlInvalid", { detail: msg }, line ? { line, column: column! } : undefined);
      }
    }
    const warnings: Msg[] = [];
    let values: unknown[];
    try {
      values = docs.map((d) => shrink(d.toJS({ maxAliasCount: 1000 })));
    } catch (e) {
      return fail("yamlInvalid", { detail: (e as Error).message });
    }
    if (docs.some(hasComments)) warnings.push({ code: "yamlComments" });
    let value: unknown = values[0];
    if (docs.length > 1) {
      warnings.push({ code: "yamlDocs", params: { n: docs.length } });
      value = values;
    }
    if (opts.sort === "sort") value = sortKeys(value);
    const json = toJson(value, Number(opts.indent) || 2);
    if (json === undefined) return fail("yamlNoJson");
    return ok(json, warnings);
  },
};
