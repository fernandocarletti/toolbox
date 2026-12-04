// Catálogo dos conversores: só metadados (sem dependências pesadas), usado no
// build da página e no seletor. A implementação de cada um é carregada sob
// demanda pela página (ex.: o JSON ↔ YAML puxa a biblioteca `yaml`).

export interface OptionDef {
  key: string; // nome do parâmetro na URL
  label: string;
  choices: { value: string; label: string }[];
  default: string;
}

export interface ConverterInfo {
  slug: string; // /conversores/<slug>/
  name: string;
  description: string; // uma linha, aparece no seletor (≤ 45 caracteres, testado)
  group: string;
  icon: string; // ícone Tabler da aba
  /** Título da página e texto para buscadores. */
  title: string;
  summary: string;
  a: { label: string; placeholder: string };
  b: { label: string; placeholder: string };
  options: OptionDef[];
  /** Avisos fixos, mostrados abaixo das opções. */
  notes: string[];
  /** Quebrar linhas longas (Base64/URL) ou manter como está (JSON/YAML, rolagem lateral). */
  wrap: boolean;
}

export const converters: readonly ConverterInfo[] = [
  {
    slug: "json-yaml",
    name: "JSON ↔ YAML",
    description: "Converte entre os dois formatos de dados",
    group: "Formatos de dados",
    icon: "braces",
    title: "Conversor JSON ↔ YAML",
    summary: "Converta JSON em YAML e YAML em JSON, nos dois sentidos, enquanto digita. Aponta a linha e a coluna de erros de sintaxe.",
    a: { label: "JSON", placeholder: '{"nome": "toolbox", "tags": ["dev", "texto"]}' },
    b: { label: "YAML", placeholder: "nome: toolbox\ntags:\n  - dev\n  - texto" },
    options: [
      {
        key: "indent",
        label: "Indentação",
        choices: [
          { value: "2", label: "2 espaços" },
          { value: "4", label: "4 espaços" },
        ],
        default: "2",
      },
      {
        key: "sort",
        label: "Chaves",
        choices: [
          { value: "keep", label: "Ordem original" },
          { value: "sort", label: "Ordem alfabética" },
        ],
        default: "keep",
      },
    ],
    notes: [],
    wrap: false,
  },
  {
    slug: "base64",
    name: "Base64",
    description: "Codifica e decodifica texto em Base64",
    group: "Codificação",
    icon: "binary",
    title: "Base64: codificar e decodificar",
    summary: "Codifique texto em Base64 e decodifique Base64 em texto, com acentos (UTF-8) e a variante segura para URLs.",
    a: { label: "Texto", placeholder: "Olá, mundo!" },
    b: { label: "Base64", placeholder: "T2zDoSwgbXVuZG8h" },
    options: [
      {
        key: "variant",
        label: "Variante",
        choices: [
          { value: "standard", label: "Padrão (+ / =)" },
          { value: "url", label: "Segura para URL (- _)" },
        ],
        default: "standard",
      },
    ],
    notes: ["Ao decodificar, as duas variantes são aceitas, com ou sem =, espaços e quebras de linha."],
    wrap: true,
  },
  {
    slug: "url",
    name: "URL encode",
    description: "Codifica texto para usar em URLs",
    group: "Codificação",
    icon: "link",
    title: "URL encode e decode",
    summary: "Codifique e decodifique texto para URLs (percent-encoding): valor de parâmetro, URL inteira ou formulário.",
    a: { label: "Texto", placeholder: "busca=café & pão" },
    b: { label: "Codificado", placeholder: "busca%3Dcaf%C3%A9%20%26%20p%C3%A3o" },
    options: [
      {
        key: "mode",
        label: "Modo",
        choices: [
          { value: "component", label: "Valor (encodeURIComponent)" },
          { value: "uri", label: "URL inteira (encodeURI)" },
          { value: "form", label: "Formulário (espaço vira +)" },
        ],
        default: "component",
      },
    ],
    notes: [],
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
    out[o.key] = v && o.choices.some((c) => c.value === v) ? v : o.default;
  }
  return out;
}
