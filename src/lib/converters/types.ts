// Contrato dos conversores: funções puras, sem DOM, testadas em *.test.ts.
// O lado A é sempre o "humano" (JSON, texto); o B é o formato convertido.

export interface ConvertError {
  message: string;
  /** 1-based, quando dá para apontar o lugar do erro. */
  line?: number;
  column?: number;
}

export type Result = { ok: true; value: string; warnings: string[] } | { ok: false; error: ConvertError };

export const ok = (value: string, warnings: string[] = []): Result => ({ ok: true, value, warnings });
export const fail = (message: string, at?: { line: number; column: number }): Result => ({
  ok: false,
  error: { message, ...at },
});

export type OptionValues = Record<string, string>;

export interface Converter {
  toB(a: string, opts: OptionValues): Result;
  toA(b: string, opts: OptionValues): Result;
}

/** Posição (0-based, em code units) → linha e coluna (1-based). */
export function lineCol(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
      last = i;
    }
  }
  return { line, column: offset - last };
}
