// Localiza o primeiro erro de sintaxe de um JSON, com um código de mensagem (traduzido na interface).
// Só roda quando JSON.parse falha: a mensagem e a posição do JSON.parse mudam de
// navegador para navegador (o Safari nem dá posição), então refazemos a leitura
// aqui para apontar linha/coluna do mesmo jeito em todos.

export interface JsonErrorAt {
  offset: number;
  code: string;
  params?: Record<string, string>;
}

class Stop extends Error {
  constructor(
    public offset: number,
    public code: string,
    public params?: Record<string, string>,
  ) {
    super(code);
  }
}

export function locateJsonError(text: string): JsonErrorAt | null {
  let i = 0;
  const ws = () => {
    while (i < text.length && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++;
  };
  const end = (what: "value" | "closeObject" | "colon" | "closeArray"): never => {
    throw new Stop(text.length, "end", { what });
  };

  const value = (): void => {
    ws();
    if (i >= text.length) end("value");
    const ch = text[i];
    if (ch === "{") return object();
    if (ch === "[") return array();
    if (ch === '"') return string();
    if (ch === "-" || (ch >= "0" && ch <= "9")) return number();
    for (const lit of ["true", "false", "null"]) {
      if (text.startsWith(lit, i)) {
        i += lit.length;
        return;
      }
    }
    if (ch === "'") throw new Stop(i, "singleQuotes");
    if (ch === "}" || ch === "]") throw new Stop(i, "valueThenClose", { ch });
    throw new Stop(i, "expectedValue", { ch });
  };

  const object = () => {
    i++; // {
    ws();
    if (text[i] === "}") {
      i++;
      return;
    }
    for (;;) {
      ws();
      if (i >= text.length) end("closeObject");
      if (text[i] === "}") throw new Stop(i, "trailingComma", { ch: "}" });
      if (text[i] !== '"') {
        throw text[i] === "'" ? new Stop(i, "singleQuotes") : new Stop(i, "expectedKey", { ch: text[i] });
      }
      string();
      ws();
      if (i >= text.length) end("colon");
      if (text[i] !== ":") throw new Stop(i, "expectedColon", { ch: text[i] });
      i++;
      value();
      ws();
      if (i >= text.length) end("fechar o objeto com }");
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "}") {
        i++;
        return;
      }
      throw new Stop(i, "expectedComma", { close: "}", ch: text[i] });
    }
  };

  const array = () => {
    i++; // [
    ws();
    if (text[i] === "]") {
      i++;
      return;
    }
    for (;;) {
      ws();
      if (text[i] === "]") throw new Stop(i, "trailingComma", { ch: "]" });
      value();
      ws();
      if (i >= text.length) end("closeArray");
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "]") {
        i++;
        return;
      }
      throw new Stop(i, "expectedComma", { close: "]", ch: text[i] });
    }
  };

  const string = () => {
    const start = i;
    i++; // "
    for (;;) {
      if (i >= text.length) throw new Stop(start, "unclosedString");
      const ch = text[i];
      if (ch === '"') {
        i++;
        return;
      }
      if (ch === "\n") throw new Stop(i, "newlineInString");
      if (ch < " ") throw new Stop(i, "controlChar");
      if (ch === "\\") {
        const e = text[i + 1];
        if (e === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) throw new Stop(i, "badUnicodeEscape");
          i += 6;
          continue;
        }
        if (e === undefined || !'"\\/bfnrt'.includes(e)) throw new Stop(i, "badEscape", { esc: `\\${e ?? ""}` });
        i += 2;
        continue;
      }
      i++;
    }
  };

  const number = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m || m[0] === "-") throw new Stop(i, "badNumber");
    const after = text[i + m[0].length];
    if (after !== undefined && /[0-9.eE]/.test(after)) {
      throw new Stop(i, /^-?0\d/.test(text.slice(i)) ? "leadingZero" : "badNumber");
    }
    i += m[0].length;
  };

  try {
    ws();
    if (i >= text.length) return null; // vazio não é erro aqui; quem chama decide
    value();
    ws();
    if (i < text.length) throw new Stop(i, "extraText", { ch: text[i] });
    return null;
  } catch (e) {
    if (e instanceof Stop) return { offset: e.offset, code: e.code, ...(e.params ? { params: e.params } : {}) };
    throw e;
  }
}
