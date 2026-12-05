// Campo de fuso/cidade com sugestões (datalist): cidades da lista no idioma atual e todos
// os fusos IANA do navegador. Código de DOM compartilhado pelas ferramentas de data.
import cities from "../../data/cities.json";
import { cityName, countryName, localizePlaceName, nameFromZone, type City } from "../lib/datetime/meeting";
import { isValidTimeZone, localTimeZone } from "../lib/datetime/tz";
import { getLocale, onLocaleChange, LOCALES } from "../i18n";

export const cityList: City[] = cities as City[];

const zones: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    return [];
  }
})();

/** Rótulo da sugestão: "Tokyo — Japan" (no idioma atual); fuso cru para quem não é cidade. */
export const zoneLabel = (c: City, l = getLocale()) => (c.cc ? `${cityName(c, l)} — ${countryName(c.cc, l)}` : cityName(c, l));

let datalist: HTMLDataListElement | null = null;
function fillDatalist() {
  if (!datalist) return;
  const known = new Set(cityList.map((c) => c.tz));
  datalist.replaceChildren(
    ...cityList.map((c) => new Option(zoneLabel(c))),
    ...zones.filter((z) => !known.has(z)).map((z) => new Option(z)),
  );
}

/** Um único <datalist> para a página toda, refeito quando o idioma muda. */
export function zoneDatalistId(): string {
  if (!datalist) {
    datalist = document.createElement("datalist");
    datalist.id = "zone-options";
    document.body.append(datalist);
    fillDatalist();
    onLocaleChange(fillDatalist);
  }
  return datalist.id;
}

/** Texto digitado/escolhido → cidade (ou fuso IANA cru). Aceita rótulos e nomes de qualquer idioma. */
export function resolveZone(text: string): City | null {
  const t = text.trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  for (const l of LOCALES) {
    const hit = cityList.find((c) => zoneLabel(c, l) === t || cityName(c, l).toLowerCase() === lower);
    if (hit) return hit;
  }
  const zone = zones.find((z) => z.toLowerCase() === lower) ?? (isValidTimeZone(t) ? t : null);
  // fuso IANA: se alguma cidade da lista usa esse fuso, devolve ela (nome e país traduzidos)
  if (zone) return cityList.find((c) => c.tz === zone) ?? { name: nameFromZone(zone), cc: null, tz: zone };
  return null;
}

/** Cidade do fuso do navegador (a primeira da lista com esse fuso, ou o nome do fuso). */
export function localCity(): City {
  const tz = localTimeZone();
  return cityList.find((c) => c.tz === tz) ?? { name: nameFromZone(tz), cc: null, tz };
}

/** Nome de um lugar salvo (URL, outro idioma) no idioma atual. */
export const placeName = (name: string, tz: string) => localizePlaceName(name, tz, cityList, getLocale());

/** Nome curto de uma cidade no idioma atual. */
export const nameOf = (c: City) => cityName(c, getLocale());
