// Ferramentas de data e hora: uma URL cada (/data-hora/<slug>/), mesma página.
export interface DateToolInfo {
  slug: string;
  name: string;
  description: string; // ≤ 45 caracteres (aparece no seletor)
  icon: string; // ícone Tabler da aba
  title: string;
  summary: string;
}

export const dateTools: readonly DateToolInfo[] = [
  {
    slug: "timestamp",
    name: "Timestamp",
    icon: "clock-hour-4",
    description: "Unix, ISO e datas em vários formatos",
    title: "Conversor de timestamp",
    summary: "Converta timestamps Unix (segundos, milissegundos, micro e nano) e datas ISO 8601 em data legível, em qualquer fuso. Aceita uma lista, um por linha.",
  },
  {
    slug: "diferenca",
    name: "Diferença entre datas",
    icon: "calendar-stats",
    description: "Dias corridos, dias úteis e prazos",
    title: "Diferença entre datas e dias úteis",
    summary: "Calcule anos, meses, dias e horas entre duas datas, dias úteis com feriados nacionais, e prazos: some ou subtraia horas, dias, dias úteis, meses ou anos.",
  },
  {
    slug: "fusos",
    name: "Fusos horários",
    icon: "world",
    description: "Encontre um horário para a reunião",
    title: "Fusos horários para marcar reunião",
    summary: "Compare o horário de várias cidades lado a lado, veja quem está no expediente e copie o horário da reunião em todos os fusos.",
  },
];

export const DEFAULT_DATE_TOOL = "timestamp";

export const dateToolBySlug = (slug: string) => dateTools.find((t) => t.slug === slug);
