// Sankey de três colunas em árvore (raiz → grupos → folhas): posições dos nós, faixas das
// ligações e rótulos sem sobreposição. Sem DOM; a página desenha o SVG.

export interface Leaf {
  id: string;
  value: number;
}
export interface Group {
  id: string;
  leaves: Leaf[];
}
export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  value: number;
}
export interface Link {
  /** id da folha ou do grupo de destino (a cor segue o destino). */
  to: string;
  x0: number;
  x1: number;
  /** Faixa vertical na saída (y0a..y0b) e na chegada (y1a..y1b). */
  y0a: number;
  y0b: number;
  y1a: number;
  y1b: number;
}
export interface Layout {
  root: Rect;
  groups: Rect[];
  leaves: Rect[];
  links: Link[];
}

export interface Options {
  width: number;
  height: number;
  nodeWidth?: number;
  /** Espaço entre folhas do mesmo grupo e entre grupos. */
  gap?: number;
  groupGap?: number;
}

/** Folhas com valor zero são omitidas; grupos sem folhas também. */
export function layout(input: Group[], o: Options): Layout {
  const nw = o.nodeWidth ?? 12;
  const gap = o.gap ?? 6;
  const groupGap = o.groupGap ?? 18;
  const groups = input.map((g) => ({ ...g, leaves: g.leaves.filter((l) => l.value > 0) })).filter((g) => g.leaves.length);
  const nLeaves = groups.reduce((n, g) => n + g.leaves.length, 0);
  const total = groups.reduce((s, g) => s + g.leaves.reduce((a, l) => a + l.value, 0), 0);
  // a coluna das folhas é a que tem mais espaços: ela define a escala
  const spaces = (nLeaves - groups.length) * gap + (groups.length - 1) * groupGap;
  const k = total > 0 ? Math.max(0, o.height - spaces) / total : 0;
  const xMid = (o.width - nw) / 2;
  const xEnd = o.width - nw;

  const rootH = total * k;
  const root: Rect = { id: "root", x: 0, y: (o.height - rootH) / 2, w: nw, h: rootH, value: total };

  const groupH = groups.map((g) => g.leaves.reduce((a, l) => a + l.value, 0) * k);
  const midSpan = groupH.reduce((a, b) => a + b, 0) + (groups.length - 1) * groupGap;
  let gy = (o.height - midSpan) / 2;
  const groupRects: Rect[] = [];
  const leafRects: Rect[] = [];
  const links: Link[] = [];
  let ry = root.y; // saída acumulada na raiz
  let ly = 0; // topo da próxima folha

  groups.forEach((g, gi) => {
    const h = groupH[gi];
    const value = g.leaves.reduce((a, l) => a + l.value, 0);
    const gr: Rect = { id: g.id, x: xMid, y: gy, w: nw, h, value };
    groupRects.push(gr);
    links.push({ to: g.id, x0: nw, x1: xMid, y0a: ry, y0b: ry + h, y1a: gy, y1b: gy + h });
    ry += h;
    let sy = gy; // saída acumulada no grupo
    g.leaves.forEach((l, li) => {
      const lh = l.value * k;
      const lr: Rect = { id: l.id, x: xEnd, y: ly, w: nw, h: lh, value: l.value };
      leafRects.push(lr);
      links.push({ to: l.id, x0: xMid + nw, x1: xEnd, y0a: sy, y0b: sy + lh, y1a: ly, y1b: ly + lh });
      sy += lh;
      ly += lh + (li < g.leaves.length - 1 ? gap : groupGap);
    });
    gy += h + groupGap;
  });
  return { root, groups: groupRects, leaves: leafRects, links };
}

/** Faixa curva de uma ligação (preenchida), em coordenadas do SVG. */
export function linkPath(l: Link): string {
  const mx = (l.x0 + l.x1) / 2;
  const f = (n: number) => Math.round(n * 100) / 100;
  return (
    `M${f(l.x0)},${f(l.y0a)} C${f(mx)},${f(l.y0a)} ${f(mx)},${f(l.y1a)} ${f(l.x1)},${f(l.y1a)} ` +
    `L${f(l.x1)},${f(l.y1b)} C${f(mx)},${f(l.y1b)} ${f(mx)},${f(l.y0b)} ${f(l.x0)},${f(l.y0b)} Z`
  );
}

/**
 * Posições de rótulos (centro vertical) o mais perto possível de `wanted`, sem ficarem a
 * menos de `min` um do outro e dentro de [lo, hi]. `wanted` em ordem crescente.
 */
export function spreadLabels(wanted: number[], min: number, lo: number, hi: number): number[] {
  const y = wanted.map((v) => Math.max(lo, Math.min(hi, v)));
  for (let i = 1; i < y.length; i++) if (y[i] - y[i - 1] < min) y[i] = y[i - 1] + min;
  // passou do fim: empurra de baixo para cima
  if (y.length && y[y.length - 1] > hi) {
    y[y.length - 1] = hi;
    for (let i = y.length - 2; i >= 0; i--) if (y[i + 1] - y[i] < min) y[i] = y[i + 1] - min;
  }
  return y;
}
