import { NextResponse } from "next/server";
import { DEFAULT_TIMEZONE, todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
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
      key: `account-export:${user.id}`,
      limit: 10,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Muitas exportações seguidas. Aguarde um momento." },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        },
      );
    }

    const [
      { data: profile, error: profileError },
      { data: plans, error: plansError },
      { data: categories },
      { data: accounts },
      { data: creditCards },
      { data: creditCardStatements },
      { data: paySchedules },
      { data: payEvents },
      { data: holidays },
      { data: recurrences },
      { data: transactions },
      { data: goals },
      { data: scenarios },
      { data: importBatches },
      { data: aiConversations },
      { data: aiMessages },
      { data: aiCategorizationRules },
      { data: aiUsageLogs },
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("plans")
        .select("*")
        .eq("user_id", user.id)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase.from("categories").select("*").eq("user_id", user.id),
      supabase.from("accounts").select("*").eq("user_id", user.id),
      supabase.from("credit_cards").select("*").eq("user_id", user.id),
      supabase.from("credit_card_statements").select("*").eq("user_id", user.id),
      supabase.from("pay_schedules").select("*").eq("user_id", user.id),
      supabase.from("pay_events").select("*").eq("user_id", user.id),
      supabase.from("holidays").select("*").eq("user_id", user.id),
      supabase.from("recurrences").select("*").eq("user_id", user.id),
      supabase.from("transactions").select("*").eq("user_id", user.id),
      supabase.from("goals").select("*").eq("user_id", user.id),
      supabase.from("scenarios").select("*").eq("user_id", user.id),
      supabase.from("import_batches").select("*").eq("user_id", user.id),
      supabase.from("ai_conversations").select("*").eq("user_id", user.id),
      supabase.from("ai_messages").select("*").eq("user_id", user.id),
      supabase.from("ai_categorization_rules").select("*").eq("user_id", user.id),
      supabase.from("ai_usage_logs").select("*").eq("user_id", user.id),
    ]);

    if (profileError || plansError) {
      return NextResponse.json(
        { error: "Não foi possível consultar os dados da conta." },
        { status: 500 },
      );
    }

    const exportDate = todayIsoInSaoPaulo();
    const payload = {
      schemaVersion: 6,
      application: "Meu Bolso",
      exportedAt: new Date().toISOString(),
      timezone: DEFAULT_TIMEZONE,
      account: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at,
        providers: user.app_metadata?.providers ?? [],
      },
      profile: profile ?? null,
      plans: plans ?? [],
      categories: categories ?? [],
      accounts: accounts ?? [],
      creditCards: creditCards ?? [],
      creditCardStatements: creditCardStatements ?? [],
      paySchedules: paySchedules ?? [],
      payEvents: payEvents ?? [],
      holidays: holidays ?? [],
      recurrences: recurrences ?? [],
      transactions: transactions ?? [],
      goals: goals ?? [],
      scenarios: scenarios ?? [],
      importBatches: importBatches ?? [],
      aiConversations: aiConversations ?? [],
      aiMessages: aiMessages ?? [],
      aiCategorizationRules: aiCategorizationRules ?? [],
      aiUsageLogs: aiUsageLogs ?? [],
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="meu-bolso-dados-${exportDate}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro interno ao exportar dados.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
