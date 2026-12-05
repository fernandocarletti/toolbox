// CPF e CNPJ (Brasil): validar, formatar e gerar números de teste. Sem DOM, sem texto.
//
// CPF: 9 dígitos + 2 verificadores (módulo 11, pesos 10..2 e 11..2). O 9º dígito indica a
// região fiscal onde a inscrição foi feita. Números com os 11 dígitos iguais passam na
// conta, mas não são válidos.
// CNPJ: 8 caracteres de raiz + 4 de ordem (0001 = matriz) + 2 verificadores. Desde jul/2026
// a raiz e a ordem podem ter letras maiúsculas (IN RFB 2.229/2024); os verificadores seguem
// numéricos. Valor de cada caractere = código ASCII − 48 (dígitos valem eles mesmos, A = 17…
// Z = 42), módulo 11 com pesos 2..9 da direita para a esquerda (Nota Técnica Conjunta
// 2025.001; mesma conta de antes para CNPJs só com números).

export type Kind = "cpf" | "cnpj";
export type DocError = "length" | "chars" | "repeated" | "digits";

export interface Check {
  kind: Kind | null;
  ok: boolean;
  error?: DocError;
  /** Texto limpo (sem pontuação, maiúsculo). */
  clean: string;
  formatted?: string;
  /** Verificadores corretos, quando os informados não batem. */
  expected?: string;
  /** CPF: 9º dígito (região fiscal). */
  region?: number;
  /** CNPJ: ordem ("0001" = matriz) e se tem letras. */
  branch?: string;
  alphanumeric?: boolean;
}

const val = (c: string) => c.charCodeAt(0) - 48;

/** Dígito verificador módulo 11: resto 0 ou 1 → 0; senão 11 − resto. */
function mod11(chars: string, weights: number[]): number {
  let sum = 0;
  for (let i = 0; i < chars.length; i++) sum += val(chars[i]) * weights[i];
  const r = sum % 11;
  return r < 2 ? 0 : 11 - r;
}

export function cpfCheckDigits(base9: string): string {
  const d1 = mod11(base9, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = mod11(base9 + d1, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${d1}${d2}`;
}

const CNPJ_W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_W2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

export function cnpjCheckDigits(base12: string): string {
  const d1 = mod11(base12, CNPJ_W1);
  const d2 = mod11(base12 + d1, CNPJ_W2);
  return `${d1}${d2}`;
}

export const formatCpf = (c: string) => `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
export const formatCnpj = (c: string) => `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;

/** Lê um CPF ou CNPJ (com ou sem pontuação) e diz se é válido e por quê. */
export function check(text: string): Check {
  const clean = text.toUpperCase().replace(/[\s.\-/]/g, "");
  const kind: Kind | null = clean.length === 11 ? "cpf" : clean.length === 14 ? "cnpj" : null;
  if (!kind) return { kind: null, ok: false, error: "length", clean };
  if (kind === "cpf") {
    if (!/^\d{11}$/.test(clean)) return { kind, ok: false, error: "chars", clean };
    const base: Check = { kind, ok: false, clean, formatted: formatCpf(clean), region: Number(clean[8]) };
    if (/^(\d)\1{10}$/.test(clean)) return { ...base, error: "repeated" };
    const dv = cpfCheckDigits(clean.slice(0, 9));
    return dv === clean.slice(9) ? { ...base, ok: true } : { ...base, error: "digits", expected: dv };
  }
  // CNPJ: raiz e ordem com dígitos ou letras maiúsculas; verificadores só dígitos
  if (!/^[0-9A-Z]{12}\d{2}$/.test(clean)) return { kind, ok: false, error: "chars", clean };
  const base: Check = {
    kind,
    ok: false,
    clean,
    formatted: formatCnpj(clean),
    branch: clean.slice(8, 12),
    alphanumeric: /[A-Z]/.test(clean),
  };
  if (/^(\d)\1{13}$/.test(clean)) return { ...base, error: "repeated" };
  const dv = cnpjCheckDigits(clean.slice(0, 12));
  return dv === clean.slice(12) ? { ...base, ok: true } : { ...base, error: "digits", expected: dv };
}

// ------------------------------------------------------------------ gerar (para testes)

export type Rand = (n: number) => Uint8Array;
export const cryptoRand: Rand = (n) => crypto.getRandomValues(new Uint8Array(n));

const DIGITS = "0123456789";
const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Escolha uniforme (descarta bytes que causariam viés). */
function pick(alphabet: string, n: number, rand: Rand): string {
  let out = "";
  const limit = 256 - (256 % alphabet.length);
  while (out.length < n) {
    for (const b of rand(n * 2)) {
      if (b < limit && out.length < n) out += alphabet[b % alphabet.length];
    }
  }
  return out;
}

/** CPF válido (nunca com todos os dígitos iguais). `region` fixa o 9º dígito. */
export function generateCpf(rand: Rand = cryptoRand, region?: number): string {
  for (;;) {
    let base = pick(DIGITS, 9, rand);
    if (region !== undefined) base = base.slice(0, 8) + region;
    if (/^(\d)\1{8}$/.test(base)) continue;
    return base + cpfCheckDigits(base);
  }
}

/** CNPJ válido: numérico ou alfanumérico; ordem "0001" (matriz) por padrão. */
export function generateCnpj(rand: Rand = cryptoRand, o: { alphanumeric?: boolean; branch?: string } = {}): string {
  const alphabet = o.alphanumeric ? ALNUM : DIGITS;
  for (;;) {
    let root = pick(alphabet, 8, rand);
    // no alfanumérico, garante pelo menos uma letra (senão é só um CNPJ numérico)
    if (o.alphanumeric && !/[A-Z]/.test(root)) root = root.slice(0, 7) + pick(ALNUM.slice(10), 1, rand);
    const branch = o.branch ?? "0001";
    const base = root + branch;
    if (/^(\d)\1{11}$/.test(base)) continue;
    return base + cnpjCheckDigits(base);
  }
}

/** Regiões fiscais do CPF pelo 9º dígito: siglas dos estados. */
export const CPF_REGIONS: Record<number, string[]> = {
  0: ["RS"],
  1: ["DF", "GO", "MS", "MT", "TO"],
  2: ["AC", "AM", "AP", "PA", "RO", "RR"],
  3: ["CE", "MA", "PI"],
  4: ["AL", "PB", "PE", "RN"],
  5: ["BA", "SE"],
  6: ["MG"],
  7: ["ES", "RJ"],
  8: ["SP"],
  9: ["PR", "SC"],
};
