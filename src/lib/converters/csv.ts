// CSV (RFC 4180, com as tolerâncias de quem lê planilhas de verdade): leitura e escrita.
// Sem DOM. Usado pelo conversor CSV ↔ JSON.

export const DELIMITERS = { comma: ",", semicolon: ";", tab: "\t", pipe: "|" } as const;
export type DelimiterId = keyof typeof DELIMITERS;

export type CsvParse =
  | { ok: true; rows: string[][] }
  | { ok: false; code: "csvUnclosedQuote" | "csvAfterQuote"; offset: number };

/**
 * Lê o CSV em linhas de células. Aspas duplas delimitam campos (com o separador, aspas
 * dobradas "" e quebras de linha dentro); fora delas, uma aspa no meio do campo vale como
 * caractere (5" de tela). Aceita \r\n, \n e \r; ignora BOM e a quebra de linha final.
 */
export function parseCsv(text: string, delimiter: string): CsvParse {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let i = 0;
  const n = text.length;
  let quoted = false; // a linha tem algum campo entre aspas
  const endRow = () => {
    row.push(field);
    // linha em branco não conta; uma com "" é uma célula vazia de verdade
    if (row.length > 1 || field !== "" || quoted) rows.push(row);
    row = [];
    quoted = false;
    field = "";
  };
  while (i < n) {
    const c = text[i];
    if (c === '"' && field === "") {
      // campo entre aspas
      const start = i;
      quoted = true;
      i++;
      for (;;) {
        if (i >= n) return { ok: false, code: "csvUnclosedQuote", offset: start };
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        field += text[i++];
      }
      // depois da aspa de fechamento só pode vir separador, fim de linha ou fim do texto
      if (i < n && text[i] !== delimiter && text[i] !== "\n" && text[i] !== "\r") return { ok: false, code: "csvAfterQuote", offset: i };
      // marca o campo como "já lido" mesmo vazio (""), para a próxima aspa não reabrir
      if (i >= n) {
        endRow();
        break;
      }
      continue;
    }
    if (c === delimiter) {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (c === "\n" || c === "\r") {
      endRow();
      i += c === "\r" && text[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    field += c;
    i++;
  }
  // texto sem quebra final: fecha a última linha (se começou)
  if (field !== "" || row.length) endRow();
  return { ok: true, rows };
}

/**
 * Descobre o separador olhando as primeiras linhas (fora de aspas): o candidato que aparece
 * o mesmo número de vezes (> 0) em todas elas, e entre esses o mais frequente. Sem certeza,
 * vírgula.
 */
export function detectDelimiter(text: string): DelimiterId {
  const lines: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < text.length && lines.length < 10; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    if (!quoted && (c === "\n" || c === "\r")) {
      if (cur) lines.push(cur);
      cur = "";
      continue;
    }
    if (!quoted) cur += c;
  }
  if (cur && lines.length < 10) lines.push(cur);
  let best: DelimiterId = "comma";
  let bestCount = 0;
  for (const [id, d] of Object.entries(DELIMITERS) as [DelimiterId, string][]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    if (!counts.length || counts[0] === 0) continue;
    const consistent = counts.every((x) => x === counts[0]);
    const score = consistent ? counts[0] * 1000 : Math.min(...counts);
    if (score > bestCount) {
      best = id;
      bestCount = score;
    }
  }
  return best;
}

/** Uma célula no CSV: entre aspas só quando precisa (separador, aspas, quebra, espaço nas pontas). */
export function quoteCell(s: string, delimiter: string): string {
  if (s.includes(delimiter) || s.includes('"') || s.includes("\n") || s.includes("\r") || s !== s.trim()) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatCsv(rows: readonly (readonly string[])[], delimiter: string): string {
  // uma linha só com uma célula vazia sairia em branco e seria ignorada na volta: vai como ""
  return rows.map((r) => (r.length === 1 && r[0] === "" ? '""' : r.map((c) => quoteCell(c, delimiter)).join(delimiter))).join("\n");
}
