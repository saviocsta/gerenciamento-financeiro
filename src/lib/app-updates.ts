/**
 * Catálogo central de versões, novidades ("O que mudou") e metadados
 * de atualização do aplicativo Android (Meu Bolso).
 *
 * Ao lançar uma nova versão, adicione a entrada no topo de `APP_CHANGELOG`
 * e atualize `CURRENT_APP_VERSION`: o modal de novidades no app, a tela Conta
 * e o arquivo `android-version.json` do GitHub Releases são atualizados automaticamente.
 */

export interface AppReleaseEntry {
  version: string;
  date: string; // YYYY-MM-DD
  title: string;
  highlights: readonly string[];
}

export interface AndroidRemoteRelease {
  versionCode: number;
  versionName: string;
  publishedAt: string | null;
  downloadUrl: string;
  releaseUrl: string;
  notes: string[];
}

export interface AppVersionApiResponse {
  webVersion: string;
  latestRelease: AppReleaseEntry;
  changelog: readonly AppReleaseEntry[];
  android: AndroidRemoteRelease | null;
  fallbackDownloadUrl: string;
  fallbackReleaseUrl: string;
  checkedAt: string;
}

export const CURRENT_APP_VERSION = "1.4.0";

export const ANDROID_RELEASE_TAG = "android-latest";
export const ANDROID_REPO_SLUG = "saviocsta/gerenciamento-financeiro";
export const ANDROID_APK_DOWNLOAD_URL = `https://github.com/${ANDROID_REPO_SLUG}/releases/download/${ANDROID_RELEASE_TAG}/MeuBolso-Android.apk`;
export const ANDROID_VERSION_JSON_URL = `https://github.com/${ANDROID_REPO_SLUG}/releases/download/${ANDROID_RELEASE_TAG}/android-version.json`;
export const ANDROID_RELEASE_PAGE_URL = `https://github.com/${ANDROID_REPO_SLUG}/releases/tag/${ANDROID_RELEASE_TAG}`;

export const LAST_SEEN_VERSION_STORAGE_KEY = "meubolso:last-seen-version";
export const DISMISSED_ANDROID_BUILD_STORAGE_KEY =
  "meubolso:dismissed-android-build";
export const OPEN_WHATS_NEW_EVENT = "meubolso:open-whats-new";

export const APP_CHANGELOG: readonly AppReleaseEntry[] = [
  {
    version: "1.4.0",
    date: "2026-11-30",
    title: "Tela de Gastos mais limpa, direta e sem poluição visual",
    highlights: [
      "Card de resumo unificado: saldo em destaque no topo (com rótulo dinâmico como \"Saldo dos pagos\" ou \"Saldo dos pendentes\") e Entradas, Saídas e Guardado numa única linha abaixo.",
      "Filtros recolhidos em painel de baixo para cima: busca e botão \"Filtros (N)\" na mesma linha, com chips removíveis para os filtros ativos.",
      "Seletor de mês simplificado: tocar no mês abre \"Mês atual\", \"Todos os meses\" e a opção \"Somar mês anterior\".",
      "Menos repetições: os detalhes de Salário, 13º e renda automática agora abrem ao tocar em \"Entradas ›\".",
      "Lixeira movida para um ícone discreto com contador no topo, liberando ainda mais espaço para ver seus lançamentos logo ao abrir a tela.",
      "Correções nos múltiplos empréstimos CLT: evita duplicação do salário ao salvar um 2º empréstimo, preserva valores ao alternar entre mensal e quinzenal e exibe avisos de validação direto junto ao botão Salvar.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-30",
    title: "Valor exato na quinzena e atualizações dentro do app",
    highlights: [
      "Valor exato (R$) na 1ª quinzena: na tela de Salário agora você pode escolher entre porcentagem (%) ou digitar o valor exato recebido na 1ª quinzena.",
      "Aviso automático de nova versão no app Android: quando sair atualização, aparece uma notificação no app para baixar e instalar por cima sem precisar pedir link.",
      "Botão \"Procurar por atualizações\" na tela Conta para checar manualmente a qualquer momento.",
      "Resumo automático de novidades (\"O que mudou\") exibido assim que o Meu Bolso é atualizado.",
      "Assinatura oficial fixa no APK Android para instalar futuras atualizações por cima sem perder dados.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-29",
    title: "App Android oficial e navegação renovada",
    highlights: [
      "Aplicativo Android oficial com login Google integrado via navegador seguro.",
      "Menu lateral e barra inferior em formato pílula com efeito blur e animações suaves.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-28",
    title: "Salário CLT completo, empréstimos e aumentos agendados",
    highlights: [
      "Cálculo automático de salário CLT (INSS, IRRF, descontos da empresa e múltiplos empréstimos consignados com início e término).",
      "Agendamento de aumentos salariais futuros e regra automática de férias.",
    ],
  },
];

export function getLatestRelease(): AppReleaseEntry {
  return APP_CHANGELOG[0]!;
}

export function isTrustedReleaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "github.com") return false;
    return parsed.pathname.startsWith(`/${ANDROID_REPO_SLUG}/releases/`);
  } catch {
    return false;
  }
}

export function parseAndroidVersionManifest(
  raw: unknown,
): AndroidRemoteRelease | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const versionCode =
    typeof obj.versionCode === "number" &&
    Number.isSafeInteger(obj.versionCode) &&
    obj.versionCode > 0
      ? obj.versionCode
      : typeof obj.versionCode === "string" && /^\d+$/.test(obj.versionCode.trim())
        ? Number(obj.versionCode.trim())
        : 0;

  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) {
    return null;
  }

  const versionName =
    typeof obj.versionName === "string" && obj.versionName.trim().length > 0
      ? obj.versionName.trim().slice(0, 40)
      : String(versionCode);

  const downloadUrl =
    typeof obj.downloadUrl === "string" && isTrustedReleaseUrl(obj.downloadUrl)
      ? obj.downloadUrl
      : ANDROID_APK_DOWNLOAD_URL;

  const releaseUrl =
    typeof obj.releaseUrl === "string" && isTrustedReleaseUrl(obj.releaseUrl)
      ? obj.releaseUrl
      : ANDROID_RELEASE_PAGE_URL;

  const publishedAt =
    typeof obj.publishedAt === "string" && obj.publishedAt.trim().length > 0
      ? obj.publishedAt.trim().slice(0, 40)
      : null;

  const notes = Array.isArray(obj.notes)
    ? obj.notes
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .slice(0, 12)
    : [];

  return {
    versionCode,
    versionName,
    publishedAt,
    downloadUrl,
    releaseUrl,
    notes,
  };
}

export function hasNewerAndroidVersion(
  installedVersionCode: number | null | undefined,
  remoteVersionCode: number | null | undefined,
): boolean {
  if (
    typeof installedVersionCode !== "number" ||
    !Number.isFinite(installedVersionCode) ||
    installedVersionCode <= 0
  ) {
    return false;
  }
  if (
    typeof remoteVersionCode !== "number" ||
    !Number.isFinite(remoteVersionCode) ||
    remoteVersionCode <= 0
  ) {
    return false;
  }
  return remoteVersionCode > installedVersionCode;
}

export function shouldShowWhatsNew(
  lastSeenVersion: string | null | undefined,
  currentVersion: string = CURRENT_APP_VERSION,
): boolean {
  return (lastSeenVersion ?? "").trim() !== currentVersion.trim();
}
