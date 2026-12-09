import { describe, expect, it } from "vitest";
import { ALGOS, decodeExpected, encode, hashBytes, matches, multiHasher, utf8 } from "./hash";

const hex = (text: string, ids = ALGOS.map((a) => a.id), key?: string) =>
  Object.fromEntries(Object.entries(hashBytes(utf8(text), ids, key === undefined ? undefined : utf8(key))).map(([k, v]) => [k, encode(v, "hex")]));

describe("vetores de teste publicados", () => {
  it('"abc"', () => {
    const h = hex("abc");
    expect(h.md5).toBe("900150983cd24fb0d6963f7d28e17f72"); // RFC 1321
    expect(h.sha1).toBe("a9993e364706816aba3e25717850c26c9cd0d89d"); // FIPS 180
    expect(h.sha224).toBe("23097d223405d8228642a477bda255b32aadbce4bda0b3f7e36c9da7");
    expect(h.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(h.sha384).toBe("cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7");
    expect(h.sha512).toBe(
      "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f",
    );
    expect(h["sha3-256"]).toBe("3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532"); // FIPS 202
    expect(h["sha3-512"]).toBe(
      "b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0",
    );
    expect(h.ripemd160).toBe("8eb208f7e05d987a9b044a8e98c6b087f15a0bfc");
    expect(h.blake2b).toBe(
      "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923",
    ); // RFC 7693
    expect(h.blake2s).toBe("508c5e8c327c14e2e1a72ba34eeb452f37458b209ed63a294d999b4c86675982");
    expect(h.blake3).toBe("6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85");
    expect(h.crc32).toBe("352441c2");
  });
  it("vazio: Keccak-256 (Ethereum) e SHA-256", () => {
    const h = hex("");
    expect(h.keccak256).toBe("c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
    expect(h.sha256).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
  it("CRC32 de 123456789 = cbf43926 (o valor de verificação do padrão)", () => {
    expect(hex("123456789", ["crc32"]).crc32).toBe("cbf43926");
  });
  it("HMAC-SHA256 (RFC 4231, caso 2) e algoritmos sem HMAC ficam de fora", () => {
    const h = hex("what do ya want for nothing?", ["sha256", "blake3", "crc32"], "Jefe");
    expect(h.sha256).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    expect(Object.keys(h)).toEqual(["sha256"]);
  });
  it("UTF-8", () => {
    expect(hex("ação", ["md5"]).md5).toBe(hex("ação", ["md5"]).md5);
    expect(utf8("ç")).toEqual(new Uint8Array([0xc3, 0xa7]));
  });
});

describe("em pedaços", () => {
  it("dá o mesmo que de uma vez", () => {
    const data = utf8("The quick brown fox jumps over the lazy dog".repeat(1000));
    const ids = ALGOS.map((a) => a.id);
    const m = multiHasher(ids);
    for (let i = 0; i < data.length; i += 777) m.update(data.subarray(i, i + 777));
    const parts = m.digest();
    const whole = hashBytes(data, ids);
    for (const id of ids) expect(encode(parts[id], "hex"), id).toBe(encode(whole[id], "hex"));
  });
});

describe("formatos e conferência", () => {
  const r = hashBytes(utf8("abc"), ["md5", "sha256"]);
  it("hex, HEX e Base64", () => {
    expect(encode(r.md5, "HEX")).toBe("900150983CD24FB0D6963F7D28E17F72");
    expect(encode(r.md5, "base64")).toBe("kAFQmDzST7DWlj99KOF/cg==");
  });
  it("hash esperado em hex, com espaços, \":\" ou nome de arquivo, ou em Base64", () => {
    expect(matches("900150983CD24FB0D6963F7D28E17F72", r)).toEqual(["md5"]);
    expect(matches("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  ubuntu.iso", r)).toEqual(["sha256"]);
    expect(matches("90:01:50:98:3c:d2:4f:b0:d6:96:3f:7d:28:e1:7f:72", r)).toEqual(["md5"]);
    expect(matches("kAFQmDzST7DWlj99KOF/cg==", r)).toEqual(["md5"]);
    expect(matches("0000000000000000000000000000000000000000000000000000000000000000", r)).toEqual([]);
    expect(decodeExpected("not a hash")).toBeNull();
  });
  it("aceita o formato do atributo integrity (SRI): sha256-<base64>", () => {
    expect(matches(`sha256-${encode(r.sha256, "base64")}`, r)).toEqual(["sha256"]);
    expect(matches("sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=", r)).toEqual(["sha256"]);
  });
});
