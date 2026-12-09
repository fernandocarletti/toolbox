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
  /** Vale-transporte: desconto de até 6% do salário (Lei 7.418/1985 art. 4º, parágrafo único). */
  transport?: boolean;
  /** Custo mensal do vale: o desconto é o menor entre 6% do salário e ele. Sem valor, 6%. */
  transportCost?: number;
  /** Outros descontos (plano de saúde, refeição…), sem efeito no IRRF. */
  other?: number;
  /** 13º: tributação exclusiva na fonte, em separado (deduções legais ou o desconto simplificado). */
  thirteenth?: boolean;
  /**
   * Valor que entra só na base do IRRF, sem INSS (o 1/3 do abono de férias). Não faz parte de
   * `gross` nem de `net`: quem chama soma à parte.
   */
  irrfOnly?: number;
}

/** Contracheque de um mês (ou do 13º, com `thirteenth`). */
export function monthly(gross: number, o: Options = {}, t: Tables = CURRENT): Monthly {
  const ins = inss(gross, t);
  const taxable = gross + (o.irrfOnly ?? 0);
  const legal = taxable - ins - (o.dependents ?? 0) * t.dependent - (o.alimony ?? 0);
  const simple = taxable - t.simplified;
  // a fonte pagadora usa o que for melhor para o empregado, também no 13º (MAFON 2025, p. 195,
  // item e.7: o desconto simplificado é alternativa às deduções legais no 13º)
  const simplifiedUsed = simple < legal;
  const base = Math.max(0, r2(simplifiedUsed ? simple : legal));
  const tax = irrfTable(base, t);
  const reduction = irrfReduction(taxable, tax, t);
  const irrf = r2(tax - reduction);
  const transport = o.transport && !o.thirteenth ? r2(Math.min(gross * 0.06, (o.transportCost ?? 0) > 0 ? o.transportCost! : Infinity)) : 0;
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

// ------------------------------------------------------------------ custo para o empregador
//
// Encargos sobre a folha (por ano, sobre 12 salários + 1/3 de férias + 13º):
// - INSS patronal: Lei 8.212/1991 art. 22 I (20%). Simples Nacional (LC 123/2006 art. 13 VI):
//   já está no DAS, exceto nas atividades do Anexo IV (art. 18 §5º-C), que pagam à parte.
//   Setores da desoneração (CPRB, Lei 12.546/2011 arts. 7º e 8º): reoneração gradual da Lei
//   14.973/2024 (art. 9º-A da Lei 12.546): 25% da alíquota em 2025, 50% em 2026, 75% em 2027,
//   sem incidência sobre o 13º nesses anos; a CPRB sobre a receita fica de fora (não depende do
//   salário de uma pessoa).
// - RAT/GILRAT: art. 22 II (1%, 2% ou 3% conforme o risco) × FAP (0,5 a 2,0; Decreto
//   3.048/1999 arts. 202 e 202-A). No Simples (fora o Anexo IV), dentro do DAS.
// - Terceiros (salário-educação, INCRA, Sistema S, SEBRAE): 5,8% no FPAS 515 e 507 (IN RFB
//   2.110/2022, anexo III). O Simples, inclusive o Anexo IV, é dispensado (LC 123 art. 13 §3º).
// - FGTS: 8% de tudo, 13º incluído (Lei 8.036/1990 art. 15); multa de 40% dos depósitos na
//   demissão sem justa causa (art. 18 §1º), opcional como provisão.
// Todas as alíquotas vêm preenchidas pelo regime, mas a página deixa editar: há casos que a
// conta não cobre (FPAS diferente, FAP da empresa, mudanças por lei complementar).

export type Regime = "general" | "simples" | "simples-iv" | "phase-in";
export const REGIMES: Regime[] = ["general", "simples", "simples-iv", "phase-in"];

export interface EmployerTables {
  year: number;
  /** INSS patronal no regime geral. */
  inss: number;
  /** Fração da alíquota cheia paga pelos setores em reoneração (0,5 em 2026 → 10%). */
  phaseIn: number;
  /** Terceiros, FPAS 515/507. */
  others: number;
  fgts: number;
  fgtsFine: number;
}

export const EMPLOYER: EmployerTables[] = [{ year: 2026, inss: 0.2, phaseIn: 0.5, others: 0.058, fgts: 0.08, fgtsFine: 0.4 }];
export const EMPLOYER_CURRENT = EMPLOYER[EMPLOYER.length - 1];

export interface EmployerRates {
  /** INSS patronal (fração). */
  inss: number;
  /** INSS patronal também sobre o 13º (não, na reoneração 2025–2027). */
  inssOn13th: boolean;
  /** RAT (1%, 2% ou 3%), antes do FAP. */
  rat: number;
  fap: number;
  others: number;
}

/** Alíquotas típicas de cada regime; RAT 2% e FAP 1,0 quando o regime paga RAT. */
export function regimeRates(regime: Regime, e: EmployerTables = EMPLOYER_CURRENT): EmployerRates {
  switch (regime) {
    case "general":
      return { inss: e.inss, inssOn13th: true, rat: 0.02, fap: 1, others: e.others };
    case "simples":
      return { inss: 0, inssOn13th: true, rat: 0, fap: 1, others: 0 };
    case "simples-iv":
      return { inss: e.inss, inssOn13th: true, rat: 0.02, fap: 1, others: 0 };
    case "phase-in":
      return { inss: r4(e.inss * e.phaseIn), inssOn13th: false, rat: 0.02, fap: 1, others: e.others };
  }
}
const r4 = (x: number) => Math.round(x * 1e6) / 1e6;

export interface EmployerExtras {
  /** Provisão da multa de 40% do FGTS. */
  fine?: boolean;
  /** Benefícios pagos pela empresa, por mês (vale-refeição, plano de saúde…). */
  benefits?: number;
}

export interface EmployerCost {
  /** Folha do ano: 12 salários + 1/3 de férias + 13º. */
  wages: number;
  employerInss: number;
  /** RAT × FAP. */
  rat: number;
  others: number;
  fgts: number;
  fine: number;
  benefits: number;
  total: number;
  /** Para onde vai cada real: empregado e governo. A soma das partes é `total`. */
  employee: { net: number; fgts: number; benefits: number; deductions: number };
  government: { inss: number; irrf: number; employerInss: number; others: number };
}

/** Custo anual para a empresa e quem fica com cada parte. */
export function employerCost(
  gross: number,
  o: Options = {},
  rates: EmployerRates = regimeRates("general"),
  x: EmployerExtras = {},
  t: Tables = CURRENT,
  e: EmployerTables = EMPLOYER_CURRENT,
): EmployerCost {
  const y = annual(gross, o, t);
  const wages = y.gross;
  const employerInss = r2(rates.inss * (rates.inssOn13th ? wages : wages - y.thirteenth.gross));
  const rat = r2(rates.rat * rates.fap * wages);
  const others = r2(rates.others * wages);
  const fgts = y.fgts;
  const fine = x.fine ? r2(e.fgtsFine * fgts) : 0;
  const benefits = r2(12 * (x.benefits ?? 0));
  const total = r2(wages + employerInss + rat + others + fgts + fine + benefits);
  // o que sai do bruto e não é INSS nem IRRF: vale-transporte, pensão, outros descontos
  const deductions = r2(wages - y.net - y.inss - y.irrf);
  return {
    wages,
    employerInss,
    rat,
    others,
    fgts,
    fine,
    benefits,
    total,
    employee: { net: y.net, fgts: r2(fgts + fine), benefits, deductions },
    government: { inss: y.inss, irrf: y.irrf, employerInss: r2(employerInss + rat), others },
  };
}

/** Faixas das tabelas para exibir (INSS e IRRF), com início e fim de cada uma; fim null = sem limite. */
export function brackets(t: Tables = CURRENT) {
  return {
    inss: t.inss.map(([to, rate], k) => ({ from: k ? r2(t.inss[k - 1][0] + 0.01) : 0, to, rate })),
    irrf: t.irrf.map(([to, rate, deduct], k) => ({ from: k ? r2(t.irrf[k - 1][0] + 0.01) : 0, to: to === Infinity ? null : to, rate, deduct })),
  };
}
