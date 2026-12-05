// Ferramentas de data e hora: uma URL cada (/date-time/<slug>/), mesma página.
// Textos no dicionário (src/i18n/datetime.ts): dt.<slug>.name | description | title | summary.
export interface DateToolInfo {
  slug: string;
  icon: string; // ícone Tabler da aba
}

export const dateTools: readonly DateToolInfo[] = [
  { slug: "timestamp", icon: "clock-hour-4" },
  { slug: "difference", icon: "calendar-stats" },
  { slug: "time-zones", icon: "world" },
];

export const DEFAULT_DATE_TOOL = "timestamp";

export const dateToolBySlug = (slug: string) => dateTools.find((t) => t.slug === slug);
