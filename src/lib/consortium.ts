// Consórcio: parcelas, custo e taxa equivalente conforme o mês da contemplação, e comparação
// com investir a mesma parcela. Sem DOM, sem texto.
//
// Modelo (Lei 11.795/2008; ver CLAUDE.md):
// - A dívida é um percentual do crédito (carta): fundo comum 100% + taxa de administração +
//   fundo de reserva, divididos igualmente pelo prazo. Cada parcela paga o seu percentual do
//   crédito vigente, e o crédito é corrigido uma vez por ano pelo índice do contrato, então a
//   parcela sobe junto. Depois da contemplação o saldo continua em percentual, também corrigido.
// - Calendário (como no modelo de um plano de 2025): a parcela 1 é paga na adesão (mês 0), a 1ª
//   assembleia é no mês seguinte e a parcela n (n ≥ 2) vence no mês n (`monthOf`). A assembleia k
//   acontece no mês k, depois da parcela k: contemplado nela, recebe o crédito da parcela k.
//   Contemplado na última, o que ainda falta é pago na hora.
// - Reajuste no aniversário da 1ª assembleia, a partir da parcela 13, pelo índice dos 12 meses
//   até o mês anterior: `adjustments[j]` é o reajuste j (o 1º = parcelas 13–24); os que faltam usam
//   `index`. `marketPaths` monta isso com o índice real nos anos já publicados e a média depois,
//   e também a inflação (IPCA) e o rendimento do investimento mês a mês.
// - Lance livre (dinheiro próprio) e embutido (sai do próprio crédito, Res. BCB 285 art. 13) são
//   um % do plano (crédito + taxa de administração + fundo de reserva, como nos regulamentos
//   da Porto e do Itaú) ou só da carta (outras), `bidBase`, e abatem o saldo devedor: reduzindo o prazo (quita as últimas parcelas,
//   o padrão) ou o valor das parcelas que faltam. Qual dos dois vale é contratual.
// - Parcela reduzida ("mais por menos", "redutor"): antes da contemplação só uma fração do fundo
//   comum e do fundo de reserva; na contemplação, tudo o que falta se divide pelas parcelas que
//   restam. Taxa antecipada: parte da taxa total cobrada nas primeiras parcelas (Lei 11.795 art. 27
//   §3º). As administradoras distribuem os percentuais de outras formas (em alguns contratos o fundo
//   comum também é menor nas parcelas da antecipação, para a parcela ficar mais plana); os totais
//   são os mesmos.
// - Seguro, quando houver: % ao mês sobre o saldo devedor em dinheiro.
// - Comparação com investir: valor presente dos fluxos à taxa líquida do investimento
//   (`valueVsInvesting`). Positivo = contemplado nesse mês, o consórcio sai melhor que juntar o
//   dinheiro. A taxa equivalente (TIR) só existe em parte dos meses: contemplado cedo, funciona
//   como um empréstimo e a TIR é o custo; no meio do prazo muitas vezes não há TIR.
// - Sobra do fundo de reserva no fim do grupo: não entra (não dá para prever).

export const monthlyFromAnnual = (a: number) => Math.pow(1 + a, 1 / 12) - 1;
export const annualFromMonthly = (m: number) => Math.pow(1 + m, 12) - 1;

export type BidMode = "term" | "payment";
/**
 * Plano reduzido, na contemplação: a diferença do fundo comum não cobrada (1 − reduced) é
 * diluída nas parcelas restantes, paga à vista com recursos próprios ou descontada da carta
 * (num contrato-modelo de plano reduzido o consorciado escolhe uma).
 */
export type Settle = "spread" | "pay" | "deduct";
/**
 * Sobre o que o lance é medido: só a carta (lance fixo de 25% de 1 milhão = 250 mil)
 * ou o plano todo, carta + taxa + fundo de reserva (regulamentos da Porto e do Itaú).
 */
export type BidBase = "credit" | "plan";

export interface ConsortiumInput {
  /** Crédito (carta) na adesão. */
  credit: number;
  /** Prazo em meses. */
  months: number;
  /** Taxa de administração total do plano (fração do crédito: 0,18 = 18%). */
  admin: number;
  /** Fundo de reserva total (fração do crédito). */
  reserve: number;
  /** Seguro ao mês sobre o saldo devedor (fração; 0 = sem seguro). */
  insurance?: number;
  /** Correção anual do crédito (fração ao ano; 0 = sem correção). */
  index: number;
  /** Assembleia da contemplação (1…N). */
  contemplation: number;
  /** Lance com dinheiro próprio (fração da base: o plano ou a carta, em valores vigentes). */
  bidOwn?: number;
  /** Lance embutido (fração da base, descontada do crédito recebido). */
  bidEmbedded?: number;
  /** O lance reduz o prazo (padrão) ou o valor das parcelas. */
  bidMode?: BidMode;
  /**
   * Com lance que reduz a parcela: a parte do fundo comum na nova parcela não fica abaixo deste
   * percentual do crédito por mês (o regulamento de uma grande administradora: 0,50% em imóveis,
   * 1% em veículos); o que o lance abateria além disso encurta o prazo. Sem valor, sem piso.
   */
  minFund?: number;
  /** Base do percentual do lance (padrão: o plano). */
  bidBase?: BidBase;
  /**
   * Parcela reduzida: fração do fundo comum e do fundo de reserva cobrada antes da contemplação
   * (1 = plano normal; 0,5 = "mais por menos 50%"). O resto entra nas parcelas depois dela.
   */
  reduced?: number;
  /** Taxa de administração antecipada (fração do crédito, parte da taxa total), nas primeiras parcelas. */
  advance?: number;
  /** Em quantas parcelas a antecipação é cobrada (padrão 12). */
  advanceMonths?: number;
  /**
   * Quanto da antecipação vai nas 12 primeiras parcelas (fração do crédito), quando ela é cobrada
   * em dois degraus (ex.: 0,22% × 12 + 0,12% × 13 = 4,2%). Vazio = igual em todas.
   */
  advanceFirstYear?: number;
  /**
   * Fundo comum por parcela durante a antecipação (fração do crédito), quando a administradora
   * o reduz nessas parcelas para a parcela não subir tanto (ex.: 0,1008% nas 25 primeiras);
   * o resto do fundo da fase antes da contemplação se divide pelas parcelas seguintes. Vazio =
   * fundo igual em todas as parcelas.
   */
  advanceFund?: number;
  /** Plano reduzido: o que acontece com a diferença na contemplação (padrão: diluída). */
  settle?: Settle;
  /** Reajustes anuais (fração): o j-ésimo vale das parcelas 12j + 13 em diante. Os que faltam: `index`. */
  adjustments?: number[];
  /** Inflação ao mês por mês desde a adesão (para "dinheiro de hoje"). Sem ela: `index` ao mês. */
  inflation?: number[];
  /** Mês de hoje desde a adesão (0 = adesão este mês): os valores "de hoje" são desse mês. */
  today?: number;
}

/** Mês da parcela n, contado da adesão: a 1ª na adesão, a n-ésima (n ≥ 2) n meses depois. */
export const monthOf = (n: number) => (n <= 1 ? 0 : n);

/**
 * Parcelas vencidas até o mês t (contado da adesão), inclusive: quem sai no mês t pagou essas.
 * No máximo N − 1 (cancelar é antes da última parcela) e no mínimo 1 (a da adesão).
 */
export function installmentsBy(t: number, N: number): number {
  const n = t <= 0 ? 1 : t === 1 ? 1 : t; // parcela 1 no mês 0, nenhuma no mês 1, a n-ésima no mês n
  return Math.min(Math.max(1, n), N - 1);
}

/** Taxa de investimento ao ano (número) ou ao mês, mês a mês desde a adesão (o último vale depois). */
export type Rate = number | number[];
const rateAt = (r: Rate, t: number) => (typeof r === "number" ? monthlyFromAnnual(r) : (r[Math.min(t, r.length - 1)] ?? 0));
/** Fator de crescimento do mês 0 ao mês t à taxa r. */
export function growth(r: Rate, t: number): number {
  if (typeof r === "number") return Math.pow(1 + monthlyFromAnnual(r), t);
  let f = 1;
  for (let s = 0; s < t; s++) f *= 1 + rateAt(r, s);
  return f;
}

export interface Row {
  /** Número da parcela (1…) e o mês em que vence, contado da adesão (`monthOf`). */
  n: number;
  month: number;
  /** Crédito vigente no mês (corrigido). */
  credit: number;
  /** Parcela sem seguro e as suas partes (fundo comum, fundo de reserva, taxa). */
  payment: number;
  fund: number;
  reserve: number;
  admin: number;
  insurance: number;
  /** Saldo devedor depois da parcela, em dinheiro. */
  balance: number;
}

export interface ConsortiumResult {
  rows: Row[];
  /** Parcela inicial (sem seguro) e a da 1ª parcela depois da contemplação. */
  firstPayment: number;
  paymentAfter: number;
  /** Parcelas efetivamente pagas (o lance que reduz prazo encurta). */
  paidMonths: number;
  /** Crédito na contemplação (corrigido) e o que se recebe (menos o lance embutido). */
  creditAtContemplation: number;
  received: number;
  bidOwn: number;
  bidEmbedded: number;
  /** Diferença do plano reduzido paga à vista ou descontada da carta na contemplação. */
  settlePaid: number;
  settleDeducted: number;
  /** Soma das parcelas + seguro + lance próprio + diferença paga à vista. */
  totalPaid: number;
  /** Fundo comum, taxa de administração, fundo de reserva e seguro pagos (lances incluídos), em dinheiro. */
  fundPaid: number;
  adminPaid: number;
  reservePaid: number;
  insurancePaid: number;
  /** Taxa de administração + fundo de reserva + seguro, em dinheiro de hoje. */
  feesReal: number;
  /** Tudo o que se paga além do crédito recebido (custo nominal). */
  cost: number;
  /** Mesmos valores em dinheiro de hoje (deflacionados pelo índice do contrato). */
  totalPaidReal: number;
  receivedReal: number;
  /** TIR ao ano (fluxos nominais); NaN se não houver. */
  rate: number;
  /**
   * O que a TIR é: "loan" = o custo de um empréstimo (o crédito vem antes da maior parte dos
   * pagamentos: o valor presente sobe com a taxa); "savings" = o rendimento de uma aplicação (o
   * crédito vem depois: o valor presente cai com a taxa). null sem TIR.
   */
  rateKind: "loan" | "savings" | null;
  /** Fluxos por mês (índice = mês), do ponto de vista de quem participa. */
  flows: number[];
}

/** Crédito vigente na parcela n: o inicial com os reajustes anuais até ela. */
export function creditAt(p: ConsortiumInput, n: number): number {
  const years = Math.floor((Math.max(1, n) - 1) / 12);
  let c = p.credit;
  for (let j = 0; j < years; j++) c *= 1 + (p.adjustments?.[j] ?? p.index);
  return c;
}

/** Valor em dinheiro de "hoje" (o mês `today`) de x pago no mês t, pela inflação do caminho. */
export function todayMoney(p: ConsortiumInput) {
  const infl: Rate = p.inflation ?? p.index;
  const today = p.today ?? 0;
  const level = (t: number) => growth(infl, t);
  const base = level(today);
  const cache = new Map<number, number>();
  return (x: number, t: number) => {
    if (!cache.has(t)) cache.set(t, base / level(t));
    return x * cache.get(t)!;
  };
}

export function simulate(p: ConsortiumInput, opts: { rate?: boolean } = {}): ConsortiumResult {
  const N = p.months;
  const k = Math.min(Math.max(1, Math.round(p.contemplation)), N);
  const ins = p.insurance ?? 0;
  const bidOwn = p.bidOwn ?? 0;
  const bidEmb = p.bidEmbedded ?? 0;
  const mode = p.bidMode ?? "term";
  const r = Math.min(1, Math.max(0, p.reduced ?? 1));
  const adv = Math.min(p.admin, Math.max(0, p.advance ?? 0));
  const M = Math.max(1, Math.round(p.advanceMonths ?? 12));
  const total = 1 + p.admin + p.reserve;
  /** Um ponto de lance em percentual do crédito. */
  const bidUnit = p.bidBase === "credit" ? 1 : total;

  const rows: Row[] = [];
  const flows: number[] = [];
  const add = (m: number, v: number) => {
    while (flows.length <= m) flows.push(0);
    flows[m] += v;
  };
  // o que falta pagar de cada parte, em percentual do crédito
  const owed = { fund: 1, reserve: p.reserve, admin: p.admin };
  const owedTotal = () => owed.fund + owed.reserve + owed.admin;
  const paidMoney = { fund: 0, reserve: 0, admin: 0 };
  /** Taxa, fundo de reserva e seguro pagos em dinheiro de hoje. */
  let feesReal = 0;
  const deflate = todayMoney(p);
  /** Paga `x` (percentual) dividido entre as partes na proporção do que falta de cada uma. */
  const payProRata = (x: number, credit: number, month: number) => {
    const t = owedTotal();
    const out = { fund: 0, reserve: 0, admin: 0 };
    for (const key of ["fund", "reserve", "admin"] as const) {
      const part = t > 0 ? (x * owed[key]) / t : 0;
      owed[key] -= part;
      paidMoney[key] += part * credit;
      out[key] = part * credit;
      if (key !== "fund") feesReal += deflate(part * credit, month);
    }
    return out;
  };
  // fundo comum por parcela antes da contemplação: igual em todas, ou menor nas da antecipação
  const af = p.advanceFund;
  const fundShare = (n: number) => {
    if (af === undefined || !Number.isFinite(af) || adv === 0) return r / N;
    const m = Math.min(M, N - 1);
    // as parcelas seguintes recuperam o que faltou, mas sem passar do dobro da parcela igual
    // (uma antecipação longa com fundo baixo viraria uma parcela-balão no fim)
    const a = Math.max(Math.min(af, r / m), (r - ((2 * r) / N) * (N - m)) / m);
    return n <= m ? a : (r - a * m) / (N - m);
  };
  // taxa antecipada por parcela: igual nas M primeiras, ou em dois degraus (1º ano e o resto)
  const afy = p.advanceFirstYear;
  const twoStep = afy !== undefined && Number.isFinite(afy) && M > 12 && adv > 0;
  const first = twoStep ? Math.min(Math.max(0, afy!), adv) : 0;
  const advanceShare = (n: number) => (n > M ? 0 : !twoStep ? adv / M : n <= 12 ? first / 12 : (adv - first) / (M - 12));
  let pct = 0; // percentual da parcela depois da contemplação
  let paid = 0;
  let insPaid = 0;
  let paidReal = 0;
  let firstAfter = NaN;
  let credK = 0;
  let received = 0;
  let ownPaid = 0;
  let embPaid = 0;
  let settlePaid = 0;
  let settleDeducted = 0;
  for (let n = 1; owedTotal() > 1e-12 && n <= N + 1; n++) {
    const month = monthOf(n);
    const credit = creditAt(p, n);
    // seguro sobre o saldo devedor antes da parcela
    const insurance = owedTotal() * credit * ins;
    const before = owedTotal();
    let split = { fund: 0, reserve: 0, admin: 0 };
    if (n <= k) {
      // antes da contemplação: a parte reduzida do fundo comum e do fundo de reserva, a taxa
      // regular e, nas primeiras M parcelas, a taxa antecipada
      const parts = {
        fund: Math.min(owed.fund, fundShare(n)),
        reserve: Math.min(owed.reserve, (r * p.reserve) / N),
        admin: Math.min(owed.admin, (p.admin - adv) / N + advanceShare(n)),
      };
      for (const key of ["fund", "reserve", "admin"] as const) {
        owed[key] -= parts[key];
        paidMoney[key] += parts[key] * credit;
      }
      split = { fund: parts.fund * credit, reserve: parts.reserve * credit, admin: parts.admin * credit };
      feesReal += deflate((parts.reserve + parts.admin) * credit, month);
    } else split = payProRata(Math.min(pct, owedTotal()), credit, month);
    feesReal += deflate(insurance, month);
    const payment = (before - owedTotal()) * credit;
    paid += payment;
    insPaid += insurance;
    paidReal += deflate(payment + insurance, month);
    add(month, -(payment + insurance));
    if (n === k + 1) firstAfter = payment;
    rows.push({ n, month, credit, payment, ...split, insurance, balance: owedTotal() * credit });
    if (n === k) {
      // contemplação na assembleia k (mês k), depois da parcela k: recebe o crédito dela; o que
      // falta (com a parte não cobrada no plano reduzido) se divide pelas parcelas restantes
      credK = credit;
      const am = k;
      const left = Math.max(1, N - k);
      // plano reduzido: a diferença do fundo comum paga à vista ou descontada da carta; diluída,
      // fica no saldo e entra nas parcelas restantes
      const diff = Math.min(owed.fund, 1 - r);
      if (diff > 0 && p.settle && p.settle !== "spread") {
        owed.fund -= diff;
        paidMoney.fund += diff * credK;
        if (p.settle === "pay") settlePaid = diff * credK;
        else settleDeducted = diff * credK;
      }
      pct = owedTotal() / left;
      const beforeBid = pct;
      // o lance não passa do saldo devedor (o embutido primeiro) nem o embutido do crédito
      const emb = Math.min(bidEmb * bidUnit, owedTotal(), 1 - settleDeducted / credK);
      payProRata(emb, credK, am);
      const own = Math.min(bidOwn * bidUnit, owedTotal());
      payProRata(own, credK, am);
      ownPaid = own * credK;
      embPaid = emb * credK;
      // contemplado na última assembleia, não há parcelas depois: o que falta é pago na hora
      if (N - k === 0 && owedTotal() > 1e-12) {
        settlePaid += owedTotal() * credK;
        payProRata(owedTotal(), credK, am);
      }
      received = credK - embPaid - settleDeducted;
      add(am, received - ownPaid - settlePaid);
      paidReal += deflate(ownPaid + settlePaid, am);
      // o saldo da linha já com a diferença e os lances
      rows[rows.length - 1].balance = owedTotal() * credK;
      // reduzindo a parcela, o que sobra se divide pelas restantes; reduzindo o prazo, a parcela
      // fica e as últimas somem
      if (mode === "payment") {
        pct = owedTotal() / left;
        // piso da parcela: com lance, a parte do fundo comum (pct × fundo ÷ total devido) não fica
        // abaixo de minFund; o que o lance abateria além disso encurta o prazo. O piso só limita a
        // redução: nunca deixa a parcela acima da de antes do lance, e sem lance não muda nada
        const floor = p.minFund ?? 0;
        if (floor > 0 && emb + own > 0 && owed.fund > 1e-12) pct = Math.max(pct, Math.min(beforeBid, (floor * owedTotal()) / owed.fund));
      }
    }
  }
  const totalPaid = paid + ownPaid + settlePaid + insPaid;
  // a TIR só vale quando é única na faixa plausível
  const m = opts.rate !== false && uniqueRoot(flows) ? monthlyIrr(flows) : NaN;
  const rateKind = Number.isFinite(m) ? (npv(flows, m + 1e-4) > npv(flows, m - 1e-4) ? "loan" : "savings") : null;
  return {
    rows,
    firstPayment: rows[0]?.payment ?? 0,
    paymentAfter: Number.isNaN(firstAfter) ? 0 : firstAfter,
    paidMonths: rows.length,
    creditAtContemplation: credK,
    received,
    bidOwn: ownPaid,
    bidEmbedded: embPaid,
    settlePaid,
    settleDeducted,
    totalPaid,
    fundPaid: paidMoney.fund,
    adminPaid: paidMoney.admin,
    reservePaid: paidMoney.reserve,
    insurancePaid: insPaid,
    feesReal,
    cost: totalPaid - received,
    totalPaidReal: paidReal,
    receivedReal: deflate(received, k),
    rate: Number.isFinite(m) ? annualFromMonthly(m) : NaN,
    rateKind,
    flows,
  };
}

/**
 * Há uma TIR só entre −5% e +8% ao mês (≈ −46% a +152% ao ano): o valor presente muda de sinal
 * uma única vez nessa faixa. Com lance e parcelas dos dois lados da carta pode haver duas raízes
 * (ou uma sem sentido, como −19% ao ano), e então não há taxa que represente o negócio.
 */
export function uniqueRoot(flows: number[]): boolean {
  let changes = 0;
  let prev = 0;
  for (let r = -0.05; r <= 0.08 + 1e-12; r += 0.0005) {
    const s = Math.sign(npv(flows, r));
    if (s === 0) continue;
    if (prev !== 0 && s !== prev) changes++;
    prev = s;
  }
  return changes === 1;
}

/** Valor presente dos fluxos à taxa mensal r. */
export function npv(flows: number[], r: number) {
  let v = 0;
  for (let t = flows.length - 1; t >= 0; t--) v = v / (1 + r) + flows[t];
  return v;
}

/**
 * TIR mensal. Os fluxos mudam de sinal duas vezes (parcelas, crédito, parcelas), e então pode
 * haver outra raiz longe de zero, sem sentido (com taxas muito negativas o desconto se inverte
 * e os últimos fluxos dominam). Procura a raiz mais perto de 0: testa intervalos pequenos
 * alternando para cima e para baixo de 0 e refina por bisseção. NaN se não houver entre −5% e
 * +8% ao mês.
 */
export function monthlyIrr(flows: number[]): number {
  const D = 0.0005;
  const bisect = (lo: number, hi: number) => {
    let flo = npv(flows, lo);
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      const fm = npv(flows, mid);
      if (Math.sign(fm) === Math.sign(flo)) {
        lo = mid;
        flo = fm;
      } else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const crosses = (a: number, b: number) => {
    const fa = npv(flows, a);
    const fb = npv(flows, b);
    return fa === 0 || Math.sign(fa) !== Math.sign(fb);
  };
  for (let s = 0; s * D < 0.08; s++) {
    const up = [s * D, (s + 1) * D] as const;
    if (crosses(...up)) return bisect(...up);
    const down = [-(s + 1) * D, -s * D] as const;
    if (down[0] > -0.05 && crosses(...down)) return bisect(...down);
  }
  return NaN;
}

/**
 * Quanto o consórcio contemplado na assembleia k vale a mais (positivo) ou a menos que investir o
 * mesmo dinheiro à taxa `invest` (ao ano, líquida): o valor presente dos fluxos a essa taxa, em
 * dinheiro de hoje, arredondado ao centavo. Bem definido em todo mês (a TIR não: no meio do prazo
 * os fluxos mudam de sinal duas vezes e muitas vezes não há taxa que os zere). Não é monótono: o
 * reajuste anual e um índice maior que o investimento fazem ele subir e descer.
 */
export function valueVsInvesting(p: ConsortiumInput, invest: Rate): number[] {
  // valor na adesão, levado a hoje pelo mesmo investimento
  const toToday = growth(invest, p.today ?? 0);
  return Array.from({ length: p.months }, (_, i) => Math.round(npvRate(simulate({ ...p, contemplation: i + 1 }, { rate: false }).flows, invest) * toToday * 100) / 100);
}

/**
 * O consórcio contra juntar e financiar o mesmo bem no mesmo mês, para cada mês de contemplação k:
 * a alternativa junta as mesmas parcelas de antes da contemplação (as de `p`, reduzidas num plano
 * reduzido: a parte não cobrada fica para o financiamento, como no consórcio fica para depois da
 * contemplação) investidas, e no mês k compra um bem do valor
 * que o consórcio entregaria (a carta recebida, já sem lance embutido) com o juntado de entrada e o
 * resto financiado em SAC até o mês N. Os dois em valor presente à taxa `invest`, levados a hoje.
 * Juntar ao rendimento do investimento não muda o valor presente, então a alternativa vale só o
 * custo do financiamento (o que se recebe emprestado menos o valor presente das parcelas).
 *
 * `leave` (plano começado no passado, com `penalty`): sair hoje e fazer a mesma alternativa para
 * o mesmo k: as parcelas pagas até hoje, a devolução do fundo (na próxima assembleia ou no fim do
 * grupo) somada ao que se junta a partir da próxima parcela, e o resto financiado. Colunas acima
 * dessa linha são meses em que ficar vale mais que sair. NaN nos meses que já passaram.
 */
export function compareSaveFinance(
  p: ConsortiumInput,
  invest: Rate,
  finAnnual: number,
  penalty?: number,
): { values: number[]; leave: { soonest: number[]; latest: number[] } | null; quit: number[] | null } {
  const N = monthOf(p.months);
  const today = p.today ?? 0;
  const disc: number[] = [1];
  // até o fim do grupo e até hoje (um plano que já terminou é levado a hoje também)
  for (let t = 0; t <= Math.max(N + 1, today); t++) disc.push(disc[t] / (1 + rateAt(invest, t)));
  const toToday = 1 / disc[today];
  const fm = monthlyFromAnnual(finAnnual);
  // valor presente de receber `loan` emprestado no mês k e pagá-lo em SAC até N
  const loanValue = (loan: number, k: number) => {
    const left = N - k;
    if (loan <= 0 || left <= 0) return 0;
    const a = loan / left;
    let v = loan * disc[k];
    for (let i = 0; i < left; i++) v -= (a + (loan - a * i) * fm) * disc[k + 1 + i];
    return v;
  };
  const deposits = new Map(waitingRows(p).map((x) => [x.month, x.payment + x.insurance]));
  // saldo juntado no começo de cada mês m (depositado em t < m, com o rendimento)
  const path = (start: number, extra?: { month: number; value: number }) => {
    const bal = [0];
    let b = 0;
    for (let t = 0; t < N; t++) {
      if (t >= start) b += deposits.get(t) ?? 0;
      if (extra && extra.month === t) b += extra.value;
      b *= 1 + rateAt(invest, t);
      bal.push(b);
    }
    return bal;
  };
  const saved = path(0);
  const round = (x: number) => Math.round(x * toToday * 100) / 100;
  const prices: number[] = [];
  const cashAt: number[] = [];
  const alt: number[] = [];
  const consAt: number[] = [];
  const values = Array.from({ length: p.months }, (_, i) => {
    const k = i + 1;
    const r = simulate({ ...p, contemplation: k }, { rate: false });
    const cons = r.flows.reduce((a, x, t) => a + x * disc[t], 0);
    consAt[i] = cons;
    prices[i] = r.received;
    // o dinheiro próprio do consorciado na contemplação (lance próprio, diferença paga à vista) é
    // dinheiro que quem junta também tem: vira parte da entrada no mesmo mês
    cashAt[i] = r.bidOwn + r.settlePaid;
    alt[i] = loanValue(Math.max(0, r.received - saved[k] - cashAt[i]), k);
    return round(cons - alt[i]);
  });
  let leave: { soonest: number[]; latest: number[] } | null = null;
  if (penalty !== undefined && today >= 2 && today < N) {
    const paid = installmentsBy(today, p.months);
    const sunk = waitingRows(p)
      .slice(0, paid)
      .reduce((a, x) => a - (x.payment + x.insurance) * disc[x.month], 0);
    const c = cancel(p, { paid, penalty, invest, discount: 0 });
    const first = Math.max(1, today);
    const line = (refund: { month: number; value: number }) => {
      const bal = path(monthOf(paid + 1), refund);
      return values.map((_, i) => {
        const k = i + 1;
        if (k < first) return NaN;
        const v = sunk + refund.value * disc[refund.month] + loanValue(Math.max(0, prices[i] - bal[k] - cashAt[i]), k);
        return round(v - alt[i]);
      });
    };
    leave = { soonest: line(c.soonest), latest: line(c.latest) };
  }
  // sair ou ficar, para quem chega ao mês t sem ser contemplado: a média, sobre as assembleias que
  // faltam (t + 1 … N, igualmente prováveis), de ficar e ser contemplado na assembleia k menos sair
  // em t (devolução só no fim do grupo) e fazer a mesma alternativa (juntar a partir da próxima
  // parcela e financiar o resto em k). Negativo = sair perde menos. Tudo em O(N²): o saldo juntado
  // sai de somas acumuladas e o custo do empréstimo é linear no valor emprestado
  let quit: number[] | null = null;
  if (penalty !== undefined) {
    const wr = waitingRows(p);
    const dep = (s: number) => deposits.get(s) ?? 0;
    const A = [0];
    for (let s = 0; s < N; s++) A.push(A[s] + dep(s) * disc[s]);
    const unit = Array.from({ length: N + 1 }, (_, k) => (k >= 1 ? loanValue(1, k) : 0));
    const first = Math.max(1, today);
    quit = Array.from({ length: p.months }, (_, ti) => {
      const t = ti + 1;
      if (t < first || t >= N) return NaN;
      const paid = installmentsBy(t, p.months);
      const rows = wr.slice(0, paid);
      const sunk = rows.reduce((a, x) => a - (x.payment + x.insurance) * disc[x.month], 0);
      const share = rows.reduce((a, x) => a + x.fund / x.credit, 0);
      const refund = share * creditAt(p, p.months) * (1 - penalty) * disc[N];
      const start = monthOf(paid + 1);
      let sum = 0;
      for (let k = t + 1; k <= N; k++) {
        const bal = k > start ? (A[k] - A[start]) / disc[k] : 0;
        const leaveV = sunk + refund + Math.max(0, prices[k - 1] - bal - cashAt[k - 1]) * unit[k];
        sum += consAt[k - 1] - leaveV;
      }
      return round(sum / (N - t));
    });
  }
  return { values, leave, quit };
}

/**
 * "Custo além do bem": o valor presente, à taxa `invest`, de tudo o que se paga menos o do bem recebido,
 * levado a hoje (o mês `p.today`). `flows` do ponto de vista de quem paga (+ recebido, − pago), com
 * o bem contado como recebido pelo seu valor no mês em que chega; o custo é −NPV.
 */
export function costBeyondAsset(p: ConsortiumInput, flows: number[], invest: Rate): number {
  return Math.round(-npvRate(flows, invest) * growth(invest, p.today ?? 0) * 100) / 100;
}

/** Fluxos de um financiamento na adesão: o bem (o crédito) menos a entrada no mês 0, as parcelas nos meses 1…N. */
export function financingFlows(credit: number, down: number, payments: number[]): number[] {
  return [credit - down, ...payments.map((x) => -x)];
}

/**
 * Fluxos de juntar e financiar (`entryThenFinance`/`saveUntilThenFinance`) para o custo além do bem.
 * O juntado rende à mesma taxa que desconta, então depositar e sacar não muda o valor presente: o
 * que sobra é o empréstimo recebido no mês da compra e as parcelas dele (no mesmo mês, se não há
 * meses depois). Juntado mais que o preço, custo zero.
 */
export function saveFinanceFlows(p: ConsortiumInput, e: EntryThenFinance): number[] {
  const N = monthOf(p.months);
  const flows: number[] = [];
  const add = (m: number, v: number) => {
    while (flows.length <= m) flows.push(0);
    flows[m] += v;
  };
  add(e.month, e.loan);
  const sameMonth = N - e.month <= 0;
  e.payments.forEach((x, i) => add(sameMonth ? e.month : e.month + 1 + i, -x));
  return flows;
}

/** Valor presente (no mês 0) com taxa ao ano fixa ou um caminho de taxas ao mês. */
export function npvRate(flows: number[], r: Rate): number {
  if (typeof r === "number") return npv(flows, monthlyFromAnnual(r));
  let v = 0;
  let d = 1;
  for (let t = 0; t < flows.length; t++) {
    v += flows[t] / d;
    d *= 1 + rateAt(r, t);
  }
  return v;
}

/**
 * Faixas de meses (1…N, inclusivas) em que o consórcio vale pelo menos `floor` (0 = o mesmo que
 * investir; o valor de cancelar hoje = em que meses ficar vale mais que sair).
 */
export function gainRanges(values: number[], floor: number | number[] = 0): [number, number][] {
  const out: [number, number][] = [];
  values.forEach((x, i) => {
    const f = typeof floor === "number" ? floor : floor[i];
    if (!(x >= f)) return;
    const last = out.at(-1);
    if (last && last[1] === i) last[1] = i + 1;
    else out.push([i + 1, i + 1]);
  });
  return out;
}

/**
 * Investindo as mesmas parcelas (as de antes da contemplação, com a correção anual) à taxa
 * `invest` (ao ano, líquida), o primeiro mês em que o saldo alcança o crédito corrigido.
 * null se não alcança dentro do prazo do consórcio.
 */
export function monthsBySaving(p: ConsortiumInput, invest: Rate): number | null {
  // as parcelas de quem ainda não foi contemplado (contemplação só no fim), nos seus meses
  const rows = waitingRows(p);
  const pay = new Map(rows.map((x) => [x.month, x.payment + x.insurance]));
  let balance = 0;
  for (let t = 0; t <= monthOf(p.months); t++) {
    balance += pay.get(t) ?? 0;
    balance *= 1 + rateAt(invest, t);
    // no mês seguinte, comparado ao crédito vigente na assembleia daquele mês
    if (t + 1 >= 1 && t + 1 <= p.months && balance >= creditAt(p, t + 1)) return t + 1;
  }
  return null;
}

/** As parcelas de quem ainda não foi contemplado (as N primeiras de um plano contemplado no fim). */
export function waitingRows(p: ConsortiumInput): Row[] {
  return simulate({ ...p, contemplation: p.months, bidOwn: 0, bidEmbedded: 0 }, { rate: false }).rows.slice(0, p.months);
}

/** Parcela de um financiamento Price do mesmo crédito, à taxa mensal `rate`, em `months` meses. */
export function pricePayment(amount: number, rate: number, months: number) {
  if (rate === 0) return amount / months;
  return (amount * rate) / (1 - Math.pow(1 + rate, -months));
}

/**
 * O plano cujas parcelas a comparação "juntar o dinheiro" usa: num plano reduzido, o integral
 * (mesmo fundo, taxa e reserva, sem deixar parte do fundo para depois da contemplação), porque a
 * parcela reduzida paga só parte do fundo e juntá-la nunca alcança o bem.
 */
export function savingPlan(p: ConsortiumInput): ConsortiumInput {
  return (p.reduced ?? 1) < 1 ? { ...p, reduced: 1, advanceFund: undefined, settle: "spread" } : p;
}

export interface EntryThenFinance {
  /** Mês (desde a adesão) em que o investido alcança a entrada e o bem é comprado. */
  month: number;
  /** Preço do bem nesse mês (a carta reajustada pelo mesmo índice), o juntado e o financiado. */
  price: number;
  saved: number;
  loan: number;
  /** Parcelas do financiamento, nos meses month + 1 … (até N; antes, amortizando com o orçamento do consórcio). */
  payments: number[];
  /** Mês em que tudo está pago (a última parcela; o próprio mês da compra, se não há parcelas depois). */
  payoff: number;
  /** Depósitos (as parcelas do plano, nos meses 0 … month − 1) + financiamento, nominal e em dinheiro de hoje. */
  deposit: number;
  total: number;
  totalReal: number;
}

/**
 * Juntar a entrada e financiar o resto: as mesmas parcelas de `p` (as do consórcio antes da contemplação),
 * investidas à taxa `invest`, até alcançar `share` do preço do bem (a carta reajustada no mês
 * seguinte, como em `monthsBySaving`); o resto é financiado em SAC à taxa `finAnnual` (efetiva ao
 * ano) até o mês N. null se a entrada não é alcançada antes do último mês.
 */
/** Tabela do financiamento depois de juntar: SAC (amortização constante) ou Price (parcela fixa). */
export type LoanSystem = "sac" | "price";

export function entryThenFinance(p: ConsortiumInput, invest: Rate, finAnnual: number, share: number, system: LoanSystem = "sac", amortize = false): EntryThenFinance | null {
  return saveThenFinance(p, invest, finAnnual, (month, balance, price) => balance >= share * price, false, undefined, system, amortize);
}

/**
 * Juntar até o mês `month` (o da contemplação) e financiar o resto: as mesmas parcelas de `p`
 * (as do consórcio antes da contemplação), investidas à taxa `invest`; no mês `month` o juntado vira a entrada e o
 * resto do preço (a carta reajustada) é financiado em SAC até o mês N. Contemplado na última
 * assembleia, o resto é pago à vista; juntado mais que o preço, não há financiamento.
 */
export function saveUntilThenFinance(p: ConsortiumInput, invest: Rate, finAnnual: number, month: number, price?: number, minShare = 0, system: LoanSystem = "sac", amortize = false): EntryThenFinance | null {
  const m = Math.min(Math.max(1, Math.round(month)), monthOf(p.months));
  // o preço no mês m (padrão: a carta reajustada); comprando depois, o mesmo bem segue o reajuste
  const priceAt = price === undefined ? undefined : (t: number) => (price * creditAt(p, t)) / creditAt(p, m);
  // os bancos não financiam o bem inteiro: sem `minShare` do preço juntado, espera até juntar
  return saveThenFinance(p, invest, finAnnual, (t, balance, pr) => t >= m && balance >= minShare * pr - 1e-9, true, priceAt, system, amortize);
}

function saveThenFinance(p: ConsortiumInput, invest: Rate, finAnnual: number, buy: (month: number, balance: number, price: number) => boolean, toEnd = false, priceAt?: (month: number) => number, system: LoanSystem = "sac", amortize = false): EntryThenFinance | null {
  // guarda o que o consórcio cobra em cada mês: antes da contemplação a parcela de quem espera e,
  // se a compra vier depois da contemplação (esperando a entrada mínima), a parcela de depois
  const sim = simulate(p, { rate: false });
  const rows = sim.rows;
  const pay = new Map(rows.map((x) => [x.month, x.payment + x.insurance]));
  // o dinheiro próprio que o consorciado põe na contemplação (lance próprio, diferença paga à vista)
  // também vai para a poupança, no mesmo mês
  // (disponível para uma compra no próprio mês da contemplação)
  const k = Math.min(Math.max(1, Math.round(p.contemplation)), p.months);
  const cash = sim.bidOwn + sim.settlePaid;
  const deflate = todayMoney(p);
  const N = monthOf(p.months);
  let balance = 0;
  let deposited = 0;
  let depositedReal = 0;
  for (let t = 0; t < (toEnd ? N : N - 1); t++) {
    const d = pay.get(t) ?? 0;
    balance += d;
    deposited += d;
    depositedReal += deflate(d, t);
    balance *= 1 + rateAt(invest, t);
    const month = t + 1;
    if (month === k && cash > 0) {
      balance += cash;
      deposited += cash;
      depositedReal += deflate(cash, month);
    }
    const price = priceAt ? priceAt(month) : creditAt(p, month);
    if (!buy(month, balance, price)) continue;
    const loan = Math.max(0, price - balance);
    const left = N - month;
    // sem meses depois (última assembleia), o resto é pago à vista no mesmo mês
    const fm = monthlyFromAnnual(finAnnual);
    // amortizando: depois da compra paga-se todo mês ao menos o que o consórcio cobraria naquele mês
    const payments =
      loan <= 0
        ? []
        : left <= 0
          ? [loan]
          : amortize
            ? budgetLoanPayments(loan, fm, left, system, month + 1, (t) => pay.get(t) ?? 0)
            : system === "price"
              ? Array<number>(left).fill(pricePayment(loan, fm, left))
              : sacPayments(loan, fm, left);
    const fin = payments.reduce((a, x) => a + x, 0);
    const finReal = payments.reduce((a, x, i) => a + deflate(x, left > 0 ? month + 1 + i : month), 0);
    const payoff = payments.length && left > 0 ? month + payments.length : month;
    return { month, price, saved: balance, loan, payments, payoff, deposit: deposited, total: deposited + fin, totalReal: depositedReal + finReal };
  }
  return null;
}

/**
 * Parcelas de um empréstimo em que, todo mês, se paga o maior entre a parcela da tabela (SAC ou
 * Price) e `budget(mês)`; o excesso amortiza o saldo reduzindo o prazo (a amortização do SAC e a
 * parcela do Price continuam as do contrato), então o empréstimo termina antes. A 1ª parcela é a
 * do mês `start`; a última pode ser só o que faltava.
 */
export function budgetLoanPayments(loan: number, rate: number, months: number, system: LoanSystem, start: number, budget: (month: number) => number): number[] {
  const out: number[] = [];
  if (loan <= 0 || months <= 0) return out;
  const a = loan / months;
  const pmt = pricePayment(loan, rate, months);
  let balance = loan;
  for (let i = 0; i < months && balance > 1e-6; i++) {
    const interest = balance * rate;
    const required = system === "price" ? pmt : a + interest;
    const due = Math.min(balance + interest, Math.max(required, budget(start + i)));
    balance = balance + interest - due;
    out.push(due);
  }
  return out;
}

/** Parcelas de um financiamento SAC: amortização constante + juros sobre o saldo (decrescentes). */
export function sacPayments(amount: number, rate: number, months: number): number[] {
  const a = amount / months;
  return Array.from({ length: months }, (_, i) => a + (amount - a * i) * rate);
}

/**
 * Para ser contemplado por lance livre no mês da contemplação, com o lance que tem vencido no
 * grupo (`winning`, na mesma base dos lances): quanto falta em dinheiro próprio depois do lance
 * embutido, em pontos da base e em reais do crédito vigente nesse mês.
 */
export function ownBidNeeded(p: ConsortiumInput, winning: number): { share: number; money: number } {
  const share = Math.max(0, winning - (p.bidEmbedded ?? 0));
  const unit = p.bidBase === "credit" ? 1 : 1 + p.admin + p.reserve;
  const k = Math.min(Math.max(1, Math.round(p.contemplation)), p.months);
  return { share, money: share * unit * creditAt(p, k) };
}

export interface CancelInput {
  /** Parcelas pagas antes de pedir o cancelamento (1…N). */
  paid: number;
  /** Multa sobre o valor a devolver (fração; Res. BCB 285 art. 32-A limita). */
  penalty: number;
  /**
   * Percentual do fundo comum já pago, do extrato ("% normal pago"), fração do crédito. Vazio =
   * o que o plano dá para essas parcelas.
   */
  fundPaid?: number;
  /** Rendimento do investimento (ao ano, líquido, ou caminho ao mês), para o valor presente da devolução. */
  invest: Rate;
  /** Deságio na venda da cota (fração do que foi pago). */
  discount: number;
  /**
   * Mês da saída, contado da adesão (opcional): a cota excluída concorre a partir da assembleia
   * seguinte (a do mês out + 1). Sem ele, a seguinte à última parcela paga.
   */
  out?: number;
}

export interface CancelResult {
  /** O que foi pago, e as partes. */
  paid: number;
  fund: number;
  reserve: number;
  admin: number;
  insurance: number;
  /** Fração do crédito no fundo comum. */
  fundShare: number;
  /** Devolução se a cota cancelada for sorteada na próxima assembleia, e no fim do grupo. */
  soonest: { month: number; value: number; present: number };
  latest: { month: number; value: number; present: number };
  /** Multa sobre a devolução mais cedo. */
  penalty: number;
  /** O fundo digitado é mais do que um plano normal teria pago nessas parcelas (confira o extrato). */
  implausible: boolean;
  /** Vendendo a cota agora, com deságio sobre o que foi pago. */
  sale: number;
}

/**
 * Cancelamento antes da contemplação (Lei 11.795 art. 30; Res. BCB 285 arts. 11, 32 e 32-A): a
 * cota excluída devolve só o fundo comum pago, em percentual do crédito vigente quando ela é
 * contemplada (por sorteio entre as excluídas, ou no fim do grupo), menos a multa. Taxa de
 * administração, fundo de reserva e seguro não voltam. O valor presente desconta a devolução
 * à taxa do investimento até o mês do cancelamento.
 */
export function cancel(p: ConsortiumInput, c: CancelInput): CancelResult {
  const m = Math.min(Math.max(1, Math.round(c.paid)), p.months);
  const rows = waitingRows(p).slice(0, m);
  const sum = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
  const planShare = sum((r) => r.fund / r.credit);
  const typed = c.fundPaid !== undefined && Number.isFinite(c.fundPaid);
  const fundShare = typed ? c.fundPaid! : planShare;
  // fundo pago em dinheiro: o do plano, na proporção do % digitado (mantém os meses em que foi pago)
  const planFund = sum((r) => r.fund);
  const fund = !typed ? planFund : planShare > 0 ? (planFund * fundShare) / planShare : fundShare * creditAt(p, m);
  // cancelado depois da parcela m: a cota excluída concorre a partir da assembleia seguinte
  // (m + 1, no mês m + 1) e, se não for sorteada, volta no fim do grupo (depois da assembleia N).
  // Valor presente à taxa do investimento.
  // valor presente hoje (ou no cancelamento, se ele ainda vai acontecer)
  const base = Math.max(monthOf(m), p.today ?? 0);
  const at = (assembly: number) => {
    const value = fundShare * creditAt(p, assembly) * (1 - c.penalty);
    return { month: assembly, value, present: assembly <= base ? value : value / (growth(c.invest, assembly) / growth(c.invest, base)) };
  };
  const fees = sum((r) => r.reserve + r.admin + r.insurance);
  const paid = fees + fund;
  return {
    paid,
    fund,
    reserve: sum((r) => r.reserve),
    admin: sum((r) => r.admin),
    insurance: sum((r) => r.insurance),
    fundShare,
    soonest: at(Math.min(Math.max(1, c.out !== undefined ? Math.min(c.out + 1, m + 1) : m + 1), p.months)),
    latest: at(p.months),
    penalty: fundShare * creditAt(p, Math.min(m + 1, p.months)) * c.penalty,
    implausible: typed && fundShare > m / p.months + 1e-9,
    sale: paid * (1 - c.discount),
  };
}

/**
 * Cancelar hoje, na mesma escala de `valueVsInvesting` (valor contra investir, em dinheiro de
 * hoje): as parcelas vencidas até hoje (`installmentsBy`) e a devolução do fundo menos a multa,
 * se a cota cancelada for sorteada na próxima assembleia (`soonest`) ou só no fim do grupo
 * (`latest`). O que já foi pago entra igual nos dois lados, então um mês de contemplação cujo
 * valor fica acima destes é um mês em que ficar compensa mais que sair.
 */
export function cancelNowValue(p: ConsortiumInput, invest: Rate, penalty: number): { paid: number; soonest: number; latest: number } {
  const paid = installmentsBy(p.today ?? 0, p.months);
  const c = cancel(p, { paid, penalty, invest, discount: 0 });
  const flows: number[] = [];
  const add = (m: number, v: number) => {
    while (flows.length <= m) flows.push(0);
    flows[m] += v;
  };
  for (const r of waitingRows(p).slice(0, paid)) add(r.month, -(r.payment + r.insurance));
  const toToday = growth(invest, p.today ?? 0);
  const value = (refund: { month: number; value: number }) => {
    const f = flows.slice();
    while (f.length <= refund.month) f.push(0);
    f[refund.month] += refund.value;
    return Math.round(npvRate(f, invest) * toToday * 100) / 100;
  };
  return { paid, soonest: value(c.soonest), latest: value(c.latest) };
}

// ---------------------------------------------------------------- passado real, futuro pela média

/** "AAAA-MM" + k meses. */
export function addMonths(ym: string, k: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
/** Meses de a até b ("AAAA-MM"). */
export function monthsBetween(a: string, b: string): number {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

/** Série mensal: [["AAAA-MM", % no mês], …]. */
export type MonthlySeries = readonly (readonly [string, number])[];

/** Média anual composta dos últimos 120 meses da série (fração ao ano). */
export function average10(series: MonthlySeries): number {
  const last = series.slice(-120);
  const f = last.reduce((a, [, x]) => a * (1 + x / 100), 1);
  return Math.pow(f, 12 / last.length) - 1;
}

export interface MarketInput {
  /** Mês da adesão e mês de hoje ("AAAA-MM"). */
  start: string;
  now: string;
  /** Prazo do plano (meses). */
  months: number;
  /** Índice do reajuste, mês a mês (null = taxa fixa, `indexAnnual` todo ano). */
  index: MonthlySeries | null;
  /** Reajuste anual dos anos ainda não publicados (fração). */
  indexAnnual: number;
  /** IPCA mês a mês e a média para o futuro (fração ao ano). */
  ipca: MonthlySeries;
  ipcaAnnual: number;
  /** Rendimento líquido do investimento para o futuro (fração ao ano); no passado mantém o mesmo ganho acima do IPCA. */
  invest: number;
}

export interface Market {
  /** Reajustes anuais (fração), e quais já são conhecidos. */
  adjustments: number[];
  known: boolean[];
  /** Inflação e rendimento ao mês, mês a mês desde a adesão. */
  inflation: number[];
  invest: number[];
  /** Mês de hoje contado da adesão (0 se a adesão é hoje ou no futuro). */
  today: number;
}

/**
 * Monta os caminhos de um consórcio real: os reajustes já publicados vêm do índice (os 12 meses
 * até o mês anterior ao reajuste, arredondados a 0,01 ponto como nos extratos), a inflação e o
 * investimento dos meses passados vêm do IPCA realizado; o que ainda não aconteceu usa as médias.
 * Num contrato de 2025 (INCC-M, adesão em fev/2025) o 1º reajuste dá 5,83%, como no extrato.
 */
export function marketPaths(m: MarketInput): Market {
  const index = m.index ? new Map(m.index) : null;
  const ipca = new Map(m.ipca);
  const years = Math.ceil(m.months / 12);
  const adjustments: number[] = [];
  const known: boolean[] = [];
  for (let j = 0; j < years; j++) {
    // reajuste j: parcelas 12(j+1) + 1 em diante; índice dos 12 meses até o mês 12(j+1)
    const end = addMonths(m.start, 12 * (j + 1));
    const window = Array.from({ length: 12 }, (_, i) => addMonths(end, i - 11));
    const ok = index !== null && window.every((x) => index.has(x));
    known.push(ok);
    adjustments.push(ok ? Math.round((window.reduce((a, x) => a * (1 + index!.get(x)! / 100), 1) - 1) * 10000) / 10000 : m.indexAnnual);
  }
  const span = monthOf(m.months) + 2;
  const spread = Math.pow((1 + m.invest) / (1 + m.ipcaAnnual), 1 / 12);
  const inflation: number[] = [];
  const invest: number[] = [];
  for (let t = 0; t < span; t++) {
    const x = ipca.get(addMonths(m.start, t));
    inflation.push(x === undefined ? monthlyFromAnnual(m.ipcaAnnual) : x / 100);
    invest.push(x === undefined ? monthlyFromAnnual(m.invest) : (1 + x / 100) * spread - 1);
  }
  return { adjustments, known, inflation, invest, today: Math.max(0, monthsBetween(m.start, m.now)) };
}
