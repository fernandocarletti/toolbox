import { describe, expect, it } from "vitest";
import { formatTable, type TextTable } from "./table-format";

const table: TextTable = {
  head: ["#", "Due", "Installment"],
  rows: [
    ["1", "28/02/2026", "9.807,33"],
    ["10", "28/11/2026", "573,92"],
  ],
  align: ["right", "left", "right"],
};

describe("formatTable", () => {
  it("tabulação, uma linha por parcela", () => {
    expect(formatTable(table, "tsv")).toBe("#\tDue\tInstallment\n1\t28/02/2026\t9.807,33\n10\t28/11/2026\t573,92");
  });

  it("largura fixa: colunas alinhadas, números à direita", () => {
    expect(formatTable(table, "fixed")).toBe(
      [" #  Due         Installment", "--  ----------  -----------", " 1  28/02/2026     9.807,33", "10  28/11/2026       573,92"].join("\n"),
    );
  });

  it("CSV com aspas quando a célula tem vírgula, aspas ou quebra de linha", () => {
    const csv = formatTable({ head: ["a", "b"], rows: [["9807.33", "x,y"], ['say "hi"', "line\nbreak"]] }, "csv");
    expect(csv).toBe('a,b\r\n9807.33,"x,y"\r\n"say ""hi""","line\nbreak"');
  });

  it("Markdown: cabeçalho, alinhamento e barra vertical escapada", () => {
    expect(formatTable(table, "markdown")).toBe(
      [
        "|   # | Due        | Installment |",
        "| --: | ---------- | ----------: |",
        "|   1 | 28/02/2026 |    9.807,33 |",
        "|  10 | 28/11/2026 |      573,92 |",
      ].join("\n"),
    );
    expect(formatTable({ head: ["a|b"], rows: [["c"]] }, "markdown").split("\n")[0]).toBe("| a\\|b |");
  });
});
