// Códigos de status HTTP: o registro da IANA (https://www.iana.org/assignments/http-status-codes,
// conferido em 09/12/2026; o 104 é um registro temporário, prorrogado em 08/12/2026 até 13/11/2027:
// rever quando vencer) e alguns não oficiais muito
// vistos (nginx, Cloudflare), marcados. Nomes em inglês (são os nomes oficiais); as descrições
// ficam no dicionário (`hs.<código>`). Sem DOM.

export interface Status {
  code: number;
  name: string;
  /** Referência: RFC e seção, como a IANA lista. */
  ref: string;
  /** Link para a especificação. */
  url?: string;
  /** Pode ser guardado em cache sem cabeçalho explícito (RFC 9110 §15.1, "heuristically cacheable"). */
  cacheable?: boolean;
  /** Obsoleto ou reservado ("(Unused)"): não usar. */
  deprecated?: boolean;
  /** Registro temporário na IANA (de um draft, com data para expirar). */
  temporary?: boolean;
  /** Não está no registro da IANA (nginx, Cloudflare). */
  unofficial?: "nginx" | "cloudflare";
}

const rfc9110 = (section: string) => ({ ref: `RFC 9110 §${section}`, url: `https://www.rfc-editor.org/rfc/rfc9110#section-${section}` });
const rfc = (n: number) => ({ ref: `RFC ${n}`, url: `https://www.rfc-editor.org/rfc/rfc${n}` });

export const STATUSES: Status[] = [
  { code: 100, name: "Continue", ...rfc9110("15.2.1") },
  { code: 101, name: "Switching Protocols", ...rfc9110("15.2.2") },
  { code: 102, name: "Processing", ...rfc(2518), deprecated: true },
  { code: 103, name: "Early Hints", ...rfc(8297) },
  { code: 104, name: "Upload Resumption Supported", ref: "draft-ietf-httpbis-resumable-upload", url: "https://datatracker.ietf.org/doc/draft-ietf-httpbis-resumable-upload/", temporary: true },
  { code: 200, name: "OK", ...rfc9110("15.3.1"), cacheable: true },
  { code: 201, name: "Created", ...rfc9110("15.3.2") },
  { code: 202, name: "Accepted", ...rfc9110("15.3.3") },
  { code: 203, name: "Non-Authoritative Information", ...rfc9110("15.3.4"), cacheable: true },
  { code: 204, name: "No Content", ...rfc9110("15.3.5"), cacheable: true },
  { code: 205, name: "Reset Content", ...rfc9110("15.3.6") },
  { code: 206, name: "Partial Content", ...rfc9110("15.3.7"), cacheable: true },
  { code: 207, name: "Multi-Status", ...rfc(4918) },
  { code: 208, name: "Already Reported", ...rfc(5842) },
  { code: 226, name: "IM Used", ...rfc(3229) },
  { code: 300, name: "Multiple Choices", ...rfc9110("15.4.1"), cacheable: true },
  { code: 301, name: "Moved Permanently", ...rfc9110("15.4.2"), cacheable: true },
  { code: 302, name: "Found", ...rfc9110("15.4.3") },
  { code: 303, name: "See Other", ...rfc9110("15.4.4") },
  { code: 304, name: "Not Modified", ...rfc9110("15.4.5") },
  { code: 305, name: "Use Proxy", ...rfc9110("15.4.6"), deprecated: true },
  { code: 306, name: "(Unused)", ...rfc9110("15.4.7"), deprecated: true },
  { code: 307, name: "Temporary Redirect", ...rfc9110("15.4.8") },
  { code: 308, name: "Permanent Redirect", ...rfc9110("15.4.9"), cacheable: true },
  { code: 400, name: "Bad Request", ...rfc9110("15.5.1") },
  { code: 401, name: "Unauthorized", ...rfc9110("15.5.2") },
  { code: 402, name: "Payment Required", ...rfc9110("15.5.3") },
  { code: 403, name: "Forbidden", ...rfc9110("15.5.4") },
  { code: 404, name: "Not Found", ...rfc9110("15.5.5"), cacheable: true },
  { code: 405, name: "Method Not Allowed", ...rfc9110("15.5.6"), cacheable: true },
  { code: 406, name: "Not Acceptable", ...rfc9110("15.5.7") },
  { code: 407, name: "Proxy Authentication Required", ...rfc9110("15.5.8") },
  { code: 408, name: "Request Timeout", ...rfc9110("15.5.9") },
  { code: 409, name: "Conflict", ...rfc9110("15.5.10") },
  { code: 410, name: "Gone", ...rfc9110("15.5.11"), cacheable: true },
  { code: 411, name: "Length Required", ...rfc9110("15.5.12") },
  { code: 412, name: "Precondition Failed", ...rfc9110("15.5.13") },
  { code: 413, name: "Content Too Large", ...rfc9110("15.5.14") },
  { code: 414, name: "URI Too Long", ...rfc9110("15.5.15"), cacheable: true },
  { code: 415, name: "Unsupported Media Type", ...rfc9110("15.5.16") },
  { code: 416, name: "Range Not Satisfiable", ...rfc9110("15.5.17") },
  { code: 417, name: "Expectation Failed", ...rfc9110("15.5.18") },
  { code: 418, name: "(Unused)", ...rfc9110("15.5.19"), deprecated: true },
  { code: 421, name: "Misdirected Request", ...rfc9110("15.5.20") },
  { code: 422, name: "Unprocessable Content", ...rfc9110("15.5.21") },
  { code: 423, name: "Locked", ...rfc(4918) },
  { code: 424, name: "Failed Dependency", ...rfc(4918) },
  { code: 425, name: "Too Early", ...rfc(8470) },
  { code: 426, name: "Upgrade Required", ...rfc9110("15.5.22") },
  { code: 428, name: "Precondition Required", ...rfc(6585) },
  { code: 429, name: "Too Many Requests", ...rfc(6585) },
  { code: 431, name: "Request Header Fields Too Large", ...rfc(6585) },
  { code: 444, name: "No Response", ref: "nginx", unofficial: "nginx" },
  { code: 451, name: "Unavailable For Legal Reasons", ...rfc(7725) },
  { code: 499, name: "Client Closed Request", ref: "nginx", unofficial: "nginx" },
  { code: 500, name: "Internal Server Error", ...rfc9110("15.6.1") },
  { code: 501, name: "Not Implemented", ...rfc9110("15.6.2"), cacheable: true },
  { code: 502, name: "Bad Gateway", ...rfc9110("15.6.3") },
  { code: 503, name: "Service Unavailable", ...rfc9110("15.6.4") },
  { code: 504, name: "Gateway Timeout", ...rfc9110("15.6.5") },
  { code: 505, name: "HTTP Version Not Supported", ...rfc9110("15.6.6") },
  { code: 506, name: "Variant Also Negotiates", ...rfc(2295) },
  { code: 507, name: "Insufficient Storage", ...rfc(4918) },
  { code: 508, name: "Loop Detected", ...rfc(5842) },
  { code: 510, name: "Not Extended", ...rfc(2774), deprecated: true },
  { code: 511, name: "Network Authentication Required", ...rfc(6585) },
  { code: 520, name: "Web Server Returned an Unknown Error", ref: "Cloudflare", unofficial: "cloudflare" },
  { code: 521, name: "Web Server Is Down", ref: "Cloudflare", unofficial: "cloudflare" },
  { code: 522, name: "Connection Timed Out", ref: "Cloudflare", unofficial: "cloudflare" },
  { code: 523, name: "Origin Is Unreachable", ref: "Cloudflare", unofficial: "cloudflare" },
  { code: 524, name: "A Timeout Occurred", ref: "Cloudflare", unofficial: "cloudflare" },
  { code: 525, name: "SSL Handshake Failed", ref: "Cloudflare", unofficial: "cloudflare" },
  { code: 526, name: "Invalid SSL Certificate", ref: "Cloudflare", unofficial: "cloudflare" },
];

/** Classe do código: 1 (informativo) a 5 (erro do servidor). */
export const classOf = (code: number) => Math.floor(code / 100);
export const CLASSES = [1, 2, 3, 4, 5] as const;

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Filtra pelo que foi digitado: número (prefixo do código, "4", "40", "404", ou "4xx") ou palavras
 * (todas precisam aparecer no nome ou na descrição, sem acento).
 */
export function matches(s: Status, description: string, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const cls = /^([1-5])xx$/.exec(q);
  if (cls) return classOf(s.code) === Number(cls[1]);
  if (/^\d{1,3}$/.test(q)) return String(s.code).startsWith(q);
  const hay = fold(`${s.code} ${s.name} ${description} ${s.unofficial ?? ""}`);
  return q.split(/\s+/).every((w) => hay.includes(w));
}
