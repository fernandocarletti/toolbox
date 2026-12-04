// Localiza o primeiro erro de sintaxe de um JSON, com mensagem em português.
// Só roda quando JSON.parse falha: a mensagem e a posição do JSON.parse mudam de
// navegador para navegador (o Safari nem dá posição), então refazemos a leitura
// aqui para apontar linha/coluna do mesmo jeito em todos.

export interface JsonErrorAt {
  offset: number;
  message: string;
}

class Stop extends Error {
  constructor(
    public offset: number,
    message: string,
  ) {
    super(message);
  }
}

const show = (ch: string) => (ch === "\n" ? "quebra de linha" : ch === "'" ? `"'"` : `'${ch}'`);

export function locateJsonError(text: string): JsonErrorAt | null {
  let i = 0;
  const ws = () => {
    while (i < text.length && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++;
  };
  const end = (what: string): never => {
    throw new Stop(text.length, `O texto terminou antes da hora: faltou ${what}.`);
  };

  const value = (): void => {
    ws();
    if (i >= text.length) end("um valor");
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
    if (ch === "'") throw new Stop(i, "JSON só aceita aspas duplas (\").");
    if (ch === "}" || ch === "]") throw new Stop(i, `Esperava um valor, mas veio ${show(ch)}. Sobrou uma vírgula antes?`);
    throw new Stop(i, `Esperava um valor (texto entre aspas, número, objeto, lista, true, false ou null), mas veio ${show(ch)}.`);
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
      if (i >= text.length) end("fechar o objeto com }");
      if (text[i] === "}") throw new Stop(i, "Vírgula sobrando antes do }.");
      if (text[i] !== '"') {
        throw new Stop(i, text[i] === "'" ? "JSON só aceita aspas duplas (\")." : `Esperava o nome de uma chave entre aspas duplas, mas veio ${show(text[i])}.`);
      }
      string();
      ws();
      if (i >= text.length) end("':' depois da chave");
      if (text[i] !== ":") throw new Stop(i, `Esperava ':' depois da chave, mas veio ${show(text[i])}.`);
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
      throw new Stop(i, `Esperava ',' ou '}', mas veio ${show(text[i])}. Faltou uma vírgula?`);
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
      if (text[i] === "]") throw new Stop(i, "Vírgula sobrando antes do ].");
      value();
      ws();
      if (i >= text.length) end("fechar a lista com ]");
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "]") {
        i++;
        return;
      }
      throw new Stop(i, `Esperava ',' ou ']', mas veio ${show(text[i])}. Faltou uma vírgula?`);
    }
  };

  const string = () => {
    const start = i;
    i++; // "
    for (;;) {
      if (i >= text.length) throw new Stop(start, "Aspas abertas aqui e nunca fechadas.");
      const ch = text[i];
      if (ch === '"') {
        i++;
        return;
      }
      if (ch === "\n") throw new Stop(i, "Quebra de linha dentro de texto: use \\n.");
      if (ch < " ") throw new Stop(i, "Caractere de controle dentro de texto: use um escape como \\t.");
      if (ch === "\\") {
        const e = text[i + 1];
        if (e === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) throw new Stop(i, "Escape \\u precisa de 4 dígitos hexadecimais.");
          i += 6;
          continue;
        }
        if (e === undefined || !'"\\/bfnrt'.includes(e)) throw new Stop(i, `Escape inválido: \\${e ?? ""}.`);
        i += 2;
        continue;
      }
      i++;
    }
  };

  const number = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m || m[0] === "-") throw new Stop(i, "Número inválido.");
    const after = text[i + m[0].length];
    if (after !== undefined && /[0-9.eE]/.test(after)) {
      throw new Stop(i, /^-?0\d/.test(text.slice(i)) ? "Números não podem começar com 0." : "Número inválido.");
    }
    i += m[0].length;
  };

  try {
    ws();
    if (i >= text.length) return null; // vazio não é erro aqui; quem chama decide
    value();
    ws();
    if (i < text.length) throw new Stop(i, `Sobrou texto depois do fim do JSON: ${show(text[i])}.`);
    return null;
  } catch (e) {
    if (e instanceof Stop) return { offset: e.offset, message: e.message };
    throw e;
  }
}
