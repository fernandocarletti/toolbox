// Gera as imagens de compartilhamento (Open Graph, 1200×630) em public/og/, uma por página
// (ferramenta, conversor, ferramenta de data e a inicial). Roda à mão quando um título muda:
//
//   pnpm og:images
//
// Usa o Chromium do sistema em modo headless (screenshot de um cartão HTML com a fonte Inter
// do próprio projeto e o ícone Tabler da ferramenta): nenhuma dependência nova. As imagens
// vão versionadas no repositório. O nome de cada arquivo sai de ogImageName() (src/lib/seo.ts).
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const out = join(root, "public", "og");

// cores das categorias (as mesmas de src/styles/global.css, tema claro)
const COLORS = {
  fin: { main: "#0f6e56", soft: "#e1f5ee", text: "#085041" },
  dev: { main: "#534ab7", soft: "#eeedfe", text: "#3c3489" },
  date: { main: "#b5491f", soft: "#faece7", text: "#712b13" },
  site: { main: "#2f6b4f", soft: "#e1f5ee", text: "#1f1e1b" },
} as const;

// Uma imagem serve aos três idiomas: ferramentas só do Brasil em português, as de
// desenvolvedor em inglês (os nomes são os mesmos em toda parte).
const IMAGES: { name: string; icon: string; color: keyof typeof COLORS; title: string; sub: string }[] = [
  { name: "inflation", icon: "trending-up", color: "fin", title: "Correção monetária", sub: "IPCA · IGP-M · INPC · CPI · HICP" },
  { name: "mortgage", icon: "home-dollar", color: "fin", title: "Financiamento imobiliário", sub: "SAC e PRICE · seguros · TR · CET" },
  { name: "fixed-income", icon: "pig-money", color: "fin", title: "Renda fixa", sub: "CDB · LCI/LCA · Tesouro · regras de 2027" },
  { name: "rent-or-buy", icon: "home-question", color: "fin", title: "Alugar ou comprar?", sub: "Patrimônio ano a ano, alugando ou financiando" },
  { name: "amortize-or-invest", icon: "arrows-split", color: "fin", title: "Amortizar ou investir?", sub: "Financiamento × Tesouro Direto · com as taxas de hoje" },
  { name: "amortize-or-invest-over-time", icon: "chart-line", color: "fin", title: "Amortizar ou investir, ano a ano", sub: "Patrimônio até o fim do prazo · já com IR" },
  { name: "salary", icon: "cash", color: "fin", title: "Salário líquido CLT", sub: "INSS e IR 2026 · 13º · férias · FGTS" },
  { name: "clt-vs-pj", icon: "scale", color: "fin", title: "CLT ou PJ?", sub: "Simples Nacional · Lucro Presumido · Fator R · 2026" },
  { name: "pj-tax-regime", icon: "receipt-tax", color: "fin", title: "Simples ou Presumido?", sub: "Regime tributário para PJ · Fator R · 2026" },
  { name: "compound-interest", icon: "coins", color: "fin", title: "Juros compostos", sub: "Quanto investir por mês · metas · inflação" },
  { name: "consortium", icon: "users-dollar", color: "fin", title: "Simulador de consórcio", sub: "Custo real · lance · vale a pena?" },
  { name: "consortium-cancel", icon: "door-exit", color: "fin", title: "Cancelar consórcio", sub: "Quanto volta, quando volta e quanto você perde" },
  { name: "loan", icon: "car", color: "fin", title: "Financiamento de veículo", sub: "Empréstimo pessoal · parcela · IOF · CET" },
  { name: "labor", icon: "briefcase", color: "fin", title: "Rescisão, férias e 13º", sub: "CLT · aviso prévio · FGTS · 2026" },
  { name: "http-status", icon: "world-code", color: "dev", title: "HTTP status codes", sub: "200 · 301 · 404 · 429 · 503 · every code explained" },
  { name: "chmod", icon: "lock-cog", color: "dev", title: "chmod calculator", sub: "755 · rwxr-xr-x · u+x · setuid · sticky" },
  { name: "cron", icon: "clock-cog", color: "dev", title: "Cron expressions", sub: "crontab · systemd OnCalendar · next runs" },
  { name: "hash", icon: "fingerprint", color: "dev", title: "Hash generator", sub: "MD5 · SHA-256 · SHA-512 · BLAKE3 · HMAC" },
  { name: "password", icon: "password", color: "dev", title: "Password generator", sub: "Strong passwords · passphrases · entropy" },
  { name: "uuid", icon: "id", color: "dev", title: "UUID generator", sub: "v4 · v7 · every version · decoder" },
  { name: "cpf-cnpj", icon: "id-badge-2", color: "dev", title: "CPF e CNPJ", sub: "Validar e gerar · CNPJ alfanumérico" },
  { name: "subnets", icon: "network", color: "dev", title: "Subnet calculator", sub: "VPC · CIDR · AWS · Azure · GCP" },
  { name: "converters-json-yaml", icon: "arrows-exchange", color: "dev", title: "JSON ↔ YAML", sub: "Convert both ways, as you type" },
  { name: "converters-csv-json", icon: "arrows-exchange", color: "dev", title: "CSV ↔ JSON", sub: "Spreadsheet rows to JSON and back, as you type" },
  { name: "converters-base64", icon: "arrows-exchange", color: "dev", title: "Base64", sub: "Encode and decode · UTF-8 · URL-safe" },
  { name: "converters-url", icon: "arrows-exchange", color: "dev", title: "URL encode", sub: "Percent-encoding, both ways" },
  { name: "date-time-timestamp", icon: "clock-hour-4", color: "date", title: "Unix timestamp", sub: "Epoch ↔ date, in any time zone" },
  { name: "date-time-difference", icon: "calendar-stats", color: "date", title: "Date difference", sub: "Days, business days and deadlines" },
  { name: "date-time-time-zones", icon: "world", color: "date", title: "Time zones", sub: "Find a meeting time across cities" },
];

// cartão da página inicial: o site em uma imagem (logo, idiomas e as ferramentas)
const HOME_CHIPS: [keyof typeof COLORS, string, string][] = [
  ["fin", "home-dollar", "Financiamento"],
  ["fin", "cash", "Salário CLT"],
  ["fin", "trending-up", "IPCA · IGP-M"],
  ["fin", "pig-money", "Renda fixa"],
  ["dev", "arrows-exchange", "JSON ↔ YAML"],
  ["dev", "id", "UUID"],
  ["dev", "clock-cog", "Cron"],
  ["dev", "network", "Sub-redes"],
  ["dev", "fingerprint", "Hash"],
  ["dev", "id-badge-2", "CPF / CNPJ"],
  ["date", "clock-hour-4", "Timestamp"],
  ["date", "world", "Fusos horários"],
];

const font = require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
const icon = (name: string, size = 150, stroke = 1.6) =>
  readFileSync(require.resolve(`@tabler/icons/outline/${name}.svg`), "utf8")
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, "")
    .replace(/width="24"/, `width="${size}"`)
    .replace(/height="24"/, `height="${size}"`)
    .replace(/stroke-width="2"/, `stroke-width="${stroke}"`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function card(img: (typeof IMAGES)[number]): string {
  const c = COLORS[img.color];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url("file://${font}") format("woff2"); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; }
body { font-family: Inter, sans-serif; background: #f6f4ef; color: #1f1e1b; padding: 0 88px 40px; display: flex; flex-direction: column; justify-content: center; border-top: 14px solid ${c.main}; position: relative; }
.top { display: flex; align-items: center; gap: 48px; }
.icon { width: 220px; height: 220px; border-radius: 40px; background: ${c.soft}; color: ${c.main}; display: grid; place-items: center; flex: none; }
h1 { font-size: ${img.title.length > 20 ? 72 : 88}px; font-weight: 750; letter-spacing: -0.02em; line-height: 1.05; }
p { font-size: 34px; color: #5f5d57; margin-top: 22px; line-height: 1.3; }
.foot { position: absolute; left: 88px; bottom: 64px; display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 600; color: ${c.text}; }
.dot { width: 18px; height: 18px; border-radius: 5px; background: ${c.main}; }
</style></head><body>
<div class="top"><div class="icon">${icon(img.icon)}</div><div><h1>${esc(img.title)}</h1><p>${esc(img.sub)}</p></div></div>
<div class="foot"><span class="dot"></span>toolbox.carletti.dev</div>
</body></html>`;
}

function homeCard(): string {
  const chips = HOME_CHIPS.map(
    ([c, i, label]) => `<div class="chip" style="background:${COLORS[c].soft};color:${COLORS[c].main}">${icon(i, 28, 2)}<span>${esc(label)}</span></div>`,
  ).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url("file://${font}") format("woff2"); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; }
body { font-family: Inter, sans-serif; background: #f6f4ef; color: #1f1e1b; padding: 64px 80px; border-top: 14px solid ${COLORS.site.main}; position: relative; }
.head { display: flex; align-items: center; gap: 28px; }
.logo { width: 96px; height: 96px; border-radius: 22px; background: ${COLORS.site.main}; color: #fff; display: grid; place-items: center; }
h1 { font-size: 76px; font-weight: 750; letter-spacing: -0.02em; line-height: 1; }
.tag { font-size: 28px; color: #5f5d57; margin-top: 10px; }
.chips { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 44px; }
.chip { display: flex; align-items: center; gap: 10px; padding: 10px 18px 10px 14px; border-radius: 14px; font-size: 25px; font-weight: 600; }
.foot { position: absolute; left: 80px; right: 80px; bottom: 52px; display: flex; justify-content: space-between; font-size: 26px; color: #5f5d57; }
.foot b { color: #1f1e1b; }
</style></head><body>
<div class="head"><div class="logo">${icon("briefcase", 58, 2)}</div>
<div><h1>toolbox</h1><div class="tag">Calculadoras e ferramentas grátis · português · English · español</div></div></div>
<div class="chips">${chips}</div>
<div class="foot"><span>Sem anúncio · sem cadastro · roda no navegador</span><b>toolbox.carletti.dev</b></div>
</body></html>`;
}

mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "og-"));
for (const img of [{ name: "home", html: homeCard() }, ...IMAGES.map((x) => ({ name: x.name, html: card(x) }))]) {
  const html = join(tmp, `${img.name}.html`);
  writeFileSync(html, img.html);
  const png = join(out, `${img.name}.png`);
  execFileSync("chromium", ["--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1200,630", `--screenshot=${png}`, `file://${html}`], {
    stdio: "ignore",
  });
  console.log(`public/og/${img.name}.png`);
}
