import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Meu Bolso — Gestão e Planejamento Financeiro",
    short_name: "Meu Bolso",
    description:
      "Sistema web de gestão e planejamento financeiro pessoal em português do Brasil.",
    start_url: "/inicio",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    lang: "pt-BR",
  };
}
