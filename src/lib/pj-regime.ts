// Qual regime tributário compensa para quem já é PJ (/pj-tax-regime/): as opções realistas de uma
// empresa de um sócio que presta serviço (Simples no Anexo III com o Fator R, Simples no Anexo V
// com o pró-labore mínimo, Lucro Presumido), cada uma com o seu pró-labore e o seu contador, e o
// faturamento em que a melhor opção muda. As contas de cada opção são as do CLT x PJ
// (pjYear em src/lib/clt-pj.ts). Sem DOM, sem texto.
// Fora: MEI (software e TI não podem ser MEI) e Lucro Real (depende dos custos de verdade; para
// um sócio que presta serviço quase nunca ganha, com PIS/COFINS de 9,25% e poucos créditos).
import { pjYear, type Activity, type PjInput, type PjYear } from "./clt-pj";

export type OptionId = "simples-iii" | "simples-v" | "presumido";

export interface RegimeInput {
  /** Faturamento por mês trabalhado. */
  invoice: number;
  months?: number;
  activity?: Activity;
  /** Contador por mês em cada regime (no Presumido costuma custar mais). */
  accountantSimples?: number;
  accountantPresumido?: number;
  other?: number;
  dependents?: number;
  iss?: number;
  export?: boolean;
  /** Pró-labore mensal fixo para todas as opções; sem ele, cada opção usa o seu (28% ou mínimo). */
  proLabore?: number;
}

export interface RegimeOption {
  id: OptionId;
  year: PjYear;
  /** O Simples acima do teto não vale (a opção fica fora do ranking). */
  available: boolean;
}

function pjInput(i: RegimeInput, regime: "simples" | "presumido"): PjInput {
  return {
    invoice: i.invoice,
    months: i.months,
    activity: i.activity,
    accountant: regime === "simples" ? i.accountantSimples : i.accountantPresumido,
    other: i.other,
    dependents: i.dependents,
    iss: i.iss,
    export: i.export,
    regime,
  };
}

/**
 * As opções, da que deixa mais para a que deixa menos (as indisponíveis no fim). Com o Fator R:
 * Anexo III com pró-labore de 28% e Anexo V com o mínimo; se o mínimo já passa de 28% (receita
 * baixa) as duas são a mesma e fica só a do Anexo III. Sempre Anexo III: só ela. Com pró-labore
 * fixo, o Simples vira uma opção só (o anexo sai do Fator R desse valor).
 */
export function regimeOptions(i: RegimeInput): RegimeOption[] {
  const fixed = i.proLabore !== undefined ? { monthly: i.proLabore } : undefined;
  const simples = (pl: PjInput["proLabore"]) => pjYear({ ...pjInput(i, "simples"), proLabore: pl });
  const list: { id: OptionId; year: PjYear }[] = [];
  if (fixed) {
    const y = simples(fixed);
    list.push({ id: y.annex === "III" ? "simples-iii" : "simples-v", year: y });
  } else if (i.activity === "iii") {
    list.push({ id: "simples-iii", year: simples("minimum") });
  } else {
    const iii = simples("fator-r");
    const v = simples("minimum");
    list.push({ id: "simples-iii", year: iii });
    if (v.annex === "V") list.push({ id: "simples-v", year: v });
  }
  list.push({ id: "presumido", year: pjYear({ ...pjInput(i, "presumido"), proLabore: fixed ?? "minimum" }) });
  return list
    .map((o) => ({ ...o, available: !(o.year.regime === "simples" && o.year.overLimit) }))
    .sort((a, b) => Number(b.available) - Number(a.available) || b.year.net - a.year.net);
}

/** A melhor opção disponível. */
export function bestOption(i: RegimeInput): RegimeOption {
  return regimeOptions(i)[0];
}

export interface Switch {
  /** Faturamento mensal a partir do qual `to` passa a deixar mais que `from` (arredondado a R$ 1). */
  invoice: number;
  from: OptionId;
  to: OptionId;
}

/**
 * Onde a melhor opção muda, entre `lo` e `hi` de faturamento mensal: varre em passos de 2% e
 * refina cada troca por bisseção até R$ 1.
 */
export function switchPoints(i: RegimeInput, lo = 1_000, hi = 400_000): Switch[] {
  const best = (invoice: number) => bestOption({ ...i, invoice }).id;
  const out: Switch[] = [];
  let a = lo;
  let ba = best(a);
  while (a < hi) {
    const b = Math.min(hi, a * 1.02);
    const bb = best(b);
    if (bb !== ba) {
      let l = a;
      let r = b;
      while (r - l > 1) {
        const m = (l + r) / 2;
        if (best(m) === ba) l = m;
        else r = m;
      }
      // o primeiro real inteiro em que a troca já valeu
      let x = Math.ceil(l);
      while (best(x) === ba && x < r + 1) x++;
      out.push({ invoice: x, from: ba, to: bb });
    }
    a = b;
    ba = bb;
  }
  return out;
}

/** Quanto sobra para a pessoa de cada R$ 1 faturado, por opção (para o gráfico). */
export function netShare(i: RegimeInput, invoice: number): Partial<Record<OptionId, number>> {
  const out: Partial<Record<OptionId, number>> = {};
  for (const o of regimeOptions({ ...i, invoice })) if (o.available && o.year.revenue > 0) out[o.id] = o.year.net / o.year.revenue;
  // receita baixa: o mínimo já fecha o Fator R e o "Anexo V" é o próprio Anexo III (a linha segue junto)
  if (i.proLabore === undefined && i.activity !== "iii" && out["simples-v"] === undefined && out["simples-iii"] !== undefined) out["simples-v"] = out["simples-iii"];
  return out;
}
