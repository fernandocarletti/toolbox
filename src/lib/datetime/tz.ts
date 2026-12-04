// Fusos horários usando só o Intl do navegador (que traz a base IANA, com horário
// de verão): nada de tabela de fusos no repositório.

export interface Wall {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const dtfs = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string): Intl.DateTimeFormat {
  let f = dtfs.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      era: "short",
    });
    dtfs.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    dtf(tz);
    return true;
  } catch {
    return false;
  }
}

export const localTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Data e hora "de parede" de um instante num fuso. */
export function wallAt(epochMs: number, tz: string): Wall {
  const p: Record<string, string> = {};
  for (const x of dtf(tz).formatToParts(new Date(epochMs))) p[x.type] = x.value;
  const y = Number(p.year);
  return {
    year: p.era === "BC" || p.era === "B" ? 1 - y : y,
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

function wallToUtcMs(w: Wall): number {
  const d = new Date(Date.UTC(2000, w.month - 1, w.day, w.hour, w.minute, w.second));
  d.setUTCFullYear(w.year); // Date.UTC trata anos 0–99 como 1900–1999
  return d.getTime();
}

/** Diferença do fuso para o UTC, em minutos (ex.: São Paulo = -180). */
export function offsetMinutes(epochMs: number, tz: string): number {
  const whole = Math.floor(epochMs / 1000) * 1000;
  return Math.round((wallToUtcMs(wallAt(whole, tz)) - whole) / 60000);
}

/**
 * Hora de parede num fuso → instante (mesmo comportamento do "compatible" do Temporal):
 * - hora repetida (fim do horário de verão): a primeira ocorrência;
 * - hora que não existe (início do horário de verão): avança pelo tamanho do salto
 *   (ex.: 00:30 num salto de 00:00 para 01:00 vira 01:30).
 */
export function wallToEpoch(w: Wall, tz: string): number {
  const asUtc = wallToUtcMs(w);
  // offsets possíveis: o de um dia antes e o de um dia depois cobrem qualquer virada
  const before = offsetMinutes(asUtc - 86_400_000, tz);
  const after = offsetMinutes(asUtc + 86_400_000, tz);
  const hits = [...new Set([before, after, offsetMinutes(asUtc, tz)])]
    .map((o) => asUtc - o * 60000)
    .filter((t) => sameWall(wallAt(t, tz), w));
  if (hits.length) return Math.min(...hits);
  return asUtc - before * 60000;
}

function sameWall(a: Wall, b: Wall): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.minute === b.minute;
}

/** "UTC−03:00", "UTC+05:30", "UTC". */
export function formatOffset(min: number): string {
  if (min === 0) return "UTC";
  const sign = min < 0 ? "−" : "+";
  const a = Math.abs(min);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

/** "-03:00" para ISO 8601 (com hífen ASCII), "Z" no UTC. */
export function isoOffset(min: number): string {
  if (min === 0) return "Z";
  const sign = min < 0 ? "-" : "+";
  const a = Math.abs(min);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");
