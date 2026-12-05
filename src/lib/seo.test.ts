import { describe, expect, it } from "vitest";
import { alternates, localizedPath, neutralPath, ogImageName, pageHref, pagePaths, sitemap } from "./seo";
import { existsSync } from "node:fs";

const SITE = "https://toolbox.carletti.dev";

describe("seo", () => {
  it("caminhos neutros e traduzidos", () => {
    expect(neutralPath("/pt/inflation/")).toBe("/inflation/");
    expect(neutralPath("/es/")).toBe("/");
    expect(neutralPath("/es")).toBe("/");
    expect(neutralPath("/inflation/")).toBe("/inflation/");
    expect(neutralPath("/espanol/")).toBe("/espanol/"); // só o prefixo exato
    expect(localizedPath("/converters/base64/", "es")).toBe("/es/converters/base64/");
    expect(localizedPath("/", "en")).toBe("/");
  });

  it("alternates iguais a partir de qualquer versão", () => {
    const a = alternates("/pt/date-time/difference/", SITE);
    expect(a).toEqual(alternates("/date-time/difference/", SITE));
    expect(a.map((x) => `${x.hreflang} ${x.href}`)).toEqual([
      "en-US https://toolbox.carletti.dev/date-time/difference/",
      "pt-BR https://toolbox.carletti.dev/pt/date-time/difference/",
      "es-MX https://toolbox.carletti.dev/es/date-time/difference/",
      "x-default https://toolbox.carletti.dev/date-time/difference/",
    ]);
  });

  it("sitemap tem as três versões de cada página", () => {
    const xml = sitemap(SITE);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toHaveLength(pagePaths().length * 3);
    expect(locs).toContain("https://toolbox.carletti.dev/es/inflation/");
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(locs.length);
  });
});

describe("links internos no idioma da página", () => {
  it("páginas ganham o prefixo do idioma; neutras e arquivos ficam como estão", () => {
    expect(pageHref("/", "pt")).toBe("/pt/");
    expect(pageHref("/inflation/?i=ipca", "es")).toBe("/es/inflation/?i=ipca");
    expect(pageHref("/pt/mortgage/", "en")).toBe("/mortgage/"); // volta à neutra
    expect(pageHref("/es/cron/", "pt")).toBe("/pt/cron/");
    expect(pageHref("/subnets/", "en")).toBe("/subnets/");
    for (const f of ["/og/home.png", "/search.json", "/favicon.ico", "#conteudo", "https://example.com/", "//cdn.example/x"]) expect(pageHref(f, "pt")).toBe(f);
  });
});

describe("imagens de compartilhamento", () => {
  it("toda página tem a sua (pnpm og:images)", () => {
    for (const p of pagePaths()) expect(existsSync(`public/og/${ogImageName(p)}.png`), p).toBe(true);
    expect(ogImageName("/pt/converters/base64/")).toBe("converters-base64");
    expect(ogImageName("/nao-existe/")).toBe("home");
  });
});
