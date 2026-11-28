import type { Metadata, Viewport } from "next";
import { OfflinePwaManager } from "@/components/layout/offline-pwa-manager";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Meu Bolso — Gestão e Planejamento Financeiro",
    template: "%s · Meu Bolso",
  },
  description:
    "Planejamento financeiro pessoal em português do Brasil: múltiplos planejamentos, ciclos entre pagamentos, parcelas, previsão de saldo, importação/exportação, IA e privacidade.",
  applicationName: "Meu Bolso",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/icon.svg",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Meu Bolso",
    title: "Meu Bolso — Gestão e Planejamento Financeiro",
    description:
      "Organize múltiplos planejamentos, ciclos entre pagamentos, cartões, parcelas, metas e previsões com privacidade total.",
  },
  twitter: {
    card: "summary",
    title: "Meu Bolso — Gestão e Planejamento Financeiro",
    description:
      "Planejamento financeiro pessoal em português do Brasil com cálculos determinísticos em centavos.",
  },
  appleWebApp: {
    capable: true,
    title: "Meu Bolso",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0f766e" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1120" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" data-theme="system" suppressHydrationWarning>
      <body className="min-h-dvh antialiased selection:bg-teal-600/20 selection:text-teal-900 dark:selection:text-teal-200">
        {children}
        <OfflinePwaManager />
      </body>
    </html>
  );
}
