// Contrato dos conversores: funções puras, sem DOM, testadas em *.test.ts.
// O lado A é sempre o "humano" (JSON, texto); o B é o formato convertido.

/** Mensagem como código + parâmetros; a interface traduz (dicionário "conv.err.<code>"). */
export interface Msg {
  code: string;
  params?: Record<string, string | number>;
  /** Só informação (ex.: separador detectado), não um problema: a tela mostra sem cor de aviso. */
  info?: boolean;
}

export interface ConvertError extends Msg {
  /** 1-based, quando dá para apontar o lugar do erro. */
  line?: number;
  column?: number;
}

export type Result = { ok: true; value: string; warnings: Msg[] } | { ok: false; error: ConvertError };

export const ok = (value: string, warnings: Msg[] = []): Result => ({ ok: true, value, warnings });
export const fail = (code: string, params?: Msg["params"], at?: { line: number; column: number }): Result => ({
  ok: false,
  error: { code, ...(params ? { params } : {}), ...at },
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
