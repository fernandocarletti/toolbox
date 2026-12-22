// Permissões de arquivo Unix (chmod): octal ↔ simbólico (estilo `ls -l`) ↔ expressão do chmod,
// com os bits especiais (setuid, setgid, sticky). Sem DOM, sem texto.
//
// - Octal: 3 ou 4 dígitos 0–7 ("755", "0755", "4755"); o dígito extra é setuid (4), setgid (2),
//   sticky (1).
// - Simbólico (ls -l): 9 caracteres rwx (com um tipo de arquivo opcional na frente, "-", "d"…);
//   no x de dono/grupo/outros, "s"/"t" = bit especial com x, "S"/"T" = bit especial sem x.
// - Expressão do chmod (POSIX): "u+x", "go-w", "a=rx,u+w", "+x", "u=g"; aplicada a um modo.
//   Sem "quem" (ex. "+x") vale para todos, mas o chmod real ainda aplica a umask nesse caso: a
//   página avisa. X (maiúsculo) = x só se for diretório ou se alguém já tiver x.

export type Who = "u" | "g" | "o";
export const WHO: Who[] = ["u", "g", "o"];

/** Modo de 12 bits: especiais (setuid 0o4000, setgid 0o2000, sticky 0o1000) + rwx de u, g, o. */
export type Mode = number;

export const SETUID = 0o4000;
export const SETGID = 0o2000;
export const STICKY = 0o1000;

const SHIFT: Record<Who, number> = { u: 6, g: 3, o: 0 };
const SPECIAL: Record<Who, number> = { u: SETUID, g: SETGID, o: STICKY };

/** "755", "0755", "4755", "00755" → modo; null se não for octal de 3 ou 4 dígitos. */
export function parseOctal(s: string): Mode | null {
  const t = s.trim().replace(/^0o/i, "");
  if (!/^[0-7]{3,5}$/.test(t)) return null;
  const v = parseInt(t, 8);
  return v <= 0o7777 ? v : null;
}

export function toOctal(m: Mode, digits: 3 | 4 = m & 0o7000 ? 4 : 3): string {
  return m.toString(8).padStart(digits, "0");
}

/** "rwxr-xr-x" ou "-rwsr-xr-x" (tipo na frente) → modo; null se não for. */
export function parseSymbolic(s: string): Mode | null {
  let t = s.trim();
  if (t.length === 10) t = t.slice(1); // tipo de arquivo (-, d, l, c, b, p, s)
  if (t.length === 11 && /[.+@]$/.test(t)) t = t.slice(1, 10); // ACL/SELinux no fim do ls
  if (!/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(t)) return null;
  let m = 0;
  WHO.forEach((w, i) => {
    const [r, wr, x] = t.slice(i * 3, i * 3 + 3);
    if (r === "r") m |= 4 << SHIFT[w];
    if (wr === "w") m |= 2 << SHIFT[w];
    if (x === "x" || x === "s" || x === "t") m |= 1 << SHIFT[w];
    if (x === "s" || x === "S") m |= w === "u" ? SETUID : SETGID;
    if (x === "t" || x === "T") m |= STICKY;
  });
  return m;
}

/** Modo → "rwxr-xr-x" (com s/S/t/T nos bits especiais). */
export function toSymbolic(m: Mode): string {
  return WHO.map((w) => {
    const b = (m >> SHIFT[w]) & 7;
    const special = w === "u" ? m & SETUID : w === "g" ? m & SETGID : m & STICKY;
    const x = b & 1;
    const xc = special ? (w === "o" ? (x ? "t" : "T") : x ? "s" : "S") : x ? "x" : "-";
    return (b & 4 ? "r" : "-") + (b & 2 ? "w" : "-") + xc;
  }).join("");
}

/** Bits de rwx (0–7) de quem. */
export const bitsOf = (m: Mode, w: Who) => (m >> SHIFT[w]) & 7;

/** Modo → expressão do chmod que define tudo: "u=rwx,g=rx,o=rx" (+ s/t quando houver). */
export function toChmodExpr(m: Mode): string {
  return WHO.map((w) => {
    const b = bitsOf(m, w);
    let p = (b & 4 ? "r" : "") + (b & 2 ? "w" : "") + (b & 1 ? "x" : "");
    if ((w === "u" && m & SETUID) || (w === "g" && m & SETGID)) p += "s";
    if (w === "o" && m & STICKY) p += "t";
    return `${w}=${p}`;
  }).join(",");
}

export type ExprError = "syntax";

/**
 * Aplica uma expressão do chmod (POSIX, cláusulas separadas por vírgula) a um modo. `dir` diz se
 * é diretório (para o X). Devolve o novo modo ou "syntax".
 */
export function applyExpr(mode: Mode, expr: string, dir = false): Mode | ExprError {
  let m = mode;
  const clauses = expr.replace(/\s+/g, "").split(",");
  if (!clauses.length || clauses.some((c) => !c)) return "syntax";
  for (const clause of clauses) {
    const mm = /^([ugoa]*)((?:[-+=](?:[ugo]|[rwxXst]*))+)$/.exec(clause);
    if (!mm) return "syntax";
    const who: Who[] = !mm[1] || mm[1].includes("a") ? WHO : WHO.filter((w) => mm[1].includes(w));
    for (const [, op, perms] of mm[2].matchAll(/([-+=])([ugo]|[rwxXst]*)/g)) {
      // como o mode_adjust do GNU: cada classe tem o seu bit especial (u: setuid, g: setgid,
      // o: sticky), e uma cláusula só mexe nos bits das classes citadas
      let value = 0;
      if (/^[ugo]$/.test(perms)) value = bitsOf(m, perms as Who) * 0o111; // copiadas de outra classe ("u=g")
      else {
        if (perms.includes("r")) value |= 0o444;
        if (perms.includes("w")) value |= 0o222;
        if (perms.includes("x")) value |= 0o111;
        if (perms.includes("s")) value |= SETUID | SETGID;
        if (perms.includes("t")) value |= STICKY;
      }
      let affected = 0;
      for (const w of who) affected |= (7 << SHIFT[w]) | SPECIAL[w];
      // em diretório, setuid e setgid só mudam quando a cláusula os cita
      const keep = dir ? (SETUID | SETGID) & ~(affected & value) : 0;
      if (perms.includes("X") && (dir || m & 0o111)) value |= 0o111;
      value &= affected & ~keep;
      if (op === "+") m |= value;
      else if (op === "-") m &= ~value;
      else m = (m & (~affected | keep)) | value;
    }
  }
  return m;
}

/** O que digitaram: octal, simbólico ou expressão (aplicada a `base`). */
export function parseAny(s: string, base: Mode = 0o644, dir = false): { mode: Mode; kind: "octal" | "symbolic" | "expr" } | null {
  const o = parseOctal(s);
  if (o !== null) return { mode: o, kind: "octal" };
  const y = parseSymbolic(s);
  if (y !== null) return { mode: y, kind: "symbolic" };
  const e = applyExpr(base, s, dir);
  if (typeof e === "number") return { mode: e, kind: "expr" };
  return null;
}

/** Atalhos comuns, com o que cada um costuma ser. */
export const PRESETS: { mode: Mode; key: string }[] = [
  { mode: 0o644, key: "file" },
  { mode: 0o755, key: "exec" },
  { mode: 0o600, key: "private" },
  { mode: 0o700, key: "privateDir" },
  { mode: 0o400, key: "readonly" },
  { mode: 0o664, key: "group" },
  { mode: 0o775, key: "groupDir" },
  { mode: 0o1777, key: "tmp" },
  { mode: 0o777, key: "all" },
];
