import { describe, expect, it } from "vitest";
import { base64 } from "./base64";
import { locateJsonError } from "./json-error";
import { jsonYaml } from "./json-yaml";
import { converters, converterBySlug, resolveOptions } from "./registry";
import { lineCol, type Result } from "./types";
import { url } from "./url";

const value = (r: Result) => {
  if (!r.ok) throw new Error(`esperava sucesso: ${r.error.message}`);
  return r.value;
};
const error = (r: Result) => {
  if (r.ok) throw new Error(`esperava erro, veio: ${r.value}`);
  return r.error;
};

describe("registry", () => {
  it("slugs únicos, descrição curta e padrões válidos", () => {
    expect(new Set(converters.map((c) => c.slug)).size).toBe(converters.length);
    for (const c of converters) {
      expect(c.description.length).toBeLessThanOrEqual(45);
      for (const o of c.options) expect(o.choices.map((x) => x.value)).toContain(o.default);
    }
  });

  it("resolveOptions ignora valores desconhecidos", () => {
    const info = converterBySlug("base64")!;
    expect(resolveOptions(info, { variant: "url" })).toEqual({ variant: "url" });
    expect(resolveOptions(info, { variant: "<script>" })).toEqual({ variant: "standard" });
    expect(resolveOptions(info, {})).toEqual({ variant: "standard" });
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
    expect(yaml).toBe("nome: toolbox\ntags:\n  - dev\n  - texto\nn: 1.5\nok: true\nnada: null\n");
    expect(JSON.parse(value(jsonYaml.toA(yaml, opts)))).toEqual(JSON.parse(json));
  });

  it("indentação e ordenação de chaves", () => {
    expect(value(jsonYaml.toB('{"b":{"y":1,"x":2},"a":0}', { indent: "4", sort: "sort" }))).toBe("a: 0\nb:\n    x: 2\n    y: 1\n");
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
    expect(e).toMatchObject({ line: 4, column: 1 });
    expect(e.message).toMatch(/vírgula sobrando/i);
  });

  it("aponta erro no YAML", () => {
    const e = error(jsonYaml.toA("a: [1, 2\nb: 3", opts));
    expect(e.message).toMatch(/^YAML inválido/);
    expect(e.line).toBeGreaterThanOrEqual(1);
  });

  it("avisa sobre comentários e vários documentos", () => {
    const one = jsonYaml.toA("a: 1 # comentário", opts);
    expect(one.ok && one.warnings[0]).toMatch(/comentários/);
    const many = jsonYaml.toA("a: 1\n---\nb: 2", opts);
    expect(JSON.parse(value(many))).toEqual([{ a: 1 }, { b: 2 }]);
    expect(many.ok && many.warnings.join()).toMatch(/2 documentos/);
  });

  it("resolve âncoras e aliases", () => {
    expect(JSON.parse(value(jsonYaml.toA("base: &b {x: 1}\nuso: *b", opts)))).toEqual({ base: { x: 1 }, uso: { x: 1 } });
  });
});

describe("locateJsonError", () => {
  it.each([
    ['{"a": 1,}', 8, /vírgula sobrando/i],
    ["[1, 2,]", 6, /vírgula sobrando/i],
    ['{"a" 1}', 5, /':'/],
    ['{"a": 1 "b": 2}', 8, /faltou uma vírgula/i],
    ["{'a': 1}", 1, /aspas duplas/],
    ['{"a": "x', 6, /nunca fechadas/],
    ['{"a": 01}', 6, /começar com 0/],
    ['{"a": 1} x', 9, /sobrou texto/i],
    ['{"a": ', 6, /terminou antes/],
    ["{a: 1}", 1, /aspas duplas/],
  ])("%s → posição %s", (text, offset, msg) => {
    const e = locateJsonError(text)!;
    expect(e.offset).toBe(offset);
    expect(e.message).toMatch(msg);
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
    expect(error(base64.toA("abc$", {}))).toMatchObject({ line: 1, column: 4 });
    expect(error(base64.toA("YQ==YQ", {})).message).toMatch(/fim/);
    expect(error(base64.toA("YWJjZ", {})).message).toMatch(/Tamanho/);
    expect(error(base64.toA("/w==", {})).message).toMatch(/UTF-8/);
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
    expect(error(url.toA("abc%2", { mode: "component" }))).toMatchObject({ line: 1, column: 4 });
    expect(error(url.toA("ok\n100%", { mode: "component" }))).toMatchObject({ line: 2, column: 4 });
    expect(error(url.toA("x%C3", { mode: "component" })).message).toMatch(/UTF-8/);
  });

  it("surrogate solto vira erro, não exceção", () => {
    expect(error(url.toB("\ud83d", { mode: "component" })).message).toMatch(/incompleto/);
  });
});
