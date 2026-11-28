import { NextResponse } from "next/server";
import { DEFAULT_TIMEZONE } from "@/lib/finance/dates";
import { getSupabasePublicConfig } from "@/lib/supabase/env";

export async function GET() {
  const supabaseConfigured = Boolean(getSupabasePublicConfig());

  return NextResponse.json(
    {
      status: "ok",
      application: "Meu Bolso",
      timezone: DEFAULT_TIMEZONE,
      supabaseConfigured,
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
