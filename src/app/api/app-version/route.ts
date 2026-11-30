import { NextRequest, NextResponse } from "next/server";
import {
  ANDROID_APK_DOWNLOAD_URL,
  ANDROID_RELEASE_PAGE_URL,
  ANDROID_VERSION_JSON_URL,
  APP_CHANGELOG,
  CURRENT_APP_VERSION,
  getLatestRelease,
  parseAndroidVersionManifest,
  type AndroidRemoteRelease,
  type AppVersionApiResponse,
} from "@/lib/app-updates";

async function fetchRemoteAndroidManifest(
  bypassCache: boolean,
): Promise<AndroidRemoteRelease | null> {
  try {
    const response = await fetch(ANDROID_VERSION_JSON_URL, {
      ...(bypassCache
        ? { cache: "no-store" as const }
        : { next: { revalidate: 120 } }),
      headers: {
        Accept: "application/json",
        "User-Agent": "MeuBolso-AppUpdateChecker/1.0",
      },
      signal: AbortSignal.timeout(4500),
    });

    if (!response.ok) return null;
    const raw: unknown = await response.json();
    return parseAndroidVersionManifest(raw);
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  const android = await fetchRemoteAndroidManifest(fresh);

  const payload: AppVersionApiResponse = {
    webVersion: CURRENT_APP_VERSION,
    latestRelease: getLatestRelease(),
    changelog: APP_CHANGELOG,
    android,
    fallbackDownloadUrl: ANDROID_APK_DOWNLOAD_URL,
    fallbackReleaseUrl: ANDROID_RELEASE_PAGE_URL,
    checkedAt: new Date().toISOString(),
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": fresh
        ? "no-store"
        : "public, s-maxage=120, stale-while-revalidate=300",
    },
  });
}
