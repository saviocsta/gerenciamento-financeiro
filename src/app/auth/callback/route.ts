import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/inicio";
  }
  return raw;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildNativeHandoffResponse(deepLinkUrl: string, intentUrl: string) {
  const safeDeepLink = escapeHtmlAttr(deepLinkUrl);
  const safeIntent = escapeHtmlAttr(intentUrl);
  const safeJsDeepLink = JSON.stringify(deepLinkUrl);

  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="refresh" content="0;url=${safeDeepLink}" />
    <title>Voltando ao Meu Bolso...</title>
    <style>
      body {
        margin: 0;
        min-height: 100dvh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: #0b1120;
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .card {
        width: 100%;
        max-width: 360px;
        padding: 28px 24px;
        border-radius: 28px;
        border: 1px solid rgba(148, 163, 184, 0.25);
        background: #111827;
        text-align: center;
      }
      h1 { margin: 0 0 8px; font-size: 19px; }
      p { margin: 0 0 20px; font-size: 14px; color: #94a3b8; line-height: 1.5; }
      a {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-height: 46px;
        border-radius: 999px;
        background: #14b8a6;
        color: #042f2e;
        font-size: 14px;
        font-weight: 700;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Login concluído!</h1>
      <p>Abrindo sua conta dentro do aplicativo <strong>Meu Bolso</strong>...</p>
      <a href="${safeIntent}">Voltar para o Meu Bolso</a>
    </main>
    <script>
      window.location.replace(${safeJsDeepLink});
    </script>
  </body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const errorDescription = searchParams.get("error_description");
  const isNativeHandoff = searchParams.get("native") === "1";

  // Retorno do Chrome Custom Tabs para o APK Android preservando o PKCE na WebView do app
  if (isNativeHandoff) {
    if (errorDescription || !code) {
      const qs = "erro=oauth";
      return buildNativeHandoffResponse(
        `meubolso://auth/callback?${qs}`,
        `intent://auth/callback?${qs}#Intent;scheme=meubolso;package=com.saviocsta.meubolso;end`,
      );
    }
    const qs = `code=${encodeURIComponent(code)}&next=${encodeURIComponent(nextPath)}`;
    return buildNativeHandoffResponse(
      `meubolso://auth/callback?${qs}`,
      `intent://auth/callback?${qs}#Intent;scheme=meubolso;package=com.saviocsta.meubolso;end`,
    );
  }

  if (errorDescription) {
    const url = new URL("/entrar", origin);
    url.searchParams.set("erro", "oauth");
    return NextResponse.redirect(url);
  }

  if (code) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(new URL(nextPath, origin));
      }
    } catch {
      // Cai no redirecionamento de erro abaixo
    }
  }

  const fallback = new URL("/entrar", origin);
  fallback.searchParams.set("erro", "callback");
  return NextResponse.redirect(fallback);
}
