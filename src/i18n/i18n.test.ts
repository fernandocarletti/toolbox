import { describe, expect, it } from "vitest";
import { _dicts, LOCALES, t, tList } from "./index";
import "./common";
import "./converters";
import "./datetime";
import "./indices";
import "./inflation";
import "./mortgage";
import "./fixed-income";
import "./rent-or-buy";
import "./salary";
import "./cron";
import "./hash";
import "./uuid";
import "./br-docs";
import "./subnets";
import { formatMonth } from "./format";
import { converters } from "../lib/converters/registry";
import { dateTools } from "../lib/datetime/tools";
import { CURRENT } from "../lib/payroll";

const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dicionários", () => {
  it("os três idiomas têm as mesmas chaves", () => {
    const en = Object.keys(_dicts.en).sort();
    for (const l of LOCALES) expect(Object.keys(_dicts[l]).sort(), l).toEqual(en);
  });

  it("e os mesmos {parâmetros} em cada texto", () => {
    for (const key of Object.keys(_dicts.en)) {
      for (const l of LOCALES) expect(params(_dicts[l][key]), `${l} ${key}`).toEqual(params(_dicts.en[key]));
    }
  });

  it("interpola, cai no inglês e, por fim, na chave", () => {
    expect(t("inf.about", { name: "IPCA" }, "pt")).toBe("Sobre o IPCA");
    expect(t("inf.about", { name: "IPCA" }, "es")).toBe("Acerca del IPCA");
    expect(t("nao.existe", undefined, "pt")).toBe("nao.existe");
    expect(tList("idx.ipca.uses", "en")).toHaveLength(3);
  });
});

describe("formatos", () => {
  it("mês por idioma", () => {
    expect(formatMonth("2026-10", "pt")).toBe("out/2026");
    expect(formatMonth("2026-10", "en")).toBe("Oct 2026");
    expect(formatMonth("2026-10", "es")).toBe("oct 2026");
  });
});

describe("títulos e descrições para buscadores", () => {
  // a meta description de cada página: as ferramentas usam <prefixo>.description; conversores e
  // datas usam o resumo da sub-página (que também é o texto de abertura)
  const descriptions = [
    "home.description",
    ...["inf", "mtg", "fi", "rb", "sal", "cron", "hash", "uuid", "doc", "net"].map((p) => `${p}.description`),
    ...converters.map((c) => `conv.${c.slug}.summary`),
    ...dateTools.map((d) => `dt.${d.slug}.summary`),
  ];
  it("descrições com no máximo 160 caracteres em cada idioma (o Google corta o resto)", () => {
    for (const key of descriptions) for (const l of LOCALES) expect(t(key, undefined, l).length, `${l} ${key}`).toBeLessThanOrEqual(160);
  });
  it("o título do salário traz o ano das tabelas em vigor", () => {
    for (const l of LOCALES) expect(t("sal.title", undefined, l), l).toContain(String(CURRENT.year));
  });
});
