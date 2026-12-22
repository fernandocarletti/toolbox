// Confere os tipos do projeto, inclusive os <script> das páginas (`pnpm check`): nem o Vitest nem o
// `astro build` conferem tipos, e o tsc ignora arquivos .astro. Copia src, data e scripts para
// node_modules/.cache/typecheck, extrai cada <script> para um .ts ao lado da página (com as mesmas
// linhas do original) e roda o tsc lá. O frontmatter das páginas fica de fora.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "node_modules/.cache/typecheck");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const dir of ["src", "data", "scripts"]) cpSync(join(root, dir), join(out, dir), { recursive: true });

for (const file of readdirSync(join(out, "src"), { recursive: true, encoding: "utf8" })) {
  if (!file.endsWith(".astro")) continue;
  const path = join(out, "src", file);
  const text = readFileSync(path, "utf8");
  // só <script> no começo da linha e sem atributos: os is:inline e os JSON-LD não são módulos TypeScript
  let n = 0;
  for (const m of text.matchAll(/^<script>\n([\s\S]*?)^<\/script>/gm)) {
    const before = "\n".repeat(text.slice(0, m.index).split("\n").length);
    writeFileSync(path.replace(/\.astro$/, `.astro.${n++}.ts`), `${before}${m[1]}\nexport {};\n`);
  }
}

writeFileSync(
  join(out, "tsconfig.json"),
  JSON.stringify({
    extends: "astro/tsconfigs/strict",
    include: ["src/**/*.ts", "scripts/**/*.ts", "env.d.ts"],
    compilerOptions: { noEmit: true, resolveJsonModule: true, allowImportingTsExtensions: true },
  }),
);
writeFileSync(join(out, "env.d.ts"), '/// <reference types="astro/client" />\n');
const res = spawnSync(join(root, "node_modules/.bin/tsc"), ["-p", out, "--pretty", "false"], { cwd: out, encoding: "utf8" });
process.stdout.write(res.stdout.replace(/\.astro\.\d+\.ts/g, ".astro"));
process.stderr.write(res.stderr);
process.exit(res.status ?? 1);
