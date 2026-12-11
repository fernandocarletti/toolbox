import { describe, expect, it } from "vitest";
import { norm, search, type SearchItem } from "./search";

const item = (href: string, en: string, pt: string, o: Partial<SearchItem> = {}): SearchItem => ({
  href,
  cat: "fin",
  label: { en, pt, es: en },
  hint: { en: "", pt: "", es: "" },
  keywords: "",
  tool: true,
  ...o,
});

const items = [
  item("/salary/", "Take-home pay", "Salário líquido CLT"),
  item("/inflation/?i=ipca", "IPCA", "IPCA", { tool: false, hint: { en: "Inflation · Brazil", pt: "Inflação · Brasil", es: "Inflación · Brasil" } }),
  item("/inflation/", "Inflation", "Inflação", { keywords: "ipca igp-m cpi" }),
  item("/date-time/time-zones/", "Time zones", "Fusos horários", { tool: false, keywords: "fuso huso time zone" }),
];

describe("search", () => {
  it("sem acento e sem maiúsculas", () => {
    expect(norm("Previdência")).toBe("previdencia");
    expect(search(items, "salario", "pt").map((x) => x.href)).toEqual(["/salary/"]);
  });
  it("todas as palavras precisam aparecer", () => {
    expect(search(items, "inflacao brasil", "pt").map((x) => x.href)).toEqual(["/inflation/?i=ipca"]);
    expect(search(items, "inflacao xyz", "pt")).toEqual([]);
  });
  it("rótulo que começa com a palavra vem primeiro; ferramenta antes de atalho no empate", () => {
    expect(search(items, "ipca", "pt").map((x) => x.href)).toEqual(["/inflation/?i=ipca", "/inflation/"]);
    expect(search(items, "infla", "pt").map((x) => x.href)).toEqual(["/inflation/", "/inflation/?i=ipca"]);
  });
  it("palavras-chave em qualquer idioma; rótulo no idioma pedido", () => {
    expect(search(items, "huso", "pt")[0].label.pt).toBe("Fusos horários");
    expect(search(items, "take", "pt")).toEqual([]); // rótulo em inglês não conta em pt
    expect(search(items, "take", "en").map((x) => x.href)).toEqual(["/salary/"]);
  });
  it("busca vazia não traz nada; limite", () => {
    expect(search(items, "  ", "pt")).toEqual([]);
    expect(search(items, "i", "pt", 2)).toHaveLength(2);
  });

  it("um destino aparece uma vez só: a ferramenta e o atalho que abre a mesma página", () => {
    const dup = [
      item("/amortize/", "Pay down or invest", "Amortizar ou investir"),
      item("/amortize/", "Pay down the mortgage or invest", "Amortizar o financiamento ou investir", { tool: false }),
      item("/amortize/over-time/", "Pay down or invest, year by year", "Amortizar ou investir, ano a ano", { tool: false }),
    ];
    // empate no rótulo: fica a ferramenta; a outra aba é outro destino
    expect(search(dup, "amort", "pt").map((x) => [x.href, x.tool])).toEqual([["/amortize/", true], ["/amortize/over-time/", false]]);
    // só o atalho tem a palavra no rótulo: fica o atalho
    expect(search(dup, "financiamento", "pt").map((x) => x.label.pt)).toEqual(["Amortizar o financiamento ou investir"]);
  });
});
