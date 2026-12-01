import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.saviocsta.meubolso",
  appName: "Meu Bolso",
  webDir: "mobile-shell",
  backgroundColor: "#0B1120",
  server: {
    // No APK, abre direto em /inicio (pula a página de apresentação do site).
    // Se houver sessão válida vai ao Início; se não houver, redireciona para /entrar.
    url: "https://meu-bolso-sigma-five.vercel.app/inicio",
    androidScheme: "https",
    cleartext: false,
    allowNavigation: [
      "meu-bolso-sigma-five.vercel.app",
      "*.supabase.co",
    ],
    errorPath: "offline.html",
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: "#0B1120",
  },
};

export default config;
