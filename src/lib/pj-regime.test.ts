import { describe, expect, it } from "vitest";
import { pjYear } from "./clt-pj";
import { bestOption, netShare, regimeOptions, switchPoints } from "./pj-regime";

// R$ 15 mil por mês, contador R$ 300 no Simples e R$ 600 no Presumido, ISS de 5%
const base = { invoice: 15_000, accountantSimples: 300, accountantPresumido: 600 };

describe("opções de regime", () => {
  it("Fator R: Anexo III com 28%, Anexo V com o mínimo e Presumido, da melhor para a pior", () => {
    const o = regimeOptions(base);
    expect(o.map((x) => x.id)).toEqual(["simples-iii", "simples-v", "presumido"]);
    expect(o[0].year.net).toBe(160_056); // mesmos números do CLT x PJ
    expect(o[1].year.net).toBe(146_360.28);
    // Presumido com ISS de 5% e contador de R$ 600: 140.975,88 (contador de 300) − 3.600
    expect(o[2].year.net).toBe(137_375.88);
    expect(o[2].year.accountant).toBe(7_200);
  });
  it("cada opção é a conta do CLT x PJ com o seu pró-labore", () => {
    const o = regimeOptions({ ...base, iss: 0.02 });
    const p = o.find((x) => x.id === "presumido")!;
    expect(p.year).toEqual(pjYear({ invoice: 15_000, accountant: 600, iss: 0.02, regime: "presumido", proLabore: "minimum" }));
  });
  it("receita baixa: o mínimo já fecha o Fator R, e o Anexo V não aparece", () => {
    const o = regimeOptions({ ...base, invoice: 5_000 });
    expect(o.map((x) => x.id).sort()).toEqual(["presumido", "simples-iii"]);
    expect(netShare({ ...base }, 5_000)["simples-v"]).toBe(netShare({ ...base }, 5_000)["simples-iii"]);
  });
  it("sempre Anexo III: só ele e o Presumido", () => {
    expect(regimeOptions({ ...base, activity: "iii" }).map((x) => x.id).sort()).toEqual(["presumido", "simples-iii"]);
  });
  it("pró-labore fixo: o anexo sai do Fator R desse valor", () => {
    expect(regimeOptions({ ...base, proLabore: 5_000 }).find((x) => x.id.startsWith("simples"))!.id).toBe("simples-iii"); // 33%
    expect(regimeOptions({ ...base, proLabore: 3_000 }).find((x) => x.id.startsWith("simples"))!.id).toBe("simples-v"); // 20%
  });
  it("acima do teto do Simples só o Presumido vale", () => {
    const o = regimeOptions({ ...base, invoice: 500_000 });
    expect(o[0].id).toBe("presumido");
    expect(o.filter((x) => x.available).map((x) => x.id)).toEqual(["presumido"]);
  });
});

describe("onde a melhor opção muda", () => {
  it("com ISS de 2% e o mesmo contador, o Presumido passa o Anexo III perto de R$ 30 mil", () => {
    const i = { ...base, accountantPresumido: 300, iss: 0.02 };
    const s = switchPoints(i);
    const toPresumido = s.find((x) => x.to === "presumido")!;
    expect(toPresumido.from).toBe("simples-iii");
    expect(toPresumido.invoice).toBeGreaterThan(20_000);
    expect(toPresumido.invoice).toBeLessThan(30_000);
    // a troca é de verdade: R$ 1 antes ainda é o Simples, no ponto já é o Presumido
    expect(bestOption({ ...i, invoice: toPresumido.invoice - 1 }).id).toBe("simples-iii");
    expect(bestOption({ ...i, invoice: toPresumido.invoice }).id).toBe("presumido");
  });
  it("exportando, o Presumido ganha antes: perde 5,65% da receita (PIS, COFINS, ISS), o Simples só a parte deles no DAS", () => {
    const local = switchPoints({ ...base, iss: 0.02 }).find((x) => x.to === "presumido")!.invoice;
    const exp = switchPoints({ ...base, iss: 0.02, export: true }).find((x) => x.to === "presumido")!.invoice;
    expect(exp).toBeLessThan(local);
  });
});
