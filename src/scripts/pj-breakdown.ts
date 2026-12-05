// Tabela do PJ no ano (faturamento, impostos da empresa, contador, pró-labore, lucros, total),
// a mesma no CLT x PJ e no comparador de regimes. Textos em src/i18n/clt-pj.ts (cp.row.*).
import { t } from "../i18n";
import type { PjYear } from "../lib/clt-pj";

export const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

export interface BreakdownFormats {
  brl: Intl.NumberFormat;
  pct: Intl.NumberFormat;
}

export function row(f: BreakdownFormats, label: string, value: number, cls = ""): string {
  return `<tr class="${cls}"><td>${esc(label)}</td><td class="num">${esc(f.brl.format(value))}</td></tr>`;
}

/** Linhas da tabela do PJ. `iss` = a alíquota informada (para o rótulo), `exported` = sem PIS, COFINS e ISS. */
export function pjRows(p: PjYear, o: { iss: number; exported: boolean }, f: BreakdownFormats): string {
  const r = (label: string, value: number, cls = "") => row(f, label, value, cls);
  const pr = p.presumido;
  return [
    r(t("cp.row.revenue", { months: String(p.months) }), p.revenue),
    ...(pr
      ? [
          r(t("cp.row.companyTax"), -p.companyTax, "sub"),
          r(t("cp.row.irpj"), -pr.irpj, "minus detail"),
          r(t("cp.row.csll"), -pr.csll, "minus detail"),
          ...(o.exported
            ? []
            : [
                r(t("cp.row.pis"), -pr.pis, "minus detail"),
                r(t("cp.row.cofins"), -pr.cofins, "minus detail"),
                r(t("cp.row.iss", { rate: f.pct.format(o.iss) }), -pr.iss, "minus detail"),
              ]),
          r(t("cp.row.cpp"), -pr.cpp, "minus detail"),
        ]
      : [
          r(t("cp.row.das", { annex: p.annex, rate: f.pct.format(p.dasRate) }), -p.das, "minus"),
          p.issOutside ? r(t("cp.row.issOutside", { rate: f.pct.format(o.iss) }), -p.issOutside, "minus") : "",
        ]),
    p.accountant ? r(t("cp.row.accountant"), -p.accountant, "minus") : "",
    p.other ? r(t("cp.row.other"), -p.other, "minus") : "",
    r(t("cp.row.proLabore", { value: f.brl.format(p.proLabore) }), p.proLaboreYear, "sub"),
    r(t("cp.row.plInss"), -p.inss, "minus"),
    p.irrf ? r(t("cp.row.plIrrf"), -p.irrf, "minus") : "",
    r(t("cp.row.dividends"), p.dividends, "sub"),
    p.shortfall ? r(t("cp.row.shortfall"), -p.shortfall, "minus") : "",
    p.dividendTax ? r(t("cp.row.divTax"), -p.dividendTax, "minus") : "",
    r(t("cp.row.total"), p.net, "total"),
  ].join("");
}
