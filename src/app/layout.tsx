import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Meu Bolso — Gestão e Planejamento Financeiro",
    template: "%s · Meu Bolso",
  },
  description:
    "Planejamento financeiro pessoal em português do Brasil: múltiplos planejamentos, ciclos entre pagamentos, parcelas, previsão de saldo e privacidade.",
  applicationName: "Meu Bolso",
  manifest: "/manifest.webmanifest",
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
      </body>
    </html>
  );
}
