import type { APIRoute } from "astro";
import { sitemap } from "../lib/seo";

export const GET: APIRoute = ({ site }) =>
  new Response(sitemap(String(site)), { headers: { "Content-Type": "application/xml; charset=utf-8" } });
