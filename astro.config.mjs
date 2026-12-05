import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://toolbox.carletti.dev",
  output: "static",
  trailingSlash: "ignore",
  // /converters/ e /date-time/ → sub-página padrão: 301 em public/_redirects (Cloudflare)
});
