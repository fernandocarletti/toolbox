// Implementações carregadas sob demanda: cada uma vira um chunk separado no build
// (o JSON ↔ YAML traz a biblioteca `yaml`, que só baixa quando é escolhido).
import type { Converter } from "./types";

const loaders: Record<string, () => Promise<Converter>> = {
  "json-yaml": () => import("./json-yaml").then((m) => m.jsonYaml),
  "csv-json": () => import("./csv-json").then((m) => m.csvJson),
  base64: () => import("./base64").then((m) => m.base64),
  url: () => import("./url").then((m) => m.url),
};

export function loadConverter(slug: string): Promise<Converter> {
  const load = loaders[slug];
  if (!load) throw new Error(`conversor sem implementação: ${slug}`);
  return load();
}

export const implemented = Object.keys(loaders);
