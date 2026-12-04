// Comportamentos comuns a todas as páginas: copiar com aviso (toast) e tema claro/escuro.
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

/** Copia texto e avisa. */
export async function copyText(text: string, message = "Copiado") {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast("Não deu para copiar", "alert");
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
    void copyText(text.trim(), b.dataset.copyMessage);
  }
});

// Tema: o script inline do <head> já aplicou a escolha salva antes de pintar.
const THEME_KEY = "toolbox.theme";
function effectiveDark(): boolean {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function syncThemeButton() {
  const b = document.getElementById("theme-toggle");
  if (!b) return;
  const dark = effectiveDark();
  b.setAttribute("aria-pressed", String(dark));
  b.setAttribute("aria-label", dark ? "Usar tema claro" : "Usar tema escuro");
  b.title = dark ? "Tema claro" : "Tema escuro";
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
syncThemeButton();

// "Usadas recentemente" da página inicial: as páginas de ferramenta (com cor de
// categoria) se registram aqui. Fica só neste navegador.
const cat = [...document.documentElement.classList].find((c) => c.startsWith("cat-"))?.slice(4);
const h1 = document.querySelector("h1")?.textContent?.trim();
if (cat && h1 && location.pathname !== "/") {
  try {
    const key = "toolbox.recent";
    const list = (JSON.parse(localStorage.getItem(key) ?? "[]") as { label: string; href: string; cat: string }[]).filter(
      (r) => r.href !== location.pathname,
    );
    list.unshift({ label: h1, href: location.pathname, cat });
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
for (const nav of document.querySelectorAll("nav.tabs")) revealActiveTab(nav);
