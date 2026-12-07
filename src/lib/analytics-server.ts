// Lado do Worker da contagem de uso (src/lib/analytics.ts tem o esquema comum): validação
// estrita do corpo de /e e a linha gravada no Analytics Engine. Fica fora do analytics.ts para
// as listas de índices e provedores não irem para todas as páginas. Sem DOM.
import { EVENTS, MAX_BODY, REFS, SUBS, TOOLS, DEVICES, type Device, type EventName, type Payload, type TrackEvent } from "./analytics";
import { indices } from "./indices";
import { PROVIDERS } from "./net/plan";

/** Opções por ferramenta e os valores aceitos de cada uma. Nunca um valor digitado. */
export const OPTIONS: Record<string, Record<string, readonly string[]>> = {
  inflation: { index: indices.map((i) => i.slug) },
  "compound-interest": { mode: ["fv", "goal", "time", "income"] },
  consortium: { kind: ["property", "vehicle"] },
  password: { mode: ["password", "passphrase"], wordlist: ["en", "pt", "es"] },
  subnets: { provider: PROVIDERS, edit: ["divide", "join", "rename"] },
};

const LANGS = ["en", "pt", "es"];
const own = (o: object, k: string) => Object.hasOwn(o, k);
const str = (v: unknown): v is string => typeof v === "string";
// eventos que só fazem sentido numa ferramenta (não na página inicial nem na 404)
const TOOL_ONLY: EventName[] = ["use", "copy", "option"];

/** Lê e valida o corpo de /e. null se qualquer coisa estiver fora das listas. Nunca lança. */
export function parseEvent(body: string): TrackEvent | null {
  if (body.length > MAX_BODY) return null;
  let raw: Payload;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  // tudo string antes de qualquer comparação (um array passaria por Object.hasOwn)
  if (!str(raw.n) || !str(raw.t) || !str(raw.l)) return null;
  if (!own(EVENTS, raw.n)) return null;
  const name = raw.n as EventName;
  const tool = raw.t;
  if (!(TOOLS as readonly string[]).includes(tool) || !LANGS.includes(raw.l)) return null;
  if (TOOL_ONLY.includes(name) && (tool === "home" || tool === "404")) return null;
  const sub = raw.s ?? "";
  if (!str(sub) || (sub !== "" && !(own(SUBS, tool) && SUBS[tool].includes(sub)))) return null;
  if (raw.d !== undefined && !(DEVICES as readonly unknown[]).includes(raw.d)) return null;
  const fields: readonly string[] = EVENTS[name];
  const p = raw.p ?? {};
  if (typeof p !== "object" || p === null || Array.isArray(p) || Object.keys(p).some((k) => !fields.includes(k))) return null;
  const props = fields.map((f) => (own(p, f) ? p[f] : ""));
  if (!props.every(str)) return null;
  const [a, b] = props;
  const allowed: Record<EventName, () => boolean> = {
    view: () => REFS.includes(a),
    use: () => true,
    copy: () => a === "link" || a === "text",
    option: () => own(OPTIONS, tool) && own(OPTIONS[tool], a) && OPTIONS[tool][a].includes(b),
    lang: () => LANGS.includes(a),
    palette: () => a === "key" || a === "button",
  };
  if (!allowed[name]()) return null;
  return { name, tool, sub, lang: raw.l, props, ...(raw.d ? { device: raw.d } : {}) };
}

/**
 * Linha do Analytics Engine. blob1 evento, blob2 ferramenta, blob3 sub, blob4 idioma,
 * blob5/blob6 os campos do evento, blob7 país, blob8 "mobile"/"desktop"; index1 = ferramenta.
 * País e aparelho só no `view`: nos outros eventos ficam vazios, para os eventos de uma mesma
 * visita não formarem um rastro (hora + país + aparelho) num site com pouco movimento.
 */
export function toDataPoint(e: TrackEvent, country: string, device: Device) {
  const v = e.name === "view";
  return {
    indexes: [e.tool],
    blobs: [e.name, e.tool, e.sub, e.lang, e.props[0] ?? "", e.props[1] ?? "", v ? country : "", v ? device : ""],
    doubles: [1],
  };
}

export const deviceOf = (ua: string): Device => (/Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop");
// "cubot" é marca de celular; o resto são robôs, pré-visualizações de link e clientes HTTP
export const isBot = (ua: string): boolean =>
  !ua || /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|preview|externalhit|curl\/|wget|python|go-http|java\/|okhttp|axios|node-fetch|httpclient/i.test(ua);
