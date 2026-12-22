import { describe, expect, it } from "vitest";
import {
  AMBIGUOUS,
  crackTime,
  effectiveSets,
  generatePassword,
  generatePhrase,
  log2Big,
  makeRand,
  passwordBits,
  passwordProblem,
  passwordSpace,
  phraseBits,
  SETS,
  strength,
  type PasswordOptions,
} from "./password";
import { loadWordlist } from "./wordlists";

/** Fonte previsível: devolve os valores dados, em ciclo. */
const fixed = (...values: number[]) => {
  let i = 0;
  return (buf: Uint32Array<ArrayBuffer>) => {
    buf[0] = values[i++ % values.length];
    return buf;
  };
};

describe("makeRand", () => {
  it("rejects the biased top of the 32-bit range", () => {
    // n = 3: limite = 2^32 − (2^32 mod 3) = 4294967295; 4294967295 é descartado
    const rand = makeRand(fixed(4294967295, 7));
    expect(rand(3)).toBe(1);
  });
  it("is uniform enough over many draws", () => {
    const rand = makeRand();
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60000; i++) counts[rand(6)]++;
    for (const c of counts) expect(Math.abs(c - 10000)).toBeLessThan(500);
  });
  it("rejects invalid ranges", () => {
    expect(() => makeRand()(0)).toThrow();
  });
});

const all: PasswordOptions = { length: 20, sets: ["lower", "upper", "digits", "symbols"], requireEach: true };

describe("passwords", () => {
  it("uses only the chosen characters, at the chosen length", () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword({ length: 12, sets: ["lower", "digits"] });
      expect(p).toMatch(/^[a-z0-9]{12}$/);
    }
  });
  it("has one of each chosen kind when required", () => {
    for (let i = 0; i < 300; i++) {
      const p = generatePassword({ ...all, length: 4 });
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/\d/);
      expect([...p].some((c) => SETS.symbols.includes(c))).toBe(true);
    }
  });
  it("leaves out look-alikes and excluded characters", () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword({ ...all, avoidAmbiguous: true, exclude: "#%" });
      for (const c of AMBIGUOUS + "#%") expect(p).not.toContain(c);
    }
    expect(effectiveSets({ length: 8, sets: ["digits"], avoidAmbiguous: true })[0].chars).toBe("23456789");
  });
  it("symbols leave out quotes, backtick and backslash", () => {
    for (const c of "'\"`\\") expect(SETS.symbols).not.toContain(c);
  });
  it("reports impossible options", () => {
    expect(passwordProblem({ length: 8, sets: [] })).toBe("noChars");
    expect(passwordProblem({ length: 8, sets: ["digits"], exclude: "0123456789" })).toBe("noChars");
    expect(passwordProblem({ ...all, length: 3 })).toBe("tooShortForEach");
    expect(passwordProblem({ ...all, length: 3, requireEach: false })).toBeNull();
    // um conjunto esvaziado pela exclusão não conta para o "um de cada"
    expect(passwordProblem({ length: 1, sets: ["lower", "digits"], exclude: "0123456789", requireEach: true })).toBeNull();
  });
});

describe("password entropy", () => {
  it("is length × log2(alphabet) without the each-kind rule", () => {
    expect(passwordBits({ length: 1, sets: ["lower"] })).toBeCloseTo(Math.log2(26), 10);
    expect(passwordBits({ length: 16, sets: ["lower", "upper", "digits"] })).toBeCloseTo(16 * Math.log2(62), 10);
  });
  it("counts exactly with one of each kind (inclusion-exclusion)", () => {
    // 2 caracteres, minúsculas + algarismos, um de cada: 2 × 26 × 10
    expect(passwordSpace({ length: 2, sets: ["lower", "digits"], requireEach: true })).toBe(520n);
    // força bruta em um caso pequeno: 3 caracteres de "ab" + "1", com os dois tipos
    const small: PasswordOptions = { length: 3, sets: ["lower", "digits"], exclude: "cdefghijklmnopqrstuvwxyz023456789", requireEach: true };
    let brute = 0;
    for (const a of "ab1") for (const b of "ab1") for (const c of "ab1") if (/[ab]/.test(a + b + c) && /1/.test(a + b + c)) brute++;
    expect(passwordSpace(small)).toBe(BigInt(brute));
  });
  it("one of each kind costs a little entropy at 20 characters", () => {
    const n = Object.values(SETS).join("").length; // 90
    expect(n).toBe(90);
    expect(passwordBits(all)).toBeGreaterThan(129);
    expect(passwordBits(all)).toBeLessThan(20 * Math.log2(n));
  });
  it("log2 of big integers", () => {
    expect(log2Big(1n << 200n)).toBeCloseTo(200, 10);
    expect(log2Big(88n ** 128n)).toBeCloseTo(128 * Math.log2(88), 8);
    expect(log2Big(0n)).toBe(-Infinity);
  });
});

describe("passphrases", () => {
  const list = ["alpha", "bravo", "charlie", "delta"];
  it("joins words with the separator", () => {
    const p = generatePhrase({ words: 5, separator: "-" }, list);
    const parts = p.split("-");
    expect(parts).toHaveLength(5);
    for (const w of parts) expect(list).toContain(w);
  });
  it("capitalizes and adds one digit to one word", () => {
    for (let i = 0; i < 100; i++) {
      const p = generatePhrase({ words: 4, separator: " ", capitalize: true, number: true }, list);
      const parts = p.split(" ");
      expect(parts.every((w) => /^[A-Z][a-z]+\d?$/.test(w))).toBe(true);
      expect(parts.filter((w) => /\d$/.test(w))).toHaveLength(1);
    }
  });
  it("entropy", () => {
    expect(phraseBits({ words: 6, separator: "-" }, 7776)).toBeCloseTo(77.55, 2);
    expect(phraseBits({ words: 6, separator: "-", number: true }, 7776)).toBeCloseTo(77.55 + Math.log2(60), 2);
  });
});

describe("word lists", () => {
  it.each([
    ["en", 7776],
    ["pt", 7776],
    ["es", 8192],
  ] as const)("%s has %i unique, prefix-free words", async (id, size) => {
    const list = await loadWordlist(id);
    expect(list).toHaveLength(size);
    expect(new Set(list).size).toBe(size);
    const sorted = [...list].sort();
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].startsWith(sorted[i - 1])).toBe(false);
    for (const w of list) expect(w).toMatch(/^[a-z][a-z-]*$/);
  });
});

describe("strength and crack time", () => {
  it("bands", () => {
    expect(strength(40)).toBe("weak");
    expect(strength(60)).toBe("fair");
    expect(strength(77.5)).toBe("strong");
    expect(strength(129)).toBe("veryStrong");
  });
  it("average time at 1e11 guesses per second", () => {
    expect(crackTime(30).unit).toBe("instant");
    expect(crackTime(40)).toEqual({ unit: "seconds", value: 2 ** 39 / 1e11 });
    const y = crackTime(80);
    expect(y.unit).toBe("years");
    expect(y.value).toBeCloseTo(2 ** 79 / 1e11 / 86400 / 365.25, 0);
    expect(crackTime(129).unit).toBe("forever");
  });
});
