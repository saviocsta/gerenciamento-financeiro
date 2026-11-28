import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function sanitizeNextPath(raw: string | null, type: EmailOtpType): string {
  if (type === "recovery") {
    return "/redefinir-senha";
  }
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/inicio";
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type") as EmailOtpType | null;
  const rawNext = searchParams.get("next");

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType)) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.verifyOtp({
        type: rawType,
        token_hash: tokenHash,
      });

      if (!error) {
        return NextResponse.redirect(
          new URL(sanitizeNextPath(rawNext, rawType), origin),
        );
      }
    } catch {
      // Cai no redirecionamento de erro abaixo
    }
  }

  const errorUrl = new URL("/entrar", origin);
  errorUrl.searchParams.set("erro", "link_invalido");
  return NextResponse.redirect(errorUrl);
}
