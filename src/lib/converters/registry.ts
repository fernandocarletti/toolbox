// Catálogo dos conversores: só metadados (sem dependências pesadas), usado no
// build da página e no seletor. A implementação de cada um é carregada sob
// demanda pela página (ex.: o JSON ↔ YAML puxa a biblioteca `yaml`).

export interface OptionDef {
  key: string; // nome do parâmetro na URL; rótulo em "conv.opt.<key>", escolhas em "conv.opt.<key>.<value>"
  choices: string[];
  default: string;
}

/**
 * Metadados de cada conversor. Textos ficam no dicionário (src/i18n/converters.ts):
 * conv.<slug>.name | description | title | summary | a | b | a.placeholder | b.placeholder,
 * e conv.<slug>.notes (lista com "|", pode ser vazia).
 */
export interface ConverterInfo {
  slug: string; // /converters/<slug>/
  icon: string; // ícone Tabler da aba
  options: OptionDef[];
  /** Quebrar linhas longas (Base64/URL) ou manter como está (JSON/YAML, rolagem lateral). */
  wrap: boolean;
}

export const converters: readonly ConverterInfo[] = [
  {
    slug: "json-yaml",
    icon: "braces",
    options: [
      { key: "indent", choices: ["2", "4"], default: "2" },
      { key: "sort", choices: ["keep", "sort"], default: "keep" },
    ],
    wrap: false,
  },
  {
    slug: "csv-json",
    icon: "table",
    options: [
      { key: "delimiter", choices: ["auto", "comma", "semicolon", "tab", "pipe"], default: "auto" },
      { key: "header", choices: ["yes", "no"], default: "yes" },
      { key: "types", choices: ["infer", "text"], default: "infer" },
      { key: "indent", choices: ["2", "4"], default: "2" },
    ],
    wrap: false,
  },
  {
    slug: "base64",
    icon: "binary",
    options: [{ key: "variant", choices: ["standard", "url"], default: "standard" }],
    wrap: true,
  },
  {
    slug: "url",
    icon: "link",
    options: [{ key: "mode", choices: ["component", "uri", "form"], default: "component" }],
    wrap: true,
  },
];

export const DEFAULT_CONVERTER = "json-yaml";

export function converterBySlug(slug: string): ConverterInfo | undefined {
  return converters.find((c) => c.slug === slug);
}

/** Opções efetivas: as da URL quando válidas, senão o padrão de cada uma. */
export function resolveOptions(info: ConverterInfo, given: Record<string, string | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const o of info.options) {
    const v = given[o.key];
    out[o.key] = v && o.choices.includes(v) ? v : o.default;
  }
  return out;
}
