// Contagem de uso anônima (ver src/lib/analytics.ts): manda um evento pequeno para /e, no
// próprio domínio. Sem cookie, sem identificador, nada do que foi digitado. Vai com
// fetch(keepalive) e referrerPolicy "strict-origin", não sendBeacon: várias ferramentas guardam
// os valores digitados na URL (?s=12345…), e o sendBeacon levaria o endereço inteiro no Referer.
// Cada evento igual vai no máximo uma vez por página vista (uma troca de sub-página sem
// recarregar, como entre conversores, conta como nova vista), e no máximo MAX por vista. Não manda
// nada no `astro dev` nem com Global Privacy Control / Do Not Track ligados.
import { refOf, toolOf, type Device, type EventName, type Payload } from "../lib/analytics";
import { getLocale } from "../i18n";

const MAX = 20;
const seen = new Set<string>();
let viewPath = "";

// toque como meio principal = celular/tablet (o iPad se apresenta como Mac no User-Agent)
const device = (): Device => (matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0 ? "mobile" : "desktop");

const off = (): boolean => {
  if (import.meta.env.DEV) return true;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || navigator.doNotTrack === "1" || typeof fetch !== "function";
};

export function track(name: EventName, props: Record<string, string> = {}): void {
  try {
    if (off() || seen.size >= MAX) return;
    const key = `${name}|${JSON.stringify(props)}`;
    if (seen.has(key)) return;
    seen.add(key);
    const { tool, sub } = toolOf(location.pathname);
    const body: Payload = { n: name, t: tool, l: getLocale(), ...(name === "view" ? { d: device() } : {}), ...(sub ? { s: sub } : {}), ...(Object.keys(props).length ? { p: props } : {}) };
    // text/plain: pedido "simples", sem pré-verificação. "strict-origin": o Referer leva só a
    // origem (nunca a URL com os valores) e o Origin continua indo, mesmo se o navegador estiver
    // configurado para não mandar referência. keepalive: sai mesmo se a página fechar em seguida.
    void fetch("/e", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "text/plain" },
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "strict-origin",
    }).catch(() => {});
  } catch {
    // contagem nunca atrapalha a página
  }
}

/** Página aberta (chamado pelo ui.ts ao carregar). */
export function trackView(): void {
  viewPath = location.pathname;
  track("view", { ref: refOf(document.referrer, location.hostname) });
}

/**
 * Troca de sub-página sem recarregar (conversores, datas: pushState ou Voltar). Se o caminho
 * mudou, começa uma vista nova: zera os repetidos e manda `view` (sem referência: veio do site).
 */
export function trackNav(): void {
  // viewPath vazio: a página ainda está carregando, e a vista inicial é do trackView()
  if (!viewPath || location.pathname === viewPath) return;
  viewPath = location.pathname;
  seen.clear();
  track("view", { ref: "" });
}

// página restaurada do cache de Voltar/Avançar: os módulos não rodam de novo, então conta aqui
addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  seen.clear();
  track("view", { ref: "" });
});
