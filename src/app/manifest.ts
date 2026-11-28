import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Meu Bolso — Gestão e Planejamento Financeiro",
    short_name: "Meu Bolso",
    description:
      "Sistema web de gestão e planejamento financeiro pessoal em português do Brasil.",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    lang: "pt-BR",
    categories: ["finance", "productivity"],
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Início",
        short_name: "Início",
        url: "/inicio",
      },
      {
        name: "Lançamentos",
        short_name: "Lançar",
        url: "/lancamentos",
      },
      {
        name: "Planejar e Previsão",
        short_name: "Planejar",
        url: "/planejar",
      },
      {
        name: "Relatórios e Importação",
        short_name: "Relatórios",
        url: "/relatorios",
      },
    ],
  };
}
