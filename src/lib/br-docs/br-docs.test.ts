import { describe, expect, it } from "vitest";
import { check, cnpjCheckDigits, cpfCheckDigits, generateCnpj, generateCpf, type Rand } from "./br-docs";

const seq: Rand = (() => {
  let i = 0;
  return (n) => new Uint8Array(Array.from({ length: n }, () => (i = (i * 73 + 29) % 256)));
})();

describe("CPF", () => {
  it("verificadores", () => {
    expect(cpfCheckDigits("529982247")).toBe("25");
    expect(check("529.982.247-25")).toMatchObject({ kind: "cpf", ok: true, formatted: "529.982.247-25", region: 7 });
  });
  it("verificador errado diz o certo", () => {
    expect(check("52998224724")).toMatchObject({ ok: false, error: "digits", expected: "25" });
  });
  it("todos os dígitos iguais não vale, mesmo passando na conta", () => {
    expect(check("111.111.111-11")).toMatchObject({ ok: false, error: "repeated" });
  });
  it("tamanho e caracteres", () => {
    expect(check("123").error).toBe("length");
    expect(check("5299822472A").error).toBe("chars");
  });
});

describe("CNPJ", () => {
  it("numérico", () => {
    expect(cnpjCheckDigits("112223330001")).toBe("81");
    expect(check("11.222.333/0001-81")).toMatchObject({ kind: "cnpj", ok: true, branch: "0001", alphanumeric: false });
  });
  it("alfanumérico: exemplo da Receita (12.ABC.345/01DE-35)", () => {
    expect(cnpjCheckDigits("12ABC34501DE")).toBe("35");
    expect(check("12.abc.345/01de-35")).toMatchObject({ ok: true, alphanumeric: true, branch: "01DE", formatted: "12.ABC.345/01DE-35" });
  });
  it("verificadores só com dígitos; letras só na raiz e na ordem", () => {
    expect(check("12ABC34501DE3A").error).toBe("chars");
    expect(check("12ABC34501DE36")).toMatchObject({ ok: false, error: "digits", expected: "35" });
  });
  it("todos iguais", () => expect(check("00000000000000").error).toBe("repeated"));
});

describe("gerar", () => {
  it("CPFs gerados são válidos, e a região fixa o 9º dígito", () => {
    for (let i = 0; i < 200; i++) expect(check(generateCpf(seq)).ok).toBe(true);
    expect(generateCpf(seq, 8)[8]).toBe("8");
  });
  it("CNPJs numéricos e alfanuméricos gerados são válidos", () => {
    for (let i = 0; i < 200; i++) {
      const n = check(generateCnpj(seq));
      expect(n.ok && !n.alphanumeric && n.branch === "0001").toBe(true);
      const a = check(generateCnpj(seq, { alphanumeric: true, branch: "0002" }));
      expect(a.ok && a.alphanumeric && a.branch === "0002").toBe(true);
    }
  });
});
