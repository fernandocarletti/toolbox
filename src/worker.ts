// Worker do site. Arquivos que existem em dist/ são servidos direto pelo Cloudflare, sem passar
// por aqui (e sem contar no limite diário). Rodam este código: /e (run_worker_first), que recebe
// um evento de uso, valida (src/lib/analytics-server.ts) e grava no Analytics Engine; e pedidos
// que não são navegação e não acham arquivo (robôs atrás de /wp-login.php, /.env…), que só
// repassamos aos assets (a página 404). Esses contam no limite diário do plano Free.
import { MAX_BODY } from "./lib/analytics";
import { deviceOf, isBot, parseEvent, toDataPoint } from "./lib/analytics-server";

// tipos mínimos (sem depender de @cloudflare/workers-types)
interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  EVENTS?: { writeDataPoint(p: { indexes?: string[]; blobs?: string[]; doubles?: number[] }): void };
}

const empty = (status: number, extra: Record<string, string> = {}) => new Response(null, { status, headers: { "cache-control": "no-store", ...extra } });

/** Lê o corpo até `max` bytes; null se passar disso (sem confiar no Content-Length). */
async function readLimited(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname !== "/e") return env.ASSETS.fetch(req);
    if (req.method !== "POST") return empty(405, { allow: "POST" });
    // só do próprio site (um script pode forjar o Origin; o limite de taxa no Cloudflare cuida do resto)
    // comparação de texto: "null" ou lixo no Origin não derrubam o Worker
    if (req.headers.get("origin") !== url.origin) return empty(403);
    const ua = req.headers.get("user-agent") ?? "";
    if (isBot(ua)) return empty(204);
    let body: string | null;
    try {
      body = await readLimited(req, MAX_BODY);
    } catch {
      return empty(400);
    }
    if (body === null) return empty(413);
    const e = parseEvent(body);
    if (!e) return empty(400);
    const country = (req as Request & { cf?: { country?: string } }).cf?.country ?? "";
    env.EVENTS?.writeDataPoint(toDataPoint(e, country, e.device ?? deviceOf(ua)));
    return empty(204);
  },
};
