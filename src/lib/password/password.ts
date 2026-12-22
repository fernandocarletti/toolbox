// Gerador de senhas e frases-senha. Tudo com crypto.getRandomValues (injetável nos testes) e
// sorteio sem viés (rejeição). A entropia é exata: conta as senhas que o gerador pode produzir
// com as regras escolhidas (inclusive "pelo menos um de cada tipo"). Sem DOM.

/** Devolve um inteiro uniforme em [0, n). */
export type Rand = (n: number) => number;

/** Bytes aleatórios: crypto.getRandomValues por padrão. */
export type Source = (buf: Uint32Array<ArrayBuffer>) => Uint32Array<ArrayBuffer>;

const cryptoSource: Source = (buf) => crypto.getRandomValues(buf);

/**
 * Inteiro uniforme em [0, n) a partir de 32 bits aleatórios, descartando o topo que daria viés
 * (o mesmo que "rejection sampling" dos geradores sérios; `x % n` puro favorece os primeiros).
 */
export function makeRand(source: Source = cryptoSource): Rand {
  const buf = new Uint32Array(1);
  return (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError(`n = ${n}`);
    const limit = 2 ** 32 - (2 ** 32 % n);
    for (;;) {
      const x = source(buf)[0];
      if (x < limit) return x % n;
    }
  };
}

// ---------------------------------------------------------------- senhas

export const SET_IDS = ["lower", "upper", "digits", "symbols"] as const;
export type SetId = (typeof SET_IDS)[number];

/**
 * Símbolos: a pontuação ASCII imprimível menos aspas, crase e barra invertida, que quebram
 * strings em shell, JSON e código quando a senha é colada lá.
 */
export const SETS: Record<SetId, string> = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!#$%&()*+,-./:;<=>?@[]^_{|}~",
};

/** Caracteres que se confundem em muitas fontes. */
export const AMBIGUOUS = "0Oo1lI|";

export interface PasswordOptions {
  length: number;
  sets: readonly SetId[];
  /** Tira 0 O o 1 l I |. */
  avoidAmbiguous?: boolean;
  /** Caracteres a não usar (qualquer um, inclusive fora dos conjuntos). */
  exclude?: string;
  /** Pelo menos um caractere de cada conjunto escolhido (o que muitos sites exigem). */
  requireEach?: boolean;
}

export const PASSWORD_LIMITS = { min: 4, max: 128 } as const;

/** Os conjuntos efetivos (sem os caracteres excluídos; conjuntos que ficaram vazios saem). */
export function effectiveSets(o: PasswordOptions): { id: SetId; chars: string }[] {
  const drop = new Set([...(o.exclude ?? ""), ...(o.avoidAmbiguous ? AMBIGUOUS : "")]);
  return SET_IDS.filter((id) => o.sets.includes(id))
    .map((id) => ({ id, chars: [...SETS[id]].filter((c) => !drop.has(c)).join("") }))
    .filter((s) => s.chars.length > 0);
}

export type PasswordProblem = "noChars" | "tooShortForEach";

/** Por que não dá para gerar com essas opções (ou null). */
export function passwordProblem(o: PasswordOptions): PasswordProblem | null {
  const sets = effectiveSets(o);
  if (!sets.length) return "noChars";
  if (o.requireEach && sets.length > o.length) return "tooShortForEach";
  return null;
}

/**
 * Uma senha. Com `requireEach`, sorteia a senha inteira de novo até ter todos os tipos: assim
 * cada senha válida tem a mesma chance (forçar um caractere de cada em posição fixa daria viés).
 */
export function generatePassword(o: PasswordOptions, rand: Rand = makeRand()): string {
  if (passwordProblem(o)) throw new Error(passwordProblem(o)!);
  const sets = effectiveSets(o);
  const alphabet = [...sets.map((s) => s.chars).join("")];
  for (;;) {
    let out = "";
    for (let i = 0; i < o.length; i++) out += alphabet[rand(alphabet.length)];
    if (!o.requireEach || sets.every((s) => [...s.chars].some((c) => out.includes(c)))) return out;
  }
}

/** log2 de um inteiro grande, com a precisão de um double. */
export function log2Big(n: bigint): number {
  if (n <= 0n) return -Infinity;
  const bits = n.toString(2).length;
  if (bits <= 53) return Math.log2(Number(n));
  const shift = BigInt(bits - 53);
  return Math.log2(Number(n >> shift)) + Number(shift);
}

/**
 * Quantas senhas o gerador pode produzir. Sem exigir cada tipo: N^L. Exigindo: inclusão e
 * exclusão sobre os conjuntos (que são disjuntos): Σ (−1)^|S| (N − |S|)^L.
 */
export function passwordSpace(o: PasswordOptions): bigint {
  const sizes = effectiveSets(o).map((s) => BigInt(s.chars.length));
  const total = sizes.reduce((a, b) => a + b, 0n);
  const L = BigInt(o.length);
  if (!o.requireEach) return total ** L;
  let count = 0n;
  for (let mask = 0; mask < 1 << sizes.length; mask++) {
    let removed = 0n;
    let k = 0;
    sizes.forEach((s, i) => {
      if (mask & (1 << i)) {
        removed += s;
        k++;
      }
    });
    count += (k % 2 ? -1n : 1n) * (total - removed) ** L;
  }
  return count;
}

export const passwordBits = (o: PasswordOptions) => log2Big(passwordSpace(o));

// ---------------------------------------------------------------- frases-senha

export const WORDLISTS = ["en", "pt", "es"] as const;
export type WordlistId = (typeof WORDLISTS)[number];

export interface PhraseOptions {
  words: number;
  /** Entre as palavras: "-", " ", ".", "_", "" (nenhum). */
  separator: string;
  /** Primeira letra de cada palavra em maiúscula. */
  capitalize?: boolean;
  /** Um algarismo no fim de uma das palavras (sorteada). */
  number?: boolean;
}

export const PHRASE_LIMITS = { min: 3, max: 20 } as const;
export const SEPARATORS = ["-", " ", ".", "_", ""] as const;

export function generatePhrase(o: PhraseOptions, list: readonly string[], rand: Rand = makeRand()): string {
  const words = Array.from({ length: o.words }, () => list[rand(list.length)]);
  const cased = o.capitalize ? words.map((w) => w[0].toUpperCase() + w.slice(1)) : words;
  if (o.number) {
    const i = rand(cased.length);
    cased[i] += String(rand(10));
  }
  return cased.join(o.separator);
}

/** Entropia: palavras × log2(tamanho da lista) + log2(10 × palavras) se tiver o algarismo. */
export function phraseBits(o: PhraseOptions, listSize: number): number {
  return o.words * Math.log2(listSize) + (o.number ? Math.log2(10 * o.words) : 0);
}

// ---------------------------------------------------------------- força

export type Strength = "weak" | "fair" | "strong" | "veryStrong";

/** Faixas por entropia: < 50 fraca, < 64 razoável, < 80 forte, a partir de 80 muito forte. */
export function strength(bits: number): Strength {
  if (bits < 50) return "weak";
  if (bits < 64) return "fair";
  if (bits < 80) return "strong";
  return "veryStrong";
}

/**
 * Ataque offline de referência: 100 bilhões de tentativas por segundo (um conjunto de GPUs
 * contra um hash rápido, como MD5 ou SHA-1 sem sal). Contra bcrypt/Argon2 seria muito mais lento.
 */
export const GUESSES_PER_SECOND = 1e11;

export type TimeUnit = "instant" | "seconds" | "minutes" | "hours" | "days" | "years" | "forever";

/** Tempo médio para achar (metade do espaço), em uma unidade legível. */
export function crackTime(bits: number, rate = GUESSES_PER_SECOND): { unit: TimeUnit; value: number } {
  const seconds = 2 ** (bits - 1) / rate;
  if (seconds < 1) return { unit: "instant", value: 0 };
  if (seconds < 60) return { unit: "seconds", value: seconds };
  if (seconds < 3600) return { unit: "minutes", value: seconds / 60 };
  if (seconds < 86400) return { unit: "hours", value: seconds / 3600 };
  const days = seconds / 86400;
  if (days < 365.25) return { unit: "days", value: days };
  const years = days / 365.25;
  if (years >= 1e12) return { unit: "forever", value: years };
  return { unit: "years", value: years };
}

/** Tipo de cada caractere, para colorir algarismos e símbolos na tela. */
export function charKind(c: string): "letter" | "digit" | "symbol" {
  if (/\d/.test(c)) return "digit";
  if (/\p{L}/u.test(c)) return "letter";
  return "symbol";
}
