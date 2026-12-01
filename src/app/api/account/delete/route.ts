import { NextResponse, type NextRequest } from "next/server";
import { checkRateLimit, isTrustedSameOrigin } from "@/lib/security/rate-limit";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { deleteAccountSchema } from "@/lib/validators/auth";

export async function POST(request: NextRequest) {
  try {
    if (
      !isTrustedSameOrigin({
        originHeader: request.headers.get("origin"),
        hostHeader: request.headers.get("host"),
      })
    ) {
      return NextResponse.json(
        { error: "Origem da requisição não autorizada." },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = deleteAccountSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Confirmação inválida para exclusão da conta.",
        },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sessão expirada ou não autenticada." },
        { status: 401 },
      );
    }

    const rl = checkRateLimit({
      key: `account-delete:${user.id}`,
      limit: 5,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas em sequência. Aguarde alguns instantes." },
        { status: 429 },
      );
    }

    // Executa a exclusão definitiva (com ON DELETE CASCADE em todas as tabelas)
    // antes de limpar os cookies locais, evitando deslogar o usuário caso haja erro.
    const admin = createSupabaseAdminClient();
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);

    if (deleteError) {
      return NextResponse.json(
        { error: "Não foi possível excluir sua conta no momento. Tente novamente." },
        { status: 500 },
      );
    }

    await supabase.auth.signOut({ scope: "local" }).catch(() => null);

    return NextResponse.json(
      { ok: true, message: "Conta excluída permanentemente." },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro interno ao excluir conta.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
