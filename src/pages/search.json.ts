import { buildSearchIndex } from "../search-index";

// gerado no build (site estático): a paleta Ctrl/Cmd+K baixa na primeira vez que abre
export const GET = () =>
  new Response(JSON.stringify(buildSearchIndex()), { headers: { "Content-Type": "application/json; charset=utf-8" } });
