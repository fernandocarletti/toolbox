// Busca: cada página existe na URL neutra (inglês no HTML; o navegador escolhe o idioma) e
// em /pt/… e /es/… (já traduzidas no build). As três se apontam por hreflang e entram no
// sitemap. Sem dependências de Astro, para testar.
import { LABOR_MODES } from "./labor/modes";
import { converters } from "./converters/registry";
import { dateTools } from "./datetime/tools";
import { indices } from "./indices";

export const SEO_LOCALES = ["pt", "es"] as const;
export type SeoLocale = (typeof SEO_LOCALES)[number];

/** hreflang de cada versão. A neutra é a inglesa e também o x-default. */
export const HREFLANG = { en: "en-US", pt: "pt-BR", es: "es-MX" } as const;

/** "/pt/inflation/" → "/inflation/"; caminhos neutros ficam como estão. */
export function neutralPath(path: string): string {
  return path.replace(/^\/(pt|es)(?=\/|$)/, "") || "/";
}

/** Caminho neutro na versão de um idioma ("en" = a neutra). */
export function localizedPath(neutral: string, lang: "en" | SeoLocale): string {
  return lang === "en" ? neutral : `/${lang}${neutral}`;
}

/**
 * Link interno na língua da página: nas versões /pt/ e /es/ (geradas para buscadores) os
 * links apontam para as páginas no mesmo idioma; na neutra, para as neutras. No navegador o
 * clique ainda é ajustado ao idioma que está na tela (ui.ts), então isso só decide o que os
 * buscadores seguem. Arquivos (/og/…, .json) e âncoras ficam como estão.
 */
export function pageHref(href: string, lang: "en" | SeoLocale): string {
  if (!href.startsWith("/") || href.startsWith("//") || /^\/[^?#]*\.[a-z0-9]+(?:[?#]|$)/i.test(href)) return href;
  return localizedPath(neutralPath(href), lang);
}

/** Links alternativos (hreflang) de uma página, a partir de qualquer uma das versões. */
export function alternates(path: string, site: string): { hreflang: string; href: string }[] {
  const n = neutralPath(path);
  const abs = (p: string) => new URL(p, site).toString();
  return [
    { hreflang: HREFLANG.en, href: abs(n) },
    ...SEO_LOCALES.map((l) => ({ hreflang: HREFLANG[l], href: abs(localizedPath(n, l)) })),
    { hreflang: "x-default", href: abs(n) },
  ];
}

/** og:locale de cada idioma (formato com sublinhado). */
export const OG_LOCALE = { en: "en_US", pt: "pt_BR", es: "es_MX" } as const;

/**
 * Nome da imagem de compartilhamento (public/og/<nome>.png) de uma página: "/mortgage/" →
 * "mortgage", "/converters/base64/" → "converters-base64", "/" e páginas sem imagem → "home".
 * As imagens saem de scripts/og-images.ts.
 */
export function ogImageName(path: string): string {
  const n = neutralPath(path);
  if (!pagePaths().includes(n) || n === "/" || n === "/about/") return "home";
  if (n.startsWith("/inflation/")) return "inflation"; // os índices usam a imagem da inflação
  if (n.startsWith("/cpf-cnpj/")) return "cpf-cnpj";
  if (n.startsWith("/labor/")) return "labor";
  return n.replace(/^\/|\/$/g, "").replace(/\//g, "-");
}

/** Todas as páginas neutras (as traduzidas saem de localizedPath). */
export function pagePaths(): string[] {
  return [
    "/",
    "/inflation/",
    ...indices.map((i) => `/inflation/${i.slug}/`),
    "/mortgage/",
    "/fixed-income/",
    "/compound-interest/",
    "/rent-or-buy/",
    "/amortize-or-invest/",
    "/amortize-or-invest/over-time/",
    "/salary/",
    "/clt-vs-pj/",
    "/pj-tax-regime/",
    "/loan/",
    "/consortium/",
    "/consortium/cancel/",
    ...LABOR_MODES.map((m) => `/labor/${m}/`),
    "/cron/",
    "/chmod/",
    "/http-status/",
    "/hash/",
    "/uuid/",
    "/password/",
    "/cpf-cnpj/validate/",
    "/cpf-cnpj/generate/",
    "/subnets/",
    "/about/",
    ...converters.map((c) => `/converters/${c.slug}/`),
    ...dateTools.map((d) => `/date-time/${d.slug}/`),
  ];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * sitemap.xml com as três versões de cada página e os alternates (xhtml:link). `lastmod`
 * (caminho neutro → AAAA-MM-DD) só para páginas com uma data verdadeira de mudança (os dados
 * da renda fixa); as outras ficam sem, em vez de uma data inventada.
 */
export function sitemap(site: string, lastmod: Record<string, string> = {}): string {
  const urls = pagePaths().flatMap((p) =>
    (["en", ...SEO_LOCALES] as const).map((l) => {
      const loc = new URL(localizedPath(p, l), site).toString();
      const alts = alternates(p, site)
        .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${esc(a.href)}"/>`)
        .join("\n");
      const mod = lastmod[p] ? `\n    <lastmod>${esc(lastmod[p])}</lastmod>` : "";
      return `  <url>\n    <loc>${esc(loc)}</loc>${mod}\n${alts}\n  </url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}
