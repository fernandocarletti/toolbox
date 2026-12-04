// Campo de fuso/cidade com sugestões (datalist): cidades da lista em português e
// todos os fusos IANA do navegador. Código de DOM compartilhado pelas ferramentas de data.
import cities from "../../data/cities.json";
import { nameFromZone, type City } from "../lib/datetime/meeting";
import { isValidTimeZone, localTimeZone } from "../lib/datetime/tz";

export const cityList: City[] = cities;

const zones: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    return [];
  }
})();

const label = (c: City) => `${c.name} — ${c.country}`;
const byLabel = new Map<string, City>(cityList.map((c) => [label(c), c]));

let datalist: HTMLDataListElement | null = null;
/** Um único <datalist> para a página toda. */
export function zoneDatalistId(): string {
  if (!datalist) {
    datalist = document.createElement("datalist");
    datalist.id = "zone-options";
    const known = new Set(cityList.map((c) => c.tz));
    for (const c of cityList) datalist.append(new Option(label(c)));
    for (const z of zones) if (!known.has(z)) datalist.append(new Option(z));
    document.body.append(datalist);
  }
  return datalist.id;
}

/** Texto digitado/escolhido → cidade (ou fuso IANA cru). */
export function resolveZone(text: string): City | null {
  const t = text.trim();
  if (!t) return null;
  const hit = byLabel.get(t);
  if (hit) return hit;
  const lower = t.toLowerCase();
  const byName = cityList.find((c) => c.name.toLowerCase() === lower);
  if (byName) return byName;
  const zone = zones.find((z) => z.toLowerCase() === lower) ?? (isValidTimeZone(t) ? t : null);
  if (zone) return cityList.find((c) => c.tz === zone && c.name === nameFromZone(zone)) ?? { name: nameFromZone(zone), country: zone, tz: zone };
  return null;
}

/** Cidade do fuso do navegador (a primeira da lista com esse fuso, ou o nome do fuso). */
export function localCity(): City {
  const tz = localTimeZone();
  return cityList.find((c) => c.tz === tz) ?? { name: nameFromZone(tz), country: tz, tz };
}

export const zoneLabel = (c: City) => (c.country === c.tz ? c.tz : label(c));
