/**
 * Gera dist-apk/android-version.json e dist-apk/release-notes.md a partir de
 * src/lib/app-updates.ts e das variáveis de ambiente do build Android.
 */
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const updatesFile = path.join(rootDir, "src", "lib", "app-updates.ts");
const source = fs.readFileSync(updatesFile, "utf8");

const versionMatch = source.match(
  /export const CURRENT_APP_VERSION\s*=\s*"([^"]+)"/,
);
const appVersion = versionMatch ? versionMatch[1] : "1.3.0";

const runNumber = Number(process.env.GITHUB_RUN_NUMBER || "1");
const versionCode =
  Number(process.env.ANDROID_VERSION_CODE || "0") || 10 + runNumber;
const versionName =
  process.env.ANDROID_VERSION_NAME || `${appVersion}.${runNumber}`;

// Extrai o primeiro bloco de highlights de APP_CHANGELOG
const highlightsBlockMatch = source.match(/highlights:\s*\[([\s\S]*?)\]/);
const notes = [];
if (highlightsBlockMatch) {
  const stringLiteralRegex = /"((?:\\.|[^"\\])*)"/g;
  let match;
  while ((match = stringLiteralRegex.exec(highlightsBlockMatch[1])) !== null) {
    try {
      notes.push(JSON.parse(`"${match[1]}"`));
    } catch {
      notes.push(match[1]);
    }
  }
}

const repoSlug = "saviocsta/gerenciamento-financeiro";
const tag = "android-latest";
const downloadUrl = `https://github.com/${repoSlug}/releases/download/${tag}/MeuBolso-Android.apk`;
const releaseUrl = `https://github.com/${repoSlug}/releases/tag/${tag}`;

const manifest = {
  versionCode,
  versionName,
  webVersion: appVersion,
  publishedAt: new Date().toISOString(),
  downloadUrl,
  releaseUrl,
  notes,
};

const outDir = path.join(rootDir, "dist-apk");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "android-version.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8",
);

const bullets =
  notes.length > 0
    ? notes.map((n) => `- ${n}`).join("\n")
    : "- Melhorias gerais e correções.";

const releaseNotesMd = [
  `APK oficial assinado do **Meu Bolso 2.0 Nativo** para Android (**v${versionName}**, build \`${versionCode}\`) — Kotlin + Jetpack Compose + Offline-First, sincronizado automaticamente com sua conta em https://meu-bolso-sigma-five.vercel.app.`,
  "",
  "### O que mudou nesta atualização",
  bullets,
  "",
  "> Assinado com chave fixa oficial para permitir atualizações por cima sem perder dados.",
].join("\n");

fs.writeFileSync(
  path.join(outDir, "release-notes.md"),
  `${releaseNotesMd}\n`,
  "utf8",
);

console.log(
  `Manifesto Android gerado: v${versionName} (versionCode=${versionCode}, ${notes.length} novidades).`,
);
