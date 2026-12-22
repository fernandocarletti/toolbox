import { describe, expect, it } from "vitest";
import { detectDelimiter, formatCsv, parseCsv, quoteCell } from "./csv";
import { columnKinds, csvJson, inferValue } from "./csv-json";
import type { Result } from "./types";

const rows = (text: string, d = ",") => {
  const r = parseCsv(text, d);
  if (!r.ok) throw new Error(r.code);
  return r.rows;
};
const value = (r: Result) => {
  if (!r.ok) throw new Error(`esperava sucesso: ${r.error.code}`);
  return r.value;
};
const opts = { delimiter: "auto", header: "yes", types: "infer", indent: "2" };

describe("parseCsv", () => {
  it("reads plain rows with any line ending and no final newline", () => {
    expect(rows("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(rows("a,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
    expect(rows("a,b\r1,2\r")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("handles quotes: separator, doubled quotes and line breaks inside", () => {
    expect(rows('name,note\n"Silva, Ana","She said ""hi""\nthen left"')).toEqual([
      ["name", "note"],
      ["Silva, Ana", 'She said "hi"\nthen left'],
    ]);
    expect(rows('"",x')).toEqual([["", "x"]]);
  });
  it("keeps a quote in the middle of an unquoted field", () => {
    expect(rows('tv,27" screen')).toEqual([["tv", '27" screen']]);
  });
  it("keeps empty cells, including at the end", () => {
    expect(rows("a,,c,\n")).toEqual([["a", "", "c", ""]]);
  });
  it("skips blank lines and the BOM", () => {
    expect(rows("﻿a,b\n\n1,2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("reports an unclosed quote and text after a closing quote", () => {
    expect(parseCsv('a,"open\n1,2', ",")).toEqual({ ok: false, code: "csvUnclosedQuote", offset: 2 });
    expect(parseCsv('"a"b,c', ",")).toEqual({ ok: false, code: "csvAfterQuote", offset: 3 });
  });
  it("other separators", () => {
    expect(rows("a;b\n1,5;2", ";")).toEqual([["a", "b"], ["1,5", "2"]]);
    expect(rows("a\tb", "\t")).toEqual([["a", "b"]]);
  });
});

describe("detectDelimiter", () => {
  it("picks the separator that is consistent across lines", () => {
    expect(detectDelimiter("a,b,c\n1,2,3")).toBe("comma");
    expect(detectDelimiter("nome;valor\nAna;1,50\nBia;2,75")).toBe("semicolon");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("tab");
    expect(detectDelimiter("a|b\n1|2")).toBe("pipe");
    // vírgula dentro de aspas não conta
    expect(detectDelimiter('"x, y";z\n"1, 2";3')).toBe("semicolon");
    expect(detectDelimiter("single column\nvalue")).toBe("comma");
  });
});

describe("formatCsv", () => {
  it("quotes only when needed", () => {
    expect(quoteCell("plain", ",")).toBe("plain");
    expect(quoteCell("a,b", ",")).toBe('"a,b"');
    expect(quoteCell('5" tv', ",")).toBe('"5"" tv"');
    expect(quoteCell("two\nlines", ",")).toBe('"two\nlines"');
    expect(quoteCell(" padded", ",")).toBe('" padded"');
    expect(quoteCell("a,b", ";")).toBe("a,b");
  });
  it("round-trips through the parser", () => {
    const data = [["id", "text"], ["1", 'Hello, "world"\nbye'], ["2", ""]];
    expect(rows(formatCsv(data, ","))).toEqual(data);
  });
});

describe("inferValue", () => {
  it("numbers and booleans only when lossless", () => {
    expect(inferValue("42")).toBe(42);
    expect(inferValue("-3.5")).toBe(-3.5);
    expect(inferValue("1e3")).toBe(1000);
    expect(inferValue("true")).toBe(true);
    expect(inferValue("01310")).toBe("01310"); // CEP
    expect(inferValue("1.234,56")).toBe("1.234,56");
    expect(inferValue("12345678901234567890")).toBe("12345678901234567890");
    expect(inferValue("+5")).toBe("+5");
    expect(inferValue("")).toBe("");
    expect(inferValue("TRUE")).toBe("TRUE");
    expect(inferValue("null")).toBe("null");
  });
});

describe("csv-json converter", () => {
  it("CSV with header to a list of objects, with types", () => {
    const r = csvJson.toA("name,age,active\nAna,30,true\nBia,,false", opts);
    expect(JSON.parse(value(r))).toEqual([
      { name: "Ana", age: 30, active: true },
      { name: "Bia", age: null, active: false },
    ]);
  });
  it("types per column: one text cell keeps the whole column as text", () => {
    expect(columnKinds([["29010120", "1", "true"], ["01310100", "", "x"], ["3", "2.5", "false"]])).toEqual(["text", "number", "text"]);
    const r = csvJson.toA("cep,n\n29010120,1\n01310100,", opts);
    expect(JSON.parse(value(r))).toEqual([
      { cep: "29010120", n: 1 },
      { cep: "01310100", n: null },
    ]);
  });
  it("text only, no header, 4 spaces", () => {
    const r = csvJson.toA("a,1\nb,2", { ...opts, header: "no", types: "text", indent: "4" });
    expect(value(r)).toBe(JSON.stringify([["a", "1"], ["b", "2"]], null, 4));
  });
  it("detects ; and says so", () => {
    const r = csvJson.toA("nome;preço\nCafé;1,50", opts);
    expect(r.ok && r.warnings).toEqual([{ code: "csvDetected.semicolon", info: true }]);
    expect(JSON.parse(value(r))).toEqual([{ nome: "Café", preço: "1,50" }]);
  });
  it("renames empty and repeated headers and flags ragged rows", () => {
    const r = csvJson.toA("id,,id\n1,2,3\n4,5\n6,7,8,9", opts);
    expect(JSON.parse(value(r))).toEqual([
      { id: 1, _2: 2, id_2: 3 },
      { id: 4, _2: 5, id_2: null },
      { id: 6, _2: 7, id_2: 8, _4: 9 },
    ]);
    expect(r.ok && r.warnings.map((w) => w.code)).toEqual(["csvHeaderRenamed", "csvRagged"]);
    expect(r.ok && r.warnings[1].params).toEqual({ row: 3, n: 3 });
  });
  it("points to the unclosed quote", () => {
    const r = csvJson.toA('a,b\n1,"x', opts);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: "csvUnclosedQuote", line: 2, column: 3 });
  });
  it("JSON objects to CSV: every key, in order of appearance, nested flattened", () => {
    const r = csvJson.toB(
      JSON.stringify([
        { id: 1, name: "Ana", address: { city: "Vitória", uf: "ES" } },
        { id: 2, tags: ["a", "b"], name: "Silva, Bia", note: null },
      ]),
      { ...opts, delimiter: "comma" },
    );
    expect(value(r)).toBe('id,name,address.city,address.uf,tags,note\n1,Ana,Vitória,ES,,\n2,"Silva, Bia",,,"[""a"",""b""]",');
    expect(r.ok && r.warnings.map((w) => w.code)).toEqual(["csvFlattened"]);
  });
  it("auto writes commas; other separators and no header", () => {
    expect(value(csvJson.toB('[{"a":1,"b":"x;y"}]', opts))).toBe("a,b\n1,x;y");
    expect(value(csvJson.toB('[{"a":1,"b":"x;y"}]', { ...opts, delimiter: "semicolon", header: "no" }))).toBe('1;"x;y"');
  });
  it("lists of lists, of values, and a single object", () => {
    expect(value(csvJson.toB('[["a","b"],[1,2]]', opts))).toBe("a,b\n1,2");
    expect(value(csvJson.toB("[1,2,3]", opts))).toBe("value\n1\n2\n3");
    expect(value(csvJson.toB('{"a":1}', opts))).toBe("a\n1");
  });
  it("rejects what isn't a table", () => {
    expect(csvJson.toB('"text"', opts)).toMatchObject({ ok: false, error: { code: "csvNotTable" } });
    expect(csvJson.toB('[{"a":1},[1]]', opts)).toMatchObject({ ok: false, error: { code: "csvMixed" } });
    expect(csvJson.toB("[1,", opts).ok).toBe(false);
  });
  it("round trip CSV → JSON → CSV", () => {
    const csv = 'id,name,note\n1,Ana,"line 1\nline 2"\n2,"Silva, Bia",ok';
    const json = value(csvJson.toA(csv, opts));
    expect(value(csvJson.toB(json, { ...opts, delimiter: "comma" }))).toBe(csv);
  });
  it("empty input", () => {
    expect(value(csvJson.toA("  ", opts))).toBe("");
    expect(value(csvJson.toB("[]", opts))).toBe("");
  });
});

describe("CSV ↔ JSON sem perder nada", () => {
  const o = { delimiter: "comma", header: "yes", types: "auto", indent: "2" };
  const toA = (csv: string) => {
    const r = csvJson.toA(csv, o);
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  };
  const toB = (json: string) => {
    const r = csvJson.toB(json, o);
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  };
  it("nome repetido não passa por cima de outra coluna", () => {
    expect(JSON.parse(toA("a,a,a_2\n1,2,3"))).toEqual([{ a: 1, a_3: 2, a_2: 3 }]);
    expect(JSON.parse(toA(",_1\n1,2"))).toEqual([{ _1_2: 1, _1: 2 }]);
    expect(toA("__proto__,b\nx,y")).toContain('"__proto__": "x"');
  });
  it("versões ficam texto; preços continuam números", () => {
    expect(JSON.parse(toA("v\n1.9\n1.10"))).toEqual([{ v: "1.9" }, { v: "1.10" }]);
    expect(JSON.parse(toA("p\n10.50\n3.00\n7"))).toEqual([{ p: 10.5 }, { p: 3 }, { p: 7 }]);
    expect(JSON.parse(toA("x\n0.12345678901234567890123"))).toEqual([{ x: "0.12345678901234567890123" }]);
  });
  it("inteiros longos e textos vazios sobrevivem à ida", () => {
    expect(toB('[{"id":1234567890123456789,"l":[1234567890123456789]}]')).toBe("id,l\n1234567890123456789,[1234567890123456789]");
    expect(JSON.parse(toA(toB('["a","","b"]')))).toHaveLength(3);
  });
});
