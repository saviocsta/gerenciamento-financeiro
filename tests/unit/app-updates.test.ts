import { describe, expect, it } from "vitest";
import {
  ANDROID_APK_DOWNLOAD_URL,
  APP_CHANGELOG,
  CURRENT_APP_VERSION,
  getLatestRelease,
  hasNewerAndroidVersion,
  isTrustedReleaseUrl,
  parseAndroidVersionManifest,
  shouldShowWhatsNew,
} from "@/lib/app-updates";

describe("Atualizações do aplicativo e novidades (O que mudou)", () => {
  it("mantém a versão atual sincronizada com a primeira entrada do changelog", () => {
    const latest = getLatestRelease();
    expect(latest.version).toBe(CURRENT_APP_VERSION);
    expect(latest.highlights.length).toBeGreaterThan(0);
    expect(APP_CHANGELOG.length).toBeGreaterThanOrEqual(1);
  });

  it("decide corretamente quando exibir o modal de novidades após atualizar", () => {
    expect(shouldShowWhatsNew(null, "1.3.0")).toBe(true);
    expect(shouldShowWhatsNew("1.2.0", "1.3.0")).toBe(true);
    expect(shouldShowWhatsNew("1.3.0", "1.3.0")).toBe(false);
    expect(shouldShowWhatsNew(" 1.3.0 ", "1.3.0")).toBe(false);
  });

  it("compara versionCode instalado com a versão remota do APK Android", () => {
    expect(hasNewerAndroidVersion(17, 18)).toBe(true);
    expect(hasNewerAndroidVersion(18, 18)).toBe(false);
    expect(hasNewerAndroidVersion(19, 18)).toBe(false);
    expect(hasNewerAndroidVersion(0, 18)).toBe(false);
    expect(hasNewerAndroidVersion(17, null)).toBe(false);
  });

  it("valida o manifesto android-version.json e bloqueia URLs não confiáveis", () => {
    expect(isTrustedReleaseUrl(ANDROID_APK_DOWNLOAD_URL)).toBe(true);
    expect(isTrustedReleaseUrl("https://evil.example.com/app.apk")).toBe(false);
    expect(isTrustedReleaseUrl("http://github.com/saviocsta/gerenciamento-financeiro/releases/download/android-latest/MeuBolso-Android.apk")).toBe(false);

    const parsed = parseAndroidVersionManifest({
      versionCode: 21,
      versionName: "1.3.0",
      publishedAt: "2026-11-30T03:00:00Z",
      downloadUrl: "https://evil.example.com/fake.apk",
      notes: ["Novidade A", "", 123, "  Novidade B  "],
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.versionCode).toBe(21);
    expect(parsed?.versionName).toBe("1.3.0");
    // URL maliciosa é substituída pela URL oficial confiável
    expect(parsed?.downloadUrl).toBe(ANDROID_APK_DOWNLOAD_URL);
    expect(parsed?.notes).toEqual(["Novidade A", "Novidade B"]);

    expect(parseAndroidVersionManifest({ versionCode: -1 })).toBeNull();
    expect(parseAndroidVersionManifest(null)).toBeNull();
  });
});
