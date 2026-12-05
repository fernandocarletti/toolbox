import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://toolbox.carletti.dev",
  output: "static",
  trailingSlash: "ignore",
  redirects: {
    "/converters": "/converters/json-yaml/",
    "/date-time": "/date-time/timestamp/",
    "/pt/converters": "/pt/converters/json-yaml/",
    "/es/converters": "/es/converters/json-yaml/",
    "/pt/date-time": "/pt/date-time/timestamp/",
    "/es/date-time": "/es/date-time/timestamp/",
  },
});
