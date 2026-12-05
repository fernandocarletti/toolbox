// Comportamentos comuns a todas as páginas: idioma, copiar com aviso (toast), tema claro/escuro,
// "usadas recentemente" e abas. Importado pelo Base.astro.
import { applyDom, getLocale, onLocaleChange, setLocale, t, tList, type Locale } from "../i18n";
import "../i18n/common";
import { icons } from "./icons";
import { track, trackView } from "./track";
import { pageHref } from "../lib/seo";

let host: HTMLElement | null = null;

/** Aviso curto no rodapé da tela ("Copiado"). */
export function toast(message: string, icon: keyof typeof icons = "check") {
  if (!host) {
    host = document.createElement("div");
    host.className = "toast-host";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    document.body.append(host);
  }
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = icons[icon];
  el.append(message);
  host.append(el);
  setTimeout(() => {
    el.classList.add("out");
    el.addEventListener("animationend", () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400); // sem animação (movimento reduzido)
  }, 1600);
}

/** Copia texto e avisa. `message` é o texto já traduzido (padrão: "Copiado"). */
export async function copyText(text: string, message?: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message ?? t("toast.copied"));
    track("copy", { what: text === location.href ? "link" : "text" });
  } catch {
    toast(t("toast.copyFailed"), "alert");
  }
}

// Qualquer botão com data-copy="texto" ou data-copy-from="id" copia sem script próprio.
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-copy], [data-copy-from]");
  if (!b) return;
  if (b.dataset.copy !== undefined) void copyText(b.dataset.copy);
  else {
    const src = document.getElementById(b.dataset.copyFrom!);
    const text = src instanceof HTMLInputElement || src instanceof HTMLTextAreaElement ? src.value : (src?.textContent ?? "");
    void copyText(text.trim(), b.dataset.copyMessage ? t(b.dataset.copyMessage) : undefined);
  }
});

// ------------------------------------------------------------------ tema
// O script inline do <head> já aplicou a escolha salva antes de pintar.
const THEME_KEY = "toolbox.theme";
function effectiveDark(): boolean {
  const th = document.documentElement.dataset.theme;
  return th ? th === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function syncThemeButton() {
  const b = document.getElementById("theme-toggle");
  if (!b) return;
  const dark = effectiveDark();
  b.setAttribute("aria-pressed", String(dark));
  b.setAttribute("aria-label", t(dark ? "site.theme.light" : "site.theme.dark"));
  b.title = b.getAttribute("aria-label")!;
}
document.getElementById("theme-toggle")?.addEventListener("click", () => {
  const next = effectiveDark() ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* sem armazenamento: vale só para esta visita */
  }
  syncThemeButton();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemeButton);

// ----------------------------------------------------------------- idioma
function syncTitle() {
  const d = document.documentElement;
  if (!d.dataset.titleKey) return;
  const title = t(d.dataset.titleKey, d.dataset.titleParams ? JSON.parse(d.dataset.titleParams) : undefined);
  document.title = d.dataset.titleSuffix ? `${title} · toolbox` : title;
}
// Links entre páginas: o HTML traz os links no idioma em que a página foi gerada (é o que os
// buscadores seguem). No clique, o link vai para o idioma que está na tela: quem escolheu
// inglês numa página /pt/ não volta para o português, e quem lê em português numa página
// neutra cai direto na versão /pt/, já traduzida. Os links de idioma do rodapé trocam o
// idioma na hora, como o seletor.
const retarget = (e: MouseEvent) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
  if (!a || a.target || a.hasAttribute("download")) return;
  const lang = a.dataset.langLink as Locale | undefined;
  if (lang) {
    if (e.type !== "click" || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (lang !== getLocale()) track("lang", { to: lang });
    setLocale(lang);
    return;
  }
  const href = a.getAttribute("href")!;
  const next = pageHref(href, getLocale());
  if (next !== href) a.setAttribute("href", next);
};
document.addEventListener("click", retarget, true);
document.addEventListener("auxclick", retarget, true);
const markLang = () => {
  for (const a of document.querySelectorAll<HTMLElement>("a[data-lang-link]")) {
    if (a.dataset.langLink === getLocale()) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  }
};
markLang();
onLocaleChange(markLang);

const langSelect = document.getElementById("lang-select") as HTMLSelectElement | null;
if (langSelect) {
  langSelect.value = getLocale();
  langSelect.addEventListener("change", () => {
    setLocale(langSelect.value as Locale);
    track("lang", { to: langSelect.value });
  });
}
onLocaleChange(() => {
  syncTitle();
  syncThemeButton();
  if (langSelect) langSelect.value = getLocale();
});

// "Usadas recentemente" da página inicial: as páginas de ferramenta (com cor de categoria)
// se registram aqui, pela chave do título (a página inicial traduz). Só neste navegador.
const d = document.documentElement;
const cat = [...d.classList].find((c) => c.startsWith("cat-"))?.slice(4);
if (cat && d.dataset.titleKey && location.pathname !== "/") {
  try {
    const key = "toolbox.recent";
    const list = (JSON.parse(localStorage.getItem(key) ?? "[]") as { key?: string; href: string; cat: string }[]).filter(
      (r) => r.href !== location.pathname && r.key,
    );
    list.unshift({ key: d.dataset.titleKey, href: location.pathname, cat });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* sem armazenamento */
  }
}

// Abas que não cabem na tela (celular) rolam de lado: mantém a aba ativa à vista.
export function revealActiveTab(nav: Element | null) {
  if (!(nav instanceof HTMLElement) || nav.scrollWidth <= nav.clientWidth) return;
  const a = nav.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
  if (a) nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2;
}

// Traduz o HTML do build e mostra a página. Os scripts de página (módulos) registram os
// próprios dicionários e podem rodar depois deste; por isso traduz de novo no
// DOMContentLoaded, que só dispara depois de todos os módulos, e só então mostra a página.
applyDom();
syncTitle();
syncThemeButton();
function ready() {
  applyDom();
  syncTitle();
  for (const nav of document.querySelectorAll("nav.tabs")) revealActiveTab(nav);
  d.classList.remove("i18n-pending");
}
// Módulos rodam com o documento já "interactive", antes do DOMContentLoaded: não dá para
// usar readyState como sinal. Espera o evento (ou o load, se ele já tiver passado).
let shown = false;
const once = () => {
  if (shown) return;
  shown = true;
  ready();
};
document.addEventListener("DOMContentLoaded", once, { once: true });
window.addEventListener("load", once, { once: true });
if (document.readyState === "complete") once();

// Contagem de uso (src/scripts/track.ts): a página aberta e, nas ferramentas, a primeira
// interação de verdade dentro do conteúdo (uma vez por vista; track() descarta as repetidas):
// tecla que escreve num campo, colar, soltar um arquivo, escolher num select/caixa/arquivo/data/
// número (no celular esses abrem um seletor, sem tecla), clicar num botão. "change" em campo de
// texto e "input" ficam de fora: o preenchimento automático do navegador dispara os dois sem
// ninguém mexer (e ele não preenche data, hora nem número).
trackView();
if ([...document.documentElement.classList].some((c) => c.startsWith("cat-"))) {
  const main = document.querySelector("main");
  const field = "input, textarea, select, [contenteditable]";
  const used = (e: Event) => {
    if (!e.isTrusted) return;
    const el = e.target as HTMLElement;
    if (e.type === "keydown" || e.type === "paste") {
      if (!el.closest(field)) return;
      // atalhos (Ctrl/Cmd+R, +K…), F1–F12 e teclas de navegação (Tab, setas, Page…) não são usar
      const ke = e as KeyboardEvent;
      if (e.type === "keydown" && (ke.ctrlKey || ke.metaKey || ke.altKey || /^(F\d+|Tab|Shift|Control|Alt|Meta|Escape|CapsLock|ContextMenu|Arrow\w+|Page\w+|Home|End|Insert)$/.test(ke.key))) return;
    } else if (e.type === "change") {
      const i = el as HTMLInputElement;
      if (!(el instanceof HTMLSelectElement) && !["checkbox", "radio", "file", "date", "time", "datetime-local", "month", "week", "number", "range", "color"].includes(i.type)) return;
    } else if (e.type === "drop") {
      if (!(e as DragEvent).dataTransfer?.files.length) return;
    } else if (e.type === "click" && !el.closest("button")) return;
    track("use");
  };
  for (const type of ["keydown", "paste", "drop", "change", "click"]) main?.addEventListener(type, used, true);
}

/** Troca a lista "Como funciona" (components/Guide.astro) ao mudar de sub-página sem recarregar. */
export function renderGuide(listKey: string): void {
  const ul = document.getElementById("guide-list");
  if (!ul) return;
  ul.dataset.list = listKey;
  ul.replaceChildren(
    ...tList(listKey).map((x) => {
      const li = document.createElement("li");
      li.textContent = x;
      return li;
    }),
  );
}
