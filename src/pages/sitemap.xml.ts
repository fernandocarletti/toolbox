import type { APIRoute } from "astro";
import { sitemap } from "../lib/seo";
import rates from "../../data/rates.json";

// a renda fixa e o "amortizar ou investir neste mês" mudam quando as taxas mudam (CDI, Selic): a data mais recente delas
const ratesDate = [rates.cdi.date, rates.selicOver.date, rates.selicTarget.date].sort().at(-1)!;

export const GET: APIRoute = ({ site }) =>
  new Response(sitemap(String(site), { "/fixed-income/": ratesDate, "/amortize-or-invest/": ratesDate }), { headers: { "Content-Type": "application/xml; charset=utf-8" } });
