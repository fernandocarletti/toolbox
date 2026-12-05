// Comportamentos comuns a todas as páginas: idioma, copiar com aviso (toast), tema claro/escuro,
// "usadas recentemente" e abas. Importado pelo Base.astro.
import { applyDom, getLocale, onLocaleChange, setLocale, t, type Locale } from "../i18n";
import "../i18n/common";
import { icons } from "./icons";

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
  const title = t(d.dataset.titleKey);
  document.title = d.dataset.titleSuffix ? `${title} · toolbox` : title;
}
const langSelect = document.getElementById("lang-select") as HTMLSelectElement | null;
if (langSelect) {
  langSelect.value = getLocale();
  langSelect.addEventListener("change", () => setLocale(langSelect.value as Locale));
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
