import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  generateCsvExport,
  generateJsonExport,
  generatePdfExport,
  generateXlsxExport,
  type ExportableTransaction,
} from "@/lib/import-export/export";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  planId: z.string().uuid(),
  format: z.enum(["xlsx", "csv", "pdf", "json"]),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  categoryId: z.string().uuid().optional(),
});

function slugifyFilePart(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "planejamento"
  );
}

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const parsed = querySchema.safeParse({
      planId: sp.get("planId") ?? "",
      format: sp.get("format") ?? "",
      from: sp.get("from") || undefined,
      to: sp.get("to") || undefined,
      categoryId: sp.get("categoryId") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Parâmetros de exportação inválidos." },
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
      key: `reports-export:${user.id}`,
      limit: 30,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Muitas exportações seguidas. Aguarde um momento." },
        { status: 429 },
      );
    }

    const { data: plan } = await supabase
      .from("plans")
      .select("id, name")
      .eq("id", parsed.data.planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!plan) {
      return NextResponse.json(
        { error: "Planejamento não encontrado." },
        { status: 404 },
      );
    }

    let txQuery = supabase
      .from("transactions")
      .select("*")
      .eq("plan_id", plan.id)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("date", { ascending: true })
      .order("created_at", { ascending: true });

    if (parsed.data.from) txQuery = txQuery.gte("date", parsed.data.from);
    if (parsed.data.to) txQuery = txQuery.lte("date", parsed.data.to);
    if (parsed.data.categoryId) {
      txQuery = txQuery.eq("category_id", parsed.data.categoryId);
    }

    const [{ data: transactions }, { data: categories }, { data: cards }] =
      await Promise.all([
        txQuery,
        supabase
          .from("categories")
          .select("id, name")
          .eq("plan_id", plan.id),
        supabase
          .from("credit_cards")
          .select("id, name")
          .eq("plan_id", plan.id),
      ]);

    const catMap = new Map((categories ?? []).map((c) => [c.id, c.name]));
    const cardMap = new Map((cards ?? []).map((c) => [c.id, c.name]));

    const rows: ExportableTransaction[] = (transactions ?? []).map((tx) => ({
      id: tx.id,
      date: tx.date,
      description: tx.description,
      type: tx.type,
      amountCents: Number(tx.amount_cents),
      categoryName: tx.category_id ? (catMap.get(tx.category_id) ?? "") : "",
      creditCardName: tx.credit_card_id
        ? (cardMap.get(tx.credit_card_id) ?? "")
        : "",
      status: tx.status,
      isMandatory: tx.is_mandatory,
      installmentLabel:
        tx.installment_number && tx.installment_total
          ? `${tx.installment_number}/${tx.installment_total}`
          : "",
      notes: tx.notes,
    }));

    const exportDate = todayIsoInSaoPaulo();
    const baseName = `meu-bolso-${slugifyFilePart(plan.name)}-${exportDate}`;
    const meta = {
      planName: plan.name,
      exportedAtIso: new Date().toISOString(),
      fromDate: parsed.data.from,
      toDate: parsed.data.to,
      categoryFilterName: parsed.data.categoryId
        ? catMap.get(parsed.data.categoryId)
        : undefined,
    };

    if (parsed.data.format === "csv") {
      const csv = generateCsvExport(rows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (parsed.data.format === "json") {
      const json = generateJsonExport(rows, meta);
      return new NextResponse(json, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (parsed.data.format === "xlsx") {
      const xlsxBytes = await generateXlsxExport(rows, meta);
      return new NextResponse(Buffer.from(xlsxBytes), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const pdfBytes = generatePdfExport(rows, meta);
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${baseName}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro interno ao gerar arquivo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
