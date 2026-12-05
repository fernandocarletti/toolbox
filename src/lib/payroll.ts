// Salário líquido CLT (Brasil): INSS do empregado, IRRF mensal e o pacote anual (12 salários,
// 13º e 1/3 de férias, FGTS). Sem DOM, sem texto. Tabelas por ano, com a fonte; para um ano
// novo, acrescente um objeto em TABLES e os valores publicados aos testes.

export interface Tables {
  year: number;
  /** INSS progressivo: [limite superior da faixa, alíquota]. A última faixa é o teto. */
  inss: [number, number][];
  /** IRRF mensal: [limite superior da faixa (Infinity na última), alíquota, parcela a deduzir]. */
  irrf: [number, number, number][];
  dependent: number;
  /** Desconto simplificado mensal (substitui as deduções legais quando for melhor). */
  simplified: number;
  /** Redução do IRRF (Lei 15.270/2025): até `fullUpTo` zera o imposto; entre ele e `endAt`,
   *  redução = a − b × rendimento tributável bruto; acima de `endAt`, nenhuma. */
  reduction?: { fullUpTo: number; endAt: number; a: number; b: number };
}

export const TABLES: Tables[] = [
  {
    // INSS: Portaria Interministerial MPS/MF nº 13/2026. IRRF: tabela mensal da Receita
    // Federal para 2026 (Lei 15.191/2025) com a redução da Lei 15.270/2025.
    year: 2026,
    inss: [
      [1621.0, 0.075],
      [2902.84, 0.09],
      [4354.27, 0.12],
      [8475.55, 0.14],
    ],
    irrf: [
      [2428.8, 0, 0],
      [2826.65, 0.075, 182.16],
      [3751.05, 0.15, 394.16],
      [4664.68, 0.225, 675.49],
      [Infinity, 0.275, 908.73],
    ],
    dependent: 189.59,
    simplified: 607.2,
    reduction: { fullUpTo: 5000, endAt: 7350, a: 978.62, b: 0.133145 },
  },
];
export const CURRENT = TABLES[TABLES.length - 1];

// centavos, com meio centavo para cima (121,575 → 121,58; o produto em ponto flutuante dá 121,57499…)
const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** INSS do empregado: alíquota de cada faixa sobre a parte do salário dentro dela, até o teto. */
export function inss(gross: number, t: Tables = CURRENT): number {
  let total = 0;
  let prev = 0;
  for (const [top, rate] of t.inss) {
    if (gross <= prev) break;
    total += (Math.min(gross, top) - prev) * rate;
    prev = top;
  }
  return r2(total);
}

/** Imposto pela tabela progressiva sobre uma base já deduzida. */
export function irrfTable(base: number, t: Tables = CURRENT): number {
  if (base <= 0) return 0;
  const [, rate, ded] = t.irrf.find(([top]) => base <= top)!;
  return Math.max(0, r2(base * rate - ded));
}

/** Redução da Lei 15.270/2025, sobre o rendimento tributável bruto, limitada ao imposto. */
export function irrfReduction(taxable: number, tax: number, t: Tables = CURRENT): number {
  const red = t.reduction;
  if (!red || tax <= 0) return 0;
  if (taxable <= red.fullUpTo) return tax;
  if (taxable >= red.endAt) return 0;
  return Math.min(tax, Math.max(0, r2(red.a - red.b * taxable)));
}

export interface Monthly {
  gross: number;
  inss: number;
  /** Base do IRRF usada (a menor entre as deduções legais e o desconto simplificado). */
  irrfBase: number;
  simplifiedUsed: boolean;
  /** Imposto pela tabela, antes da redução. */
  irrfTable: number;
  reduction: number;
  irrf: number;
  transport: number;
  other: number;
  net: number;
}

export interface Options {
  dependents?: number;
  /** Pensão alimentícia judicial (dedutível do IRRF). */
  alimony?: number;
  /** Vale-transporte: desconto de até 6% do salário. */
  transport?: boolean;
  /** Outros descontos (plano de saúde, refeição…), sem efeito no IRRF. */
  other?: number;
  /** 13º: tributação exclusiva, só com as deduções legais. */
  thirteenth?: boolean;
}

/** Contracheque de um mês (ou do 13º, com `thirteenth`). */
export function monthly(gross: number, o: Options = {}, t: Tables = CURRENT): Monthly {
  const ins = inss(gross, t);
  const legal = gross - ins - (o.dependents ?? 0) * t.dependent - (o.alimony ?? 0);
  const simple = gross - t.simplified;
  // a fonte pagadora usa o que for melhor para o empregado; no 13º, só as deduções legais
  const simplifiedUsed = !o.thirteenth && simple < legal;
  const base = Math.max(0, r2(simplifiedUsed ? simple : legal));
  const tax = irrfTable(base, t);
  const reduction = irrfReduction(gross, tax, t);
  const irrf = r2(tax - reduction);
  const transport = o.transport && !o.thirteenth ? r2(gross * 0.06) : 0;
  const other = o.thirteenth ? 0 : (o.other ?? 0);
  return {
    gross,
    inss: ins,
    irrfBase: base,
    simplifiedUsed,
    irrfTable: tax,
    reduction,
    irrf,
    transport,
    other,
    net: r2(gross - ins - irrf - transport - other - (o.thirteenth ? 0 : (o.alimony ?? 0))),
  };
}

export interface Annual {
  /** 11 meses normais. */
  regular: Monthly;
  /** Mês de férias: salário + 1/3, tributado junto. */
  vacation: Monthly;
  thirteenth: Monthly;
  gross: number;
  net: number;
  inss: number;
  irrf: number;
  /** FGTS depositado pelo empregador: 8% de tudo (não entra no líquido). */
  fgts: number;
}

/**
 * Ano típico: 11 meses de salário, 1 mês de férias (salário + 1/3 no mesmo mês) e o 13º.
 * Os descontos de vale-transporte e "outros" valem nos 12 meses de trabalho.
 */
export function annual(gross: number, o: Options = {}, t: Tables = CURRENT): Annual {
  const regular = monthly(gross, o, t);
  const vacation = monthly(r2((gross * 4) / 3), { ...o, transport: false }, t);
  const thirteenth = monthly(gross, { ...o, thirteenth: true }, t);
  // no mês de férias não há vale-transporte, mas os outros descontos seguem
  const sum = (f: (m: Monthly) => number) => r2(11 * f(regular) + f(vacation) + f(thirteenth));
  return {
    regular,
    vacation,
    thirteenth,
    gross: sum((m) => m.gross),
    net: sum((m) => m.net),
    inss: sum((m) => m.inss),
    irrf: sum((m) => m.irrf),
    fgts: r2(0.08 * (12 * gross + gross / 3 + gross)),
  };
}

/** Bruto que dá um líquido mensal (bisseção; o líquido cresce com o bruto). */
export function grossFor(net: number, o: Options = {}, t: Tables = CURRENT): number {
  let lo = 0;
  let hi = Math.max(1000, net * 3);
  while (monthly(hi, o, t).net < net) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (monthly(mid, o, t).net < net) lo = mid;
    else hi = mid;
  }
  return r2(hi);
}
