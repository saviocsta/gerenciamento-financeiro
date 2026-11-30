import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.saviocsta.meubolso",
  appName: "Meu Bolso",
  webDir: "mobile-shell",
  backgroundColor: "#0B1120",
  server: {
    url: "https://meu-bolso-sigma-five.vercel.app",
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
