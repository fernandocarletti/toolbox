// Alugar ou comprar (Brasil): compara o patrimônio de quem compra financiado com o de quem
// aluga e investe a diferença, mês a mês, no mesmo horizonte. Usa o motor do financiamento
// (src/lib/mortgage) para as parcelas. Sem DOM, sem texto.
//
// Regras (simplificações conhecidas, ditas na página):
// - Os dois gastam o mesmo por mês: o maior entre o aluguel e o custo de quem comprou
//   (parcela + manutenção). Quem gasta menos investe a diferença no fim do mês.
// - Quem aluga investe, no início, a entrada, os custos da compra (ITBI, escritura, registro)
//   e a parcela 0 do seguro antecipado, se houver: é o dinheiro que quem compra gastou.
// - Aluguel reajustado uma vez por ano; imóvel valoriza todo mês (taxa anual composta).
// - Garantia do aluguel (Lei 8.245/91, art. 37), uma de:
//   · seguro fiança: prêmio anual = % de 12 × (aluguel + condomínio + IPTU), pago mês a mês
//     junto com o aluguel e reajustado com ele; não volta;
//   · título de capitalização: valor parado o horizonte todo, corrigido pela TR, devolvido
//     no fim; o custo é o que ele deixa de render frente ao investimento;
//   · caução em dinheiro (até 3 aluguéis, art. 38): idem, rendendo como a poupança;
//   · fiador ou nenhuma: sem custo.
// - Investimento rende a taxa líquida informada (já sem IR), composta ao mês.
// - Condomínio e IPTU ficam de fora: na locação residencial costumam ser do inquilino, então
//   pesam igual nos dois lados. Custo de venda do imóvel (corretagem) também fica de fora.

import { schedule, type Loan } from "./mortgage/mortgage";

export interface RentOrBuy {
  propertyValue: number;
  /** Aluguel do primeiro ano, por mês. */
  rent: number;
  guarantee?: Guarantee;
  /** Condomínio + IPTU por mês, só como base do seguro fiança (no resto pesam igual nos dois lados). */
  condoIptu?: number;
  downPayment: number;
  /** Custos da compra (ITBI, escritura, registro), fração do valor do imóvel. */
  purchaseCosts: number;
  /** Manutenção do dono, fração do valor do imóvel ao ano. */
  maintenance: number;
  /** Financiamento: o valor financiado é imóvel − entrada; os demais campos vêm daqui. */
  loan: Omit<Loan, "principal" | "propertyValue">;
  years: number;
  /** Frações ao ano. */
  appreciation: number;
  rentIncrease: number;
  /** Rendimento líquido do investimento, ao ano. */
  investReturn: number;
}

/** Garantia do aluguel. Taxas mensais em fração. */
export type Guarantee =
  | { kind: "insurance"; /** prêmio anual, fração de 12 × (aluguel + condomínio + IPTU) */ rate: number }
  | { kind: "capitalization"; amount: number; /** correção mensal (TR) */ monthly: number }
  | { kind: "deposit"; amount: number; /** rendimento mensal (poupança) */ monthly: number }
  | { kind: "guarantor" }
  | { kind: "none" };

export interface YearRow {
  year: number;
  /** Aluguel + seguro fiança pagos no ano. */
  rentPaid: number;
  ownerPaid: number;
  propertyValue: number;
  balance: number;
  /** Patrimônio de quem comprou: imóvel − saldo devedor + investimentos. */
  buyWealth: number;
  /** Patrimônio de quem alugou: investimentos. */
  rentWealth: number;
}

export interface SunkCosts {
  rent: number;
  /** Prêmios do seguro fiança. */
  guarantee: number;
  /** Título ou caução: quanto o dinheiro parado deixou de render frente ao investimento. */
  lockedCost: number;
  /** Soma do lado de quem aluga. */
  rentTotal: number;
  interest: number;
  insurance: number;
  fees: number;
  purchase: number;
  maintenance: number;
  /** Soma do lado de quem compra. */
  buyTotal: number;
}

export interface Comparison {
  rows: YearRow[];
  /** Primeiro ano em que comprar fica à frente (null se não ficar no horizonte). */
  breakEvenYear: number | null;
  sunk: SunkCosts;
  /** Saldo devedor no fim do horizonte (0 se quitou). */
  balance: number;
  principal: number;
}

export type RentOrBuyError = "property" | "rent" | "down" | "years";

export function validate(x: RentOrBuy): RentOrBuyError | null {
  if (!(x.propertyValue > 0)) return "property";
  if (!(x.rent >= 0)) return "rent";
  if (!(x.downPayment >= 0) || x.downPayment > x.propertyValue) return "down";
  if (!Number.isInteger(x.years) || x.years < 1 || x.years > 50) return "years";
  return null;
}

export function compare(x: RentOrBuy): Comparison {
  const principal = x.propertyValue - x.downPayment;
  const s = principal > 0 ? schedule({ ...x.loan, principal, propertyValue: x.propertyValue }) : null;
  const byMonth = new Map((s?.rows ?? []).map((r) => [r.n, r]));
  const zero = byMonth.get(0)?.installment ?? 0;
  const purchase = x.propertyValue * x.purchaseCosts;
  const mRet = Math.pow(1 + x.investReturn, 1 / 12) - 1;
  const mApp = Math.pow(1 + x.appreciation, 1 / 12) - 1;

  // quem aluga começa com o dinheiro que quem compra gastou na assinatura
  let rentPot = x.downPayment + purchase + zero + (x.loan.upfrontFees ?? 0);
  // título de capitalização ou caução: sai do investimento e fica parado, rendendo menos
  const g = x.guarantee ?? { kind: "none" };
  const locked = g.kind === "capitalization" || g.kind === "deposit" ? g.amount : 0;
  const lockedRate = g.kind === "capitalization" || g.kind === "deposit" ? g.monthly : 0;
  rentPot -= locked;
  let lockedValue = locked;
  let buyPot = 0;
  let value = x.propertyValue;
  let balance = principal;
  const sunk = { rent: 0, guarantee: 0, lockedCost: 0, interest: 0, insurance: 0, fees: 0, purchase: purchase + (x.loan.upfrontFees ?? 0), maintenance: 0 };
  sunk.insurance += zero;
  const rows: YearRow[] = [];
  let yRent = 0;
  let yOwner = 0;

  for (let m = 1; m <= x.years * 12; m++) {
    const adj = Math.pow(1 + x.rentIncrease, Math.floor((m - 1) / 12));
    const rentOnly = x.rent * adj;
    // seguro fiança: prêmio anual = taxa × 12 × (aluguel + condomínio e IPTU), pago mês a mês
    const guarantee = g.kind === "insurance" ? (rentOnly + (x.condoIptu ?? 0) * adj) * g.rate : 0;
    const rent = rentOnly + guarantee;
    const maint = (value * x.maintenance) / 12;
    const row = byMonth.get(m);
    const installment = row ? row.installment + row.extra : 0;
    if (row) {
      balance = row.balance;
      sunk.interest += row.interest;
      sunk.insurance += row.mip + row.dfi;
      sunk.fees += row.fee;
    }
    const owner = installment + maint;
    sunk.rent += rentOnly;
    sunk.guarantee += guarantee;
    sunk.maintenance += maint;
    yRent += rent;
    yOwner += owner;
    // os dois gastam o mesmo; quem gasta menos investe a diferença (no fim do mês)
    rentPot = rentPot * (1 + mRet) + Math.max(0, owner - rent);
    buyPot = buyPot * (1 + mRet) + Math.max(0, rent - owner);
    lockedValue *= 1 + lockedRate;
    value *= 1 + mApp;
    if (m % 12 === 0) {
      rows.push({
        year: m / 12,
        rentPaid: yRent,
        ownerPaid: yOwner,
        propertyValue: value,
        balance,
        buyWealth: value - balance + buyPot,
        // o título ou a caução ainda são de quem aluga (voltam no fim)
        rentWealth: rentPot + lockedValue,
      });
      yRent = 0;
      yOwner = 0;
    }
  }
  sunk.lockedCost = locked * Math.pow(1 + mRet, x.years * 12) - lockedValue;
  const be = rows.find((r) => r.buyWealth >= r.rentWealth);
  return {
    rows,
    breakEvenYear: be ? be.year : null,
    sunk: { ...sunk, rentTotal: sunk.rent + sunk.guarantee + sunk.lockedCost, buyTotal: sunk.interest + sunk.insurance + sunk.fees + sunk.purchase + sunk.maintenance },
    balance,
    principal,
  };
}

/**
 * Rendimento líquido do investimento (a.a.) em que comprar e alugar terminam empatados no
 * horizonte. `aboveWins` diz quem fica à frente com rendimentos acima desse valor. Null se
 * não houver empate entre −5% e 50% a.a. (um dos dois vence sempre).
 */
export function breakEvenReturn(x: RentOrBuy): { value: number; aboveWins: "buy" | "rent" } | null {
  const diff = (r: number) => {
    const last = compare({ ...x, investReturn: r }).rows.at(-1)!;
    return last.buyWealth - last.rentWealth;
  };
  let lo = -0.05;
  let hi = 0.5;
  const dLo = diff(lo);
  const dHi = diff(hi);
  if (Math.sign(dLo) === Math.sign(dHi)) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (Math.sign(diff(mid)) === Math.sign(dLo)) lo = mid;
    else hi = mid;
  }
  return { value: (lo + hi) / 2, aboveWins: dHi > 0 ? "buy" : "rent" };
}
