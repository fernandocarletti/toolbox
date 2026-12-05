// Seguro-desemprego (Lei 7.998/1990, redação da Lei 13.134/2015): parcelas pelo tempo trabalhado nos
// 36 meses antes da demissão e pelo número do pedido; valor pela média dos 3 últimos salários.
// Tabela de 2026 do Ministério do Trabalho (em vigor desde 11/01/2026). Sem DOM.

export interface UnemploymentTable {
  year: number;
  /** [até esta média, multiplicador, somar] — a última faixa é o teto fixo. */
  bands: [number, number, number][];
  floor: number;
  ceiling: number;
}

export const UNEMPLOYMENT: UnemploymentTable = {
  year: 2026,
  bands: [
    [2_222.17, 0.8, 0],
    [3_703.99, 0.5, 1_777.74 - 2_222.17 * 0.5],
  ],
  floor: 1_621,
  ceiling: 2_518.65,
};

const r2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** Valor de cada parcela pela média dos últimos 3 salários. */
export function unemploymentValue(average: number, u: UnemploymentTable = UNEMPLOYMENT): number {
  const band = u.bands.find(([top]) => average <= top);
  const v = band ? average * band[1] + band[2] : u.ceiling;
  return r2(Math.min(u.ceiling, Math.max(u.floor, v)));
}

/**
 * Parcelas (0 = sem direito) pelo número do pedido (1, 2 ou 3 = terceiro em diante) e pelos meses
 * trabalhados: carência de 12 meses (nos últimos 18) no 1º pedido, 9 (nos últimos 12) no 2º, 6 depois;
 * 3, 4 ou 5 parcelas por meses nos últimos 36 (art. 3º e art. 4º §2º).
 */
export function unemploymentInstallments(months: number, request: 1 | 2 | 3): number {
  const minimum = request === 1 ? 12 : request === 2 ? 9 : 6;
  if (months < minimum) return 0;
  if (months >= 24) return 5;
  if (months >= 12) return 4;
  return 3;
}
