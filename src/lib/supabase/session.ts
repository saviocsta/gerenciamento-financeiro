import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "./env";
import type { Database } from "./types";

const PROTECTED_PREFIXES = [
  "/inicio",
  "/lancamentos",
  "/planejar",
  "/relatorios",
  "/ia",
  "/pagamentos",
  "/categorias",
  "/planejamentos",
  "/conta",
];
const AUTH_ONLY_ROUTES = ["/entrar", "/cadastro", "/recuperar-senha"];

function isPathMatching(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Detecta se a requisição veio do aplicativo Android (APK / Capacitor WebView).
 * No APK, a página de apresentação "/" nunca deve ser renderizada.
 */
export function isAndroidApkRequest(headers: Pick<Headers, "get">): boolean {
  const requestedWith = (headers.get("x-requested-with") ?? "").toLowerCase();
  if (requestedWith === "com.saviocsta.meubolso") {
    return true;
  }
  const ua = headers.get("user-agent") ?? "";
  if (ua.includes("MeuBolsoAndroid")) {
    return true;
  }
  if (/Android/i.test(ua) && /;\s*wv\)/i.test(ua)) {
    return true;
  }
  return false;
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const config = getSupabasePublicConfig();
  if (!config) {
    return response;
  }

  const supabase = createServerClient<Database>(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Sempre validar com getUser() no servidor (nunca confiar apenas em getSession()).
  // Em caso de falha transitória de rede (ex.: instabilidade momentânea), não derrubar a sessão
  // se o cookie de autenticação ainda existir.
  let user = null;
  let isTransientNetworkError = false;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
    if (result.error && (result.error.status === 0 || result.error.status === 503 || result.error.status === 504)) {
      isTransientNetworkError = true;
    }
  } catch {
    isTransientNetworkError = true;
  }

  const { pathname } = request.nextUrl;
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  // No APK Android, nunca exibir a página de apresentação "/":
  // redireciona antes de renderizar (HTTP 307, sem piscar).
  if (pathname === "/" && isAndroidApkRequest(request.headers)) {
    const targetUrl = request.nextUrl.clone();
    targetUrl.pathname =
      user || (isTransientNetworkError && hasAuthCookie)
        ? "/inicio"
        : "/entrar";
    targetUrl.search = "";
    return NextResponse.redirect(targetUrl);
  }

  if (!user && isPathMatching(pathname, PROTECTED_PREFIXES)) {
    if (isTransientNetworkError && hasAuthCookie) {
      return response;
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/entrar";
    loginUrl.searchParams.set("proximo", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isPathMatching(pathname, AUTH_ONLY_ROUTES)) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = "/inicio";
    appUrl.search = "";
    return NextResponse.redirect(appUrl);
  }

  return response;
}
