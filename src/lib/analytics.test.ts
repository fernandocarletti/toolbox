import { describe, expect, it } from "vitest";
import { refOf, toolOf, MAX_BODY, REFS, TOOLS } from "./analytics";
import { deviceOf, isBot, parseEvent, toDataPoint } from "./analytics-server";
import { tools } from "../tools";

const ev = (o: object) => JSON.stringify(o);

describe("eventos aceitos", () => {
  it("lê um evento válido, com os campos na ordem do esquema", () => {
    expect(parseEvent(ev({ n: "option", t: "subnets", l: "pt", p: { value: "aws", key: "provider" } }))).toEqual({
      name: "option",
      tool: "subnets",
      sub: "",
      lang: "pt",
      props: ["provider", "aws"],
    });
    expect(parseEvent(ev({ n: "use", t: "converters", s: "json-yaml", l: "en" }))).toMatchObject({ sub: "json-yaml", props: [] });
    expect(parseEvent(ev({ n: "view", t: "home", l: "es", p: { ref: "" } }))).toMatchObject({ props: [""] });
    expect(parseEvent(ev({ n: "view", t: "404", l: "en", p: { ref: "google" }, d: "mobile" }))).toMatchObject({ device: "mobile" });
    expect(parseEvent(ev({ n: "view", t: "home", l: "en", p: { ref: "other" } }))).not.toBeNull();
    expect(parseEvent(ev({ n: "option", t: "inflation", l: "pt", p: { key: "index", value: "inpc-mx" } }))).not.toBeNull();
    expect(parseEvent(ev({ n: "palette", t: "404", l: "pt", p: { via: "button" } }))).not.toBeNull();
  });
  it("recusa tudo fora das listas (nada de texto livre) e nunca lança", () => {
    const bad = [
      { n: "submit", t: "subnets", l: "pt" }, // evento desconhecido
      { n: "use", t: "Subnets", l: "pt" }, // maiúscula
      { n: "use", t: "", l: "pt" }, // sem ferramenta
      { n: "use", t: "subnets", l: "fr" }, // idioma
      { n: "copy", t: "hash", l: "en", p: { what: "my secret text" } }, // texto livre
      { n: "copy", t: "hash", l: "en", p: { what: "table" } }, // fora de link/text
      { n: "copy", t: "hash", l: "en", p: { what: "link", extra: "x" } }, // campo a mais
      { n: "option", t: "subnets", l: "en", p: { key: "cidr", value: "10.0.0.0" } }, // chave não listada
      { n: "lang", t: "home", l: "en", p: { to: "de" } },
      { n: "palette", t: "home", l: "en", p: { via: "mouse" } },
      // listas fechadas: ferramenta, sub-página, valor de opção, referência, aparelho
      { n: "view", t: "12345678901", l: "pt" }, // caminho digitado não é ferramenta
      { n: "view", t: "converters", s: "meu-token", l: "pt" },
      { n: "view", t: "subnets", s: "json-yaml", l: "pt" }, // sub de outra ferramenta
      { n: "option", t: "inflation", l: "pt", p: { key: "index", value: "12345678901" } },
      { n: "option", t: "subnets", l: "pt", p: { key: "provider", value: "oracle" } },
      { n: "option", t: "hash", l: "pt", p: { key: "provider", value: "aws" } }, // opção de outra ferramenta
      { n: "use", t: "home", l: "pt" }, // uso só em ferramenta
      { n: "copy", t: "404", l: "pt", p: { what: "link" } },
      { n: "view", t: "home", l: "en", p: { ref: "google.com" } }, // ref é nome de fonte, não domínio
      { n: "view", t: "home", l: "en", p: { ref: "anything-i-want-to-write-here.com" } },
      { n: "view", t: "home", l: "en", d: "tablet" },
      // tipos errados e chaves do protótipo (um array passaria por Object.hasOwn; "constructor" derrubava o Worker)
      { n: ["option"], t: "subnets", l: "pt", p: { key: "cidr", value: "x" } },
      { n: "use", t: ["subnets"], l: "pt" },
      { n: "use", t: "subnets", s: ["x"], l: "pt" },
      { n: "copy", t: "hash", l: "en", p: ["link"] },
      { n: "copy", t: "hash", l: "en", p: null },
      { n: "option", t: "subnets", l: "en", p: { key: "constructor", value: "x" } },
      { n: "option", t: "subnets", l: "en", p: { key: "provider", value: "constructor" } },
      { n: "toString", t: "subnets", l: "en" },
      { n: "use", t: "subnets", l: "en", s: "constructor" },
    ];
    for (const b of bad) expect(() => parseEvent(ev(b)), JSON.stringify(b)).not.toThrow();
    for (const b of bad) expect(parseEvent(ev(b)), JSON.stringify(b)).toBeNull();
    expect(parseEvent('{"n":"option","t":"subnets","l":"en","p":{"__proto__":{"key":"provider"}}}')).toBeNull();
    expect(parseEvent("[]")).toBeNull();
    expect(parseEvent("not json")).toBeNull();
    expect(parseEvent("null")).toBeNull();
    expect(parseEvent(" ".repeat(MAX_BODY + 1))).toBeNull();
  });
});

describe("linha gravada", () => {
  it("blobs na ordem documentada; país e aparelho só no view", () => {
    const copy = parseEvent(ev({ n: "copy", t: "mortgage", l: "pt", p: { what: "link" } }))!;
    expect(toDataPoint(copy, "BR", "mobile")).toEqual({
      indexes: ["mortgage"],
      blobs: ["copy", "mortgage", "", "pt", "link", "", "", ""],
      doubles: [1],
    });
    const view = parseEvent(ev({ n: "view", t: "mortgage", l: "pt", p: { ref: "google" } }))!;
    expect(toDataPoint(view, "BR", "mobile").blobs).toEqual(["view", "mortgage", "", "pt", "google", "", "BR", "mobile"]);
  });
});

describe("ajudantes", () => {
  it("ferramenta pelo caminho, sem o prefixo de idioma; fora da lista vira 404", () => {
    expect(toolOf("/")).toEqual({ tool: "home", sub: "" });
    expect(toolOf("/es/")).toEqual({ tool: "home", sub: "" });
    expect(toolOf("/pt/converters/json-yaml/")).toEqual({ tool: "converters", sub: "json-yaml" });
    expect(toolOf("/subnets/")).toEqual({ tool: "subnets", sub: "" });
    expect(toolOf("/date-time/time-zones/")).toEqual({ tool: "date-time", sub: "time-zones" });
    for (const p of ["/12345678901/", "/converters/meu-token/", "/subnets/x/", "/home/", "/hash/a/b/"]) expect(toolOf(p), p).toEqual({ tool: "404", sub: "" });
  });
  it("a lista de ferramentas é a do site", () => {
    expect([...TOOLS].filter((x) => !["home", "404", "about"].includes(x)).sort()).toEqual(tools.map((x) => x.slug).sort());
  });
  it("referência: nome fixo da fonte, other para outro site, vazio se direto ou interno", () => {
    const own = "toolbox.carletti.dev";
    const cases: [string, string][] = [
      ["https://www.google.com/search?q=cidr", "google"],
      ["https://www.google.com.br/", "google"],
      ["https://gemini.google.com/app", "gemini"],
      ["https://chatgpt.com/", "chatgpt"],
      ["https://news.ycombinator.com/item?id=1", "hackernews"],
      ["https://fulano.github.io/blog/", "github"],
      ["https://t.co/abc", "x"],
      ["https://l.facebook.com/l.php", "facebook"],
      ["https://fulano.web.app/", "other"],
      ["https://jira.sap.com/browse/X", "other"],
      ["https://wiki.corp.local/", "other"],
      ["https://notgoogle.com/", "other"],
      ["http://192.168.1.5:3000/", "other"],
      ["https://toolbox.carletti.dev/mortgage/", ""],
      ["", ""],
      ["chrome-extension://abcdefghijklmnopabcdefghijklmnop/", ""],
      ["android-app://com.google.android.gm", ""],
    ];
    for (const [r, want] of cases) expect(refOf(r, own), r).toBe(want);
    for (const [, want] of cases) expect(REFS).toContain(want);
  });
  it("aparelho e robôs pelo User-Agent", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (X11; Linux x86_64) Chrome/140")).toBe("desktop");
    for (const ua of ["Googlebot/2.1", "Mozilla/5.0 (compatible; bingbot/2.0)", "curl/8.5.0", "python-requests/2.32", "facebookexternalhit/1.1", ""]) expect(isBot(ua), ua).toBe(true);
    for (const ua of ["Mozilla/5.0 (X11; Linux x86_64) Chrome/140", "Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 20) Chrome/140 Mobile"]) expect(isBot(ua), ua).toBe(false);
  });
});
