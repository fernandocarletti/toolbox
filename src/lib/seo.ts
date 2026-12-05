// Busca: cada página existe na URL neutra (inglês no HTML; o navegador escolhe o idioma) e
// em /pt/… e /es/… (já traduzidas no build). As três se apontam por hreflang e entram no
// sitemap. Sem dependências de Astro, para testar.
import { converters } from "./converters/registry";
import { dateTools } from "./datetime/tools";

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

/** Todas as páginas neutras (as traduzidas saem de localizedPath). */
export function pagePaths(): string[] {
  return [
    "/",
    "/inflation/",
    "/mortgage/",
    "/fixed-income/",
    "/rent-or-buy/",
    "/salary/",
    "/cron/",
    "/hash/",
    "/uuid/",
    "/cpf-cnpj/",
    "/subnets/",
    ...converters.map((c) => `/converters/${c.slug}/`),
    ...dateTools.map((d) => `/date-time/${d.slug}/`),
  ];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** sitemap.xml com as três versões de cada página e os alternates (xhtml:link). */
export function sitemap(site: string): string {
  const urls = pagePaths().flatMap((p) =>
    (["en", ...SEO_LOCALES] as const).map((l) => {
      const loc = new URL(localizedPath(p, l), site).toString();
      const alts = alternates(p, site)
        .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${esc(a.href)}"/>`)
        .join("\n");
      return `  <url>\n    <loc>${esc(loc)}</loc>\n${alts}\n  </url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}
