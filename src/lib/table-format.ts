// Tabela como texto para copiar: tabulação (cola em planilha), largura fixa (alinhada com
// espaços), CSV (RFC 4180) ou Markdown. Recebe células já formatadas; quem chama decide o
// formato dos números (no CSV, de preferência números crus e datas ISO).

export type TableFormat = "tsv" | "fixed" | "csv" | "markdown";

export interface TextTable {
  head: string[];
  rows: string[][];
  /** Alinhamento por coluna (largura fixa e Markdown); padrão: à esquerda. */
  align?: ("left" | "right")[];
}

const width = (s: string) => [...s].length;
const pad = (s: string, w: number, right: boolean) => (right ? " ".repeat(w - width(s)) + s : s + " ".repeat(w - width(s)));

function csvCell(s: string): string {
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function formatTable(table: TextTable, format: TableFormat): string {
  const all = [table.head, ...table.rows];
  const right = (i: number) => table.align?.[i] === "right";
  switch (format) {
    case "tsv":
      // tabulação e quebra de linha dentro da célula quebrariam a planilha
      return all.map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
    case "csv":
      return all.map((r) => r.map(csvCell).join(",")).join("\r\n");
    case "fixed": {
      const w = table.head.map((_, i) => Math.max(...all.map((r) => width(r[i] ?? ""))));
      const line = (r: string[]) => r.map((c, i) => pad(c ?? "", w[i], right(i))).join("  ").trimEnd();
      return [line(table.head), w.map((x) => "-".repeat(x)).join("  "), ...table.rows.map(line)].join("\n");
    }
    case "markdown": {
      const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ");
      const cells = all.map((r) => r.map((c) => esc(c ?? "")));
      const w = table.head.map((_, i) => Math.max(3, ...cells.map((r) => width(r[i]))));
      const line = (r: string[]) => `| ${r.map((c, i) => pad(c, w[i], right(i))).join(" | ")} |`;
      const rule = `| ${w.map((x, i) => (right(i) ? "-".repeat(x - 1) + ":" : "-".repeat(x))).join(" | ")} |`;
      return [line(cells[0]), rule, ...cells.slice(1).map(line)].join("\n");
    }
  }
}
