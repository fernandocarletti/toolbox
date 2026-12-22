import { describe, expect, it } from "vitest";
import { LOCALES, t } from "../../i18n";
import "../../i18n/converters";
import { base64 } from "./base64";
import { locateJsonError } from "./json-error";
import { jsonYaml } from "./json-yaml";
import { converters, converterBySlug, resolveOptions } from "./registry";
import { lineCol, type Result } from "./types";
import { url } from "./url";

const value = (r: Result) => {
  if (!r.ok) throw new Error(`esperava sucesso: ${r.error.code}`);
  return r.value;
};
const error = (r: Result) => {
  if (r.ok) throw new Error(`esperava erro, veio: ${r.value}`);
  return r.error;
};

describe("registry", () => {
  it("slugs únicos, padrões válidos e textos nos três idiomas", () => {
    expect(new Set(converters.map((c) => c.slug)).size).toBe(converters.length);
    for (const c of converters) {
      for (const o of c.options) {
        expect(o.choices).toContain(o.default);
        for (const l of LOCALES) {
          expect(t(`conv.opt.${o.key}`, undefined, l)).not.toBe(`conv.opt.${o.key}`);
          for (const ch of o.choices) expect(t(`conv.opt.${o.key}.${ch}`, undefined, l)).not.toBe(`conv.opt.${o.key}.${ch}`);
        }
      }
      for (const l of LOCALES) {
        for (const f of ["name", "description", "title", "summary", "a", "b", "a.placeholder", "b.placeholder"]) {
          expect(t(`conv.${c.slug}.${f}`, undefined, l), `${l} ${c.slug}.${f}`).not.toBe(`conv.${c.slug}.${f}`);
        }
        expect(t(`conv.${c.slug}.description`, undefined, l).length).toBeLessThanOrEqual(48);
      }
    }
  });

  it("toda mensagem de erro/aviso tem tradução", () => {
    const codes = [
      ...["end", "singleQuotes", "valueThenClose", "expectedValue", "trailingComma", "expectedKey", "expectedColon", "expectedComma",
        "unclosedString", "newlineInString", "controlChar", "badUnicodeEscape", "badEscape", "badNumber", "leadingZero", "extraText"].map((c) => `json.${c}`),
      "jsonInvalid", "yamlInvalid", "yamlNoJson", "yamlComments", "yamlDocs",
      "b64BadChar", "b64PadMiddle", "b64Length", "b64Invalid", "b64NotText",
      "urlBadPercent", "urlBadUtf8", "urlLoneSurrogate", "urlInvalid", "stale",
      "csvUnclosedQuote", "csvAfterQuote", "csvNotTable", "csvMixed", "csvFlattened", "csvDetected.semicolon", "csvDetected.tab", "csvDetected.pipe", "csvHeaderRenamed", "csvRagged",
    ];
    for (const l of LOCALES) for (const c of codes) expect(t(`conv.err.${c}`, undefined, l), `${l} ${c}`).not.toBe(`conv.err.${c}`);
  });

  it("resolveOptions ignora valores desconhecidos", () => {
    const info = converterBySlug("base64")!;
    expect(resolveOptions(info, { variant: "url" })).toEqual({ variant: "url" });
    expect(resolveOptions(info, { variant: "<script>" })).toEqual({ variant: "standard" });
    expect(resolveOptions(info, {})).toEqual({ variant: "standard" });
  });
});

describe("JSON ↔ YAML sem perder nada", () => {
  const o = { indent: "2" };
  it("inteiros longos mantêm todos os dígitos nos dois sentidos", () => {
    const json = '{"id":1234567890123456789,"m":-98765432109876543210,"s":"1234567890123456789","l":[9007199254740993]}';
    const yaml = value(jsonYaml.toB(json, o));
    expect(yaml).toBe('id: 1234567890123456789\nm: -98765432109876543210\ns: "1234567890123456789"\nl:\n  - 9007199254740993\n');
    expect(value(jsonYaml.toA(yaml, o)).replace(/\s/g, "")).toBe(json);
    expect(JSON.parse(value(jsonYaml.toA("a: 12\nb: 0x1F\nc: 1.5\n7: x", o)))).toEqual({ a: 12, b: 31, c: 1.5, 7: "x" });
  });
  it("textos que o YAML 1.1 leria como outra coisa saem entre aspas", () => {
    expect(value(jsonYaml.toB('["no","on","12:30","1_000","dev"]', o))).toBe('- "no"\n- "on"\n- "12:30"\n- "1_000"\n- dev\n');
  });
  it("<< junta o mapa da âncora", () => {
    expect(JSON.parse(value(jsonYaml.toA("base: &b\n  x: 1\n  y: 2\nc:\n  <<: *b\n  y: 3", o)))).toEqual({ base: { x: 1, y: 2 }, c: { x: 1, y: 3 } });
  });
  it("objeto sem fechar dá uma mensagem traduzida", () => {
    for (const text of ['{"a": 1', '{"a": 1, ', "{", '{"a"', "[1", '{"a":']) {
      const e = error(jsonYaml.toB(text, o));
      expect(e.code).toBe("json.end");
      for (const l of LOCALES) expect(t(`conv.err.json.end.${e.params!.what}`, undefined, l)).not.toContain("conv.err");
    }
  });
});

describe("lineCol", () => {
  it("conta linhas e colunas a partir de 1", () => {
    expect(lineCol("abc", 0)).toEqual({ line: 1, column: 1 });
    expect(lineCol("ab\ncd", 4)).toEqual({ line: 2, column: 2 });
  });
});

describe("JSON ↔ YAML", () => {
  const opts = { indent: "2", sort: "keep" };

  it("JSON → YAML e volta", () => {
    const json = '{"nome":"toolbox","tags":["dev","texto"],"n":1.5,"ok":true,"nada":null}';
    const yaml = value(jsonYaml.toB(json, opts));
    expect(yaml).toBe("nome: toolbox\ntags:\n  - dev\n  - texto\n\"n\": 1.5\nok: true\nnada: null\n");
    expect(JSON.parse(value(jsonYaml.toA(yaml, opts)))).toEqual(JSON.parse(json));
  });

  it("indentação e ordenação de chaves", () => {
    expect(value(jsonYaml.toB('{"b":{"y":1,"x":2},"a":0}', { indent: "4", sort: "sort" }))).toBe('a: 0\nb:\n    x: 2\n    "y": 1\n');
    expect(value(jsonYaml.toA("b: 1\na: 2", { indent: "2", sort: "sort" }))).toBe('{\n  "a": 2,\n  "b": 1\n}');
  });

  it("texto que parece número continua texto", () => {
    const yaml = value(jsonYaml.toB('{"cep":"01310-100","v":"010","s":"yes"}', opts));
    expect(JSON.parse(value(jsonYaml.toA(yaml, opts)))).toEqual({ cep: "01310-100", v: "010", s: "yes" });
  });

  it("vazio vira vazio", () => {
    expect(value(jsonYaml.toB("  ", opts))).toBe("");
    expect(value(jsonYaml.toA("", opts))).toBe("");
  });

  it("aponta linha e coluna de erro no JSON", () => {
    const e = error(jsonYaml.toB('{\n  "a": 1,\n  "b": 2,\n}', opts));
    expect(e).toMatchObject({ line: 4, column: 1, code: "json.trailingComma", params: { ch: "}" } });
  });

  it("aponta erro no YAML", () => {
    const e = error(jsonYaml.toA("a: [1, 2\nb: 3", opts));
    expect(e.code).toBe("yamlInvalid");
    expect(e.line).toBeGreaterThanOrEqual(1);
  });

  it("avisa sobre comentários e vários documentos", () => {
    const one = jsonYaml.toA("a: 1 # comentário", opts);
    expect(one.ok && one.warnings[0]).toEqual({ code: "yamlComments" });
    const many = jsonYaml.toA("a: 1\n---\nb: 2", opts);
    expect(JSON.parse(value(many))).toEqual([{ a: 1 }, { b: 2 }]);
    expect(many.ok && many.warnings[0]).toEqual({ code: "yamlDocs", params: { n: 2 } });
  });

  it("resolve âncoras e aliases", () => {
    expect(JSON.parse(value(jsonYaml.toA("base: &b {x: 1}\nuso: *b", opts)))).toEqual({ base: { x: 1 }, uso: { x: 1 } });
  });
});

describe("locateJsonError", () => {
  it.each([
    ['{"a": 1,}', 8, "trailingComma"],
    ["[1, 2,]", 6, "trailingComma"],
    ['{"a" 1}', 5, "expectedColon"],
    ['{"a": 1 "b": 2}', 8, "expectedComma"],
    ["{'a': 1}", 1, "singleQuotes"],
    ['{"a": "x', 6, "unclosedString"],
    ['{"a": 01}', 6, "leadingZero"],
    ['{"a": 1} x', 9, "extraText"],
    ['{"a": ', 6, "end"],
    ["{a: 1}", 1, "expectedKey"],
  ])("%s → posição %s", (text, offset, code) => {
    const e = locateJsonError(text)!;
    expect(e.offset).toBe(offset);
    expect(e.code).toBe(code);
  });

  it("JSON válido não tem erro", () => {
    expect(locateJsonError('{"a": [1, -2.5e3, "\\u00e9\\n", true, null], "b": {}}')).toBeNull();
  });
});

describe("Base64", () => {
  it("texto com acento ida e volta (UTF-8)", () => {
    expect(value(base64.toB("Olá, mundo!", { variant: "standard" }))).toBe("T2zDoSwgbXVuZG8h");
    expect(value(base64.toA("T2zDoSwgbXVuZG8h", {}))).toBe("Olá, mundo!");
    expect(value(base64.toA(value(base64.toB("emoji 🎉 ✓", {})), {}))).toBe("emoji 🎉 ✓");
  });

  it("variante segura para URL, sem padding", () => {
    // bytes que geram + e / no padrão
    const text = "~~~?>?a"; // fn5+Pz4/YQ== no padrão
    const std = value(base64.toB(text, { variant: "standard" }));
    const safe = value(base64.toB(text, { variant: "url" }));
    expect(std).toMatch(/[+/]/);
    expect(safe).not.toMatch(/[+/=]/);
    expect(value(base64.toA(safe, {}))).toBe(text);
  });

  it("decodifica com espaços, quebras de linha e sem padding", () => {
    expect(value(base64.toA("T2zD oSwg\nbXVu\r\nZG8h", {}))).toBe("Olá, mundo!");
    expect(value(base64.toA("YQ", {}))).toBe("a");
    expect(value(base64.toA("YQ==", {}))).toBe("a");
  });

  it("erros claros", () => {
    expect(error(base64.toA("abc$", {}))).toMatchObject({ line: 1, column: 4, code: "b64BadChar", params: { ch: "$" } });
    expect(error(base64.toA("YQ==YQ", {})).code).toBe("b64PadMiddle");
    expect(error(base64.toA("YWJjZ", {})).code).toBe("b64Length");
    expect(error(base64.toA("/w==", {}))).toMatchObject({ code: "b64NotText", params: { bytes: 1 } });
  });

  it("textos grandes não estouram a pilha", () => {
    const big = "x".repeat(300_000);
    expect(value(base64.toA(value(base64.toB(big, {})), {}))).toBe(big);
  });
});

describe("URL", () => {
  it.each([
    ["component", "busca=café & pão", "busca%3Dcaf%C3%A9%20%26%20p%C3%A3o"],
    ["uri", "https://exemplo.com/a b?q=café&x=1#topo", "https://exemplo.com/a%20b?q=caf%C3%A9&x=1#topo"],
    ["form", "a b!'()*~-._", "a+b%21%27%28%29*%7E-._"],
  ])("%s: codifica e decodifica", (mode, text, encoded) => {
    expect(value(url.toB(text, { mode }))).toBe(encoded);
    expect(value(url.toA(encoded, { mode }))).toBe(text);
  });

  it("form: + vira espaço só no modo formulário", () => {
    expect(value(url.toA("a+b", { mode: "form" }))).toBe("a b");
    expect(value(url.toA("a+b", { mode: "component" }))).toBe("a+b");
  });

  it("aponta % malformado e UTF-8 inválido", () => {
    expect(error(url.toA("abc%2", { mode: "component" }))).toMatchObject({ line: 1, column: 4, code: "urlBadPercent", params: { seq: "%2" } });
    expect(error(url.toA("ok\n100%", { mode: "component" }))).toMatchObject({ line: 2, column: 4 });
    expect(error(url.toA("x%C3", { mode: "component" }))).toMatchObject({ code: "urlBadUtf8", params: { seq: "%C3" } });
  });

  it("surrogate solto vira erro, não exceção", () => {
    expect(error(url.toB("\ud83d", { mode: "component" })).code).toBe("urlLoneSurrogate");
  });
});
