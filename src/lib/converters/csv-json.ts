// CSV ↔ JSON. Lado A = JSON (lista de objetos, de listas ou de valores), lado B = CSV.
// JSON → CSV: as colunas são todas as chaves, na ordem em que aparecem; objetos aninhados
// viram colunas com ponto (endereco.cidade) e listas viram texto JSON na célula.
// CSV → JSON: com cabeçalho, uma lista de objetos; sem, uma lista de listas. Uma coluna vira
// número (ou true/false) só quando todas as células preenchidas já estão no formato do JSON
// (01310 e 1.234,56 são texto); nessas colunas, célula vazia vira null.
import { locateJsonError } from "./json-error";
import { detectDelimiter, DELIMITERS, formatCsv, parseCsv, type DelimiterId } from "./csv";
import { fail, lineCol, ok, type Converter, type Msg, type OptionValues, type Result } from "./types";

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

/** Texto da célula → valor JSON, quando a conversão é sem perda. */
export function inferValue(s: string): unknown {
  if (s === "true") return true;
  if (s === "false") return false;
  if (NUMBER.test(s)) {
    const n = Number(s);
    // inteiros acima de 2^53 perderiam dígitos (IDs longos): ficam texto
    if (Number.isFinite(n) && (/[.eE]/.test(s) || Number.isSafeInteger(n))) return n;
  }
  return s;
}

export type ColumnKind = "number" | "boolean" | "text";

/**
 * Tipo de cada coluna: número (ou true/false) só se toda célula preenchida for; uma única
 * célula de texto (um CEP 01310100 entre outros) deixa a coluna inteira como texto, para a
 * mesma coluna não sair com tipos misturados.
 */
export function columnKinds(rows: readonly (readonly string[])[]): ColumnKind[] {
  const width = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: width }, (_, c) => {
    let kind: ColumnKind | null = null;
    for (const r of rows) {
      const cell = r[c];
      if (cell === undefined || cell === "") continue;
      const v = inferValue(cell);
      const k: ColumnKind = typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "text";
      if (k === "text" || (kind && kind !== k)) return "text";
      kind = k;
    }
    return kind ?? "text";
  });
}

/** Célula → valor pelo tipo da coluna; em coluna de número ou true/false, vazio vira null. */
const cellValue = (cell: string, kind: ColumnKind): unknown => (kind === "text" ? cell : cell === "" ? null : inferValue(cell));

function delimiterOf(opts: OptionValues, text: string): { id: DelimiterId; detected: boolean } {
  const id = opts.delimiter as DelimiterId;
  if (id in DELIMITERS) return { id, detected: false };
  return { id: detectDelimiter(text), detected: true };
}

/** Valor JSON → texto da célula. Objetos aninhados já foram achatados antes. */
function cellOf(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Achata objetos aninhados em chaves com ponto; listas ficam como estão (viram JSON na célula). */
function flatten(obj: Record<string, unknown>, prefix = "", out: Record<string, unknown> = {}, state = { nested: false }) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v) && Object.keys(v).length) {
      state.nested = true;
      flatten(v, key, out, state);
    } else out[key] = v;
  }
  return out;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false; result: Result } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    const at = locateJsonError(text);
    if (at) return { ok: false, result: fail(`json.${at.code}`, at.params, lineCol(text, at.offset)) };
    return { ok: false, result: fail("jsonInvalid", { detail: (e as Error).message }) };
  }
}

export const csvJson: Converter = {
  // JSON → CSV
  toB(a: string, opts: OptionValues): Result {
    if (a.trim() === "") return ok("");
    const parsed = parseJson(a);
    if (!parsed.ok) return parsed.result;
    const d = DELIMITERS[(opts.delimiter as DelimiterId) in DELIMITERS ? (opts.delimiter as DelimiterId) : "comma"];
    const header = opts.header !== "no";
    let data = parsed.value;
    if (isPlainObject(data)) data = [data];
    if (!Array.isArray(data)) return fail("csvNotTable");
    const warnings: Msg[] = [];
    if (data.length === 0) return ok("");

    // lista de listas: cada uma é uma linha, como está
    if (data.every(Array.isArray)) {
      return ok(formatCsv((data as unknown[][]).map((r) => r.map(cellOf)), d));
    }
    // lista de objetos (o caso comum)
    if (data.every(isPlainObject)) {
      const state = { nested: false };
      const flat = (data as Record<string, unknown>[]).map((o) => flatten(o, "", {}, state));
      const cols: string[] = [];
      const seen = new Set<string>();
      for (const o of flat) for (const k of Object.keys(o)) if (!seen.has(k)) (seen.add(k), cols.push(k));
      if (state.nested) warnings.push({ code: "csvFlattened" });
      const rows = flat.map((o) => cols.map((c) => cellOf(o[c])));
      return ok(formatCsv(header ? [cols, ...rows] : rows, d), warnings);
    }
    // lista de valores simples: uma coluna
    if (data.every((v) => !isPlainObject(v) && !Array.isArray(v))) {
      const rows = data.map((v) => [cellOf(v)]);
      return ok(formatCsv(header ? [["value"], ...rows] : rows, d));
    }
    return fail("csvMixed");
  },

  // CSV → JSON
  toA(b: string, opts: OptionValues): Result {
    if (b.trim() === "") return ok("");
    const { id, detected } = delimiterOf(opts, b);
    const parsed = parseCsv(b, DELIMITERS[id]);
    if (!parsed.ok) return fail(parsed.code, undefined, lineCol(b.charCodeAt(0) === 0xfeff ? b.slice(1) : b, parsed.offset));
    const warnings: Msg[] = [];
    if (detected && id !== "comma") warnings.push({ code: `csvDetected.${id}`, info: true });
    const indent = Number(opts.indent) || 2;
    const rows = parsed.rows;
    if (!rows.length) return ok("[]", warnings);

    const typed = opts.types !== "text";
    if (opts.header === "no") {
      const kinds = typed ? columnKinds(rows) : [];
      return ok(JSON.stringify(rows.map((r) => r.map((c, i) => cellValue(c, kinds[i] ?? "text"))), null, indent), warnings);
    }

    // cabeçalho: nomes vazios viram _N (número da coluna), repetidos ganham _2, _3…
    const used = new Map<string, number>();
    let renamed = false;
    const keys = rows[0].map((h, i) => {
      let k = h.trim() === "" ? `_${i + 1}` : h;
      if (h.trim() === "") renamed = true;
      const count = (used.get(k) ?? 0) + 1;
      used.set(k, count);
      if (count > 1) {
        renamed = true;
        k = `${k}_${count}`;
      }
      return k;
    });
    if (renamed) warnings.push({ code: "csvHeaderRenamed" });
    const kinds = typed ? columnKinds(rows.slice(1)) : [];
    let ragged = 0;
    const objects = rows.slice(1).map((r, ri) => {
      if (r.length !== keys.length && !ragged) ragged = ri + 2; // linha no arquivo (1 = cabeçalho)
      const o: Record<string, unknown> = {};
      const n = Math.max(r.length, keys.length);
      for (let i = 0; i < n; i++) o[keys[i] ?? `_${i + 1}`] = cellValue(i < r.length ? r[i] : "", kinds[i] ?? "text");
      return o;
    });
    if (ragged) warnings.push({ code: "csvRagged", params: { row: ragged, n: keys.length } });
    return ok(JSON.stringify(objects, null, indent), warnings);
  },
};
