import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://toolbox.carletti.dev",
  output: "static",
  trailingSlash: "ignore",
  redirects: {
    "/conversores": "/conversores/json-yaml/",
    "/data-hora": "/data-hora/timestamp/",
  },
});
