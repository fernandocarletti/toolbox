// "Dividir à mão": um bloco CIDR como árvore binária. Dividir troca um bloco pelas suas duas
// metades; juntar desfaz tudo abaixo de um nó. Cada bloco final (folha) pode ter um nome.
// O caminho de um nó é uma string de "0" (metade de baixo) e "1" (de cima) a partir da raiz.
// Sem DOM.
import { blockSize, type Cidr } from "./ipv4";
import { parseSize, type Plan, type Provider, type TierInput } from "./plan";

export interface SplitNode {
  kids?: [SplitNode, SplitNode];
  name?: string;
}

export interface Leaf {
  path: string;
  cidr: Cidr;
  name: string;
}

/** Limite de blocos: acima disso a tabela deixa de ser útil. */
export const MAX_LEAVES = 1024;

export const newTree = (): SplitNode => ({});

function at(root: SplitNode, path: string): SplitNode | null {
  let n: SplitNode | undefined = root;
  for (const c of path) {
    if (!n?.kids) return null;
    n = n.kids[c === "1" ? 1 : 0];
  }
  return n ?? null;
}

export const countLeaves = (n: SplitNode): number => (n.kids ? countLeaves(n.kids[0]) + countLeaves(n.kids[1]) : 1);

/** Folhas em ordem de endereço. */
export function leaves(root: SplitNode, base: Cidr): Leaf[] {
  const out: Leaf[] = [];
  const walk = (n: SplitNode, path: string, c: Cidr) => {
    if (!n.kids) {
      out.push({ path, cidr: c, name: n.name ?? "" });
      return;
    }
    const p = c.prefix + 1;
    walk(n.kids[0], path + "0", { base: c.base, prefix: p });
    walk(n.kids[1], path + "1", { base: c.base + blockSize(p), prefix: p });
  };
  walk(root, "", base);
  return out;
}

/** Divide a folha em duas metades. Falso se não for folha, se passar do menor prefixo ou do limite de blocos. */
export function divide(root: SplitNode, path: string, rootPrefix: number, smallest: number): boolean {
  const n = at(root, path);
  if (!n || n.kids || rootPrefix + path.length >= smallest || countLeaves(root) >= MAX_LEAVES) return false;
  n.kids = [{}, {}];
  delete n.name;
  return true;
}

/** Junta tudo abaixo do nó num bloco só (os nomes de baixo se perdem). */
export function join(root: SplitNode, path: string): boolean {
  const n = at(root, path);
  if (!n?.kids) return false;
  delete n.kids;
  return true;
}

export function rename(root: SplitNode, path: string, name: string): void {
  const n = at(root, path);
  if (n && !n.kids) n.name = name;
}

/**
 * Coloca um bloco na árvore com um nome, dividindo o caminho até ele. Usado para abrir o
 * plano automático no modo à mão. Falso se o bloco estiver fora da raiz ou cair dentro de
 * uma folha já nomeada.
 */
export function insert(root: SplitNode, base: Cidr, block: Cidr, name: string): boolean {
  if (block.prefix < base.prefix) return false;
  const size = blockSize(base.prefix);
  if (block.base < base.base || block.base + blockSize(block.prefix) > base.base + size) return false;
  let n = root;
  let c = base;
  while (c.prefix < block.prefix) {
    if (!n.kids) {
      if (n.name) return false;
      n.kids = [{}, {}];
    }
    const p = c.prefix + 1;
    const upper = block.base >= c.base + blockSize(p);
    n = n.kids[upper ? 1 : 0];
    c = { base: upper ? c.base + blockSize(p) : c.base, prefix: p };
  }
  if (n.kids) return false;
  n.name = name;
  return true;
}

/** Plano automático → árvore: cada sub-rede (e vaga de crescimento) vira um bloco "camada-zona". */
export function fromPlan(p: Plan, label: (az: number) => string): SplitNode {
  const root = newTree();
  for (const t of p.tiers) {
    t.subnets.forEach((s) => insert(root, p.vpc, s.cidr, `${t.name}-${label(s.az)}`));
    t.spare.forEach((c, k) => insert(root, p.vpc, c, `${t.name}-${label(t.subnets.length + k)}`));
  }
  return root;
}

// ---------------------------------------------------------------- link
// Formato da árvore em pré-ordem: 1 = dividido, 0 = folha; os bits vão em base64url.
// Os nomes vão à parte, na ordem das folhas.

export function encode(root: SplitNode): string {
  const bits: number[] = [];
  const walk = (n: SplitNode) => {
    bits.push(n.kids ? 1 : 0);
    if (n.kids) n.kids.forEach(walk);
  };
  walk(root);
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => {
    if (b) bytes[i >> 3] |= 0x80 >> (i & 7);
  });
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Lê a árvore do link; null se inválida, mais funda que `maxDepth` ou com blocos demais. */
export function decode(s: string, maxDepth: number): SplitNode | null {
  let raw: string;
  try {
    raw = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
  let i = 0;
  const total = raw.length * 8;
  const bit = () => (raw.charCodeAt(i >> 3) >> (7 - (i++ & 7))) & 1;
  let leavesSeen = 0;
  const read = (depth: number): SplitNode | null => {
    if (i >= total) return null;
    if (!bit()) {
      leavesSeen++;
      return {};
    }
    if (depth >= maxDepth || leavesSeen > MAX_LEAVES) return null;
    const a = read(depth + 1);
    const b = a && read(depth + 1);
    return a && b ? { kids: [a, b] } : null;
  };
  const root = read(0);
  return root && countLeaves(root) <= MAX_LEAVES ? root : null;
}

/** Aplica os nomes (na ordem das folhas) a uma árvore lida do link. */
export function applyNames(root: SplitNode, names: string[]): void {
  let k = 0;
  const walk = (n: SplitNode) => {
    if (n.kids) n.kids.forEach(walk);
    else if (names[k++]) n.name = names[k - 1];
  };
  walk(root);
}

/** Nomes na ordem das folhas, para o link. */
export function names(root: SplitNode): string[] {
  const out: string[] = [];
  const walk = (n: SplitNode) => {
    if (n.kids) n.kids.forEach(walk);
    else out.push(n.name ?? "");
  };
  walk(root);
  return out;
}

/**
 * Coluna "juntar": para cada folha (na ordem), os nós acima dela que começam nela
 * (caminho, prefixo, quantas folhas cobrem), do mais fundo para a raiz.
 */
export function joinCells(root: SplitNode, rootPrefix: number): { path: string; prefix: number; rows: number; depth: number }[][] {
  const rows: { path: string; prefix: number; rows: number; depth: number }[][] = [];
  const walk = (n: SplitNode, path: string, starts: { path: string; prefix: number; rows: number; depth: number }[]) => {
    if (!n.kids) {
      rows.push(starts);
      return;
    }
    // este nó começa na sua primeira folha: vai junto com os outros que começam ali
    const cell = { path, prefix: rootPrefix + path.length, rows: countLeaves(n), depth: path.length };
    walk(n.kids[0], path + "0", [cell, ...starts]);
    walk(n.kids[1], path + "1", []);
  };
  walk(root, "", []);
  return rows;
}

/** Profundidade máxima (para o número de colunas de "juntar"). */
export const depth = (n: SplitNode): number => (n.kids ? 1 + Math.max(depth(n.kids[0]), depth(n.kids[1])) : 0);

/** Grupo de um nome de bloco: "public-a" e "public-b" são "public" (o sufixo de zona sai). */
export const nameGroup = (n: string): string => n.trim().replace(/-[a-z0-9]{1,2}$/i, "");

export interface TreeTier extends TierInput {
  /** Os blocos do grupo têm tamanhos diferentes (o tamanho é o do maior). */
  mixed: boolean;
  /** Quantos blocos o grupo tem na tabela. */
  count: number;
}

/**
 * Tabela → camadas: um grupo de nomes vira uma camada. As camadas atuais que ainda têm blocos
 * ficam na ordem delas (e com o tamanho como foi digitado, se der o mesmo prefixo); grupos novos
 * entram no fim, na ordem de endereço. Camadas sem nenhum bloco saem.
 */
export function tiersFromTree(root: SplitNode, base: Cidr, current: TierInput[], provider: Provider): TreeTier[] {
  const groups = new Map<string, number[]>();
  for (const l of leaves(root, base)) {
    if (!l.name.trim()) continue;
    const g = nameGroup(l.name);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(l.cidr.prefix);
  }
  const out: TreeTier[] = [];
  const tier = (name: string, typed?: string): TreeTier => {
    const prefixes = groups.get(name)!;
    const largest = Math.min(...prefixes);
    const mixed = prefixes.some((p) => p !== largest);
    const keep = typed !== undefined && !mixed && parseSize(typed, provider)?.prefix === largest;
    return { name, size: keep ? typed : `/${largest}`, mixed, count: prefixes.length };
  };
  const seen = new Set<string>();
  for (const x of current) {
    const g = x.name.trim();
    if (!groups.has(g) || seen.has(g)) continue;
    seen.add(g);
    out.push(tier(g, x.size));
  }
  for (const g of groups.keys()) if (!seen.has(g)) out.push(tier(g));
  return out;
}
