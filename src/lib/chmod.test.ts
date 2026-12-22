import { describe, expect, it } from "vitest";
import { applyExpr, parseAny, parseOctal, parseSymbolic, toChmodExpr, toOctal, toSymbolic } from "./chmod";

describe("octal", () => {
  it("3 ou 4 dígitos, com zero e 0o opcionais", () => {
    expect(parseOctal("755")).toBe(0o755);
    expect(parseOctal("0755")).toBe(0o755);
    expect(parseOctal("4755")).toBe(0o4755);
    expect(parseOctal("0o644")).toBe(0o644);
    expect(parseOctal("789")).toBeNull();
    expect(parseOctal("75")).toBeNull();
    expect(toOctal(0o755)).toBe("755");
    expect(toOctal(0o1777)).toBe("1777");
    expect(toOctal(0o755, 4)).toBe("0755");
  });
});

describe("simbólico (ls -l)", () => {
  it("ida e volta, com e sem o tipo na frente", () => {
    expect(parseSymbolic("rwxr-xr-x")).toBe(0o755);
    expect(parseSymbolic("-rw-r--r--")).toBe(0o644);
    expect(parseSymbolic("drwxrwxrwt")).toBe(0o1777);
    expect(parseSymbolic("-rw-r--r--.")).toBe(0o644); // contexto SELinux do ls
    expect(toSymbolic(0o755)).toBe("rwxr-xr-x");
  });
  it("s/S e t/T: bit especial com e sem o x", () => {
    expect(parseSymbolic("rwsr-xr-x")).toBe(0o4755);
    expect(parseSymbolic("rwSr--r--")).toBe(0o4644);
    expect(parseSymbolic("rwxr-sr-x")).toBe(0o2755);
    expect(parseSymbolic("rwxrwxrwT")).toBe(0o1776);
    for (const m of [0o4755, 0o4644, 0o2755, 0o1777, 0o1776, 0o7000, 0o7777]) expect(parseSymbolic(toSymbolic(m))).toBe(m);
  });
  it("inválido", () => {
    expect(parseSymbolic("rwxr-xr-")).toBeNull();
    expect(parseSymbolic("rwzr-xr-x")).toBeNull();
    expect(parseSymbolic("rwsr-xr-s")).toBeNull(); // s só existe em dono e grupo
  });
});

describe("expressão do chmod", () => {
  it("+, -, = por classe", () => {
    expect(applyExpr(0o644, "u+x")).toBe(0o744);
    expect(applyExpr(0o777, "go-w")).toBe(0o755);
    expect(applyExpr(0o600, "a=rx,u+w")).toBe(0o755);
    expect(applyExpr(0o644, "+x")).toBe(0o755);
    expect(applyExpr(0o640, "o=g")).toBe(0o644);
    expect(applyExpr(0o644, "u=rwx,g=rx,o=")).toBe(0o750);
  });
  it("X: x só para diretório ou quando alguém já tem x", () => {
    expect(applyExpr(0o644, "a+X")).toBe(0o644);
    expect(applyExpr(0o644, "a+X", true)).toBe(0o755);
    expect(applyExpr(0o744, "a+X")).toBe(0o755);
  });
  it("s e t", () => {
    expect(applyExpr(0o755, "u+s")).toBe(0o4755);
    expect(applyExpr(0o755, "g+s")).toBe(0o2755);
    expect(applyExpr(0o777, "+t")).toBe(0o1777);
    expect(applyExpr(0o4755, "u=rwx")).toBe(0o755); // = limpa o setuid de u
  });
  it("bits especiais só mudam pela classe deles, como no GNU chmod", () => {
    expect(applyExpr(0o1755, "o=rx")).toBe(0o755); // o= limpa o sticky
    expect(applyExpr(0o755, "u+t")).toBe(0o755); // t é da classe "outros"
    expect(applyExpr(0o1755, "g-t")).toBe(0o1755);
    expect(applyExpr(0o755, "o+t")).toBe(0o1755);
    // em diretório, setuid e setgid só saem quando citados
    expect(applyExpr(0o2755, "g=rx", true)).toBe(0o2755);
    expect(applyExpr(0o2755, "g=rx", false)).toBe(0o755);
    expect(applyExpr(0o2755, "g-s", true)).toBe(0o755);
  });
  it("erros de sintaxe", () => {
    expect(applyExpr(0o644, "u+q")).toBe("syntax");
    expect(applyExpr(0o644, "u")).toBe("syntax");
    expect(applyExpr(0o644, "u+x,")).toBe("syntax");
  });
  it("modo → expressão que o define inteiro", () => {
    expect(toChmodExpr(0o755)).toBe("u=rwx,g=rx,o=rx");
    expect(toChmodExpr(0o4750)).toBe("u=rwxs,g=rx,o=");
    expect(toChmodExpr(0o1777)).toBe("u=rwx,g=rwx,o=rwxt");
    for (const m of [0o755, 0o4750, 0o1777, 0o2770, 0o0]) expect(applyExpr(0o777, toChmodExpr(m))).toBe(m & ~0o1000 | (m & 0o1000));
  });
});

describe("qualquer formato", () => {
  it("reconhece o que foi digitado", () => {
    expect(parseAny("755")).toEqual({ mode: 0o755, kind: "octal" });
    expect(parseAny("rw-r-----")).toEqual({ mode: 0o640, kind: "symbolic" });
    expect(parseAny("u+x", 0o644)).toEqual({ mode: 0o744, kind: "expr" });
    expect(parseAny("abc")).toBeNull();
  });
});
