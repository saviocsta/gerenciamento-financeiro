"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { suggestCategoryForDescription } from "@/lib/ai/categorizer";
import {
  buildCandidatesFromGrid,
  computeDedupHash,
  MAX_IMPORT_FILE_BYTES,
  parseBackupJsonToCandidates,
  parseCsvTextToGrid,
  parseOfxTextToCandidates,
  parseXlsxBufferToGrid,
  stripAccents,
  type ImportFormat,
  type ParsedImportPreview,
} from "@/lib/import-export/parse";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";

export interface ParseImportActionResult {
  ok: boolean;
  message?: string;
  preview?: ParsedImportPreview;
  categoryIdByTempId?: Record<string, string | null>;
}

export interface CommitImportActionResult {
  ok: boolean;
  message: string;
  batchId?: string;
  importedCount?: number;
}

const commitImportSchema = z.object({
  planId: z.string().uuid("Planejamento inválido."),
  format: z.enum(["xlsx", "csv", "ofx", "json"]),
  fileName: z.string().trim().min(1).max(200),
  duplicateCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  mapping: z.record(z.string(), z.unknown()).optional(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(160),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        amountCents: z.number().int().positive().max(999_999_999_99),
        type: z.enum(["income", "expense", "savings"]),
        categoryId: z.string().uuid().nullable().optional(),
        status: z.enum(["paid", "pending"]),
        notes: z.string().max(400).optional(),
      }),
    )
    .min(1, "Selecione ao menos um lançamento para importar.")
    .max(5000, "Limite de 5.000 lançamentos por importação."),
});

function detectFormatFromFileName(fileName: string): ImportFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx")) return "xlsx";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".ofx") || lower.endsWith(".qfx")) return "ofx";
  if (lower.endsWith(".json")) return "json";
  return null;
}

function revalidateImportRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/lancamentos");
  revalidatePath("/planejar");
  revalidatePath("/relatorios");
  revalidatePath("/categorias");
}

export async function parseImportFileAction(
  formData: FormData,
): Promise<ParseImportActionResult> {
  const planId = String(formData.get("planId") ?? "").trim();
  const file = formData.get("file");

  if (!z.string().uuid().safeParse(planId).success) {
    return { ok: false, message: "Planejamento inválido." };
  }

  if (!(file instanceof File)) {
    return { ok: false, message: "Selecione um arquivo para importar." };
  }

  if (file.size === 0) {
    return { ok: false, message: "O arquivo enviado está vazio." };
  }

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return {
      ok: false,
      message: "O arquivo excede o limite de 5 MB.",
    };
  }

  const format = detectFormatFromFileName(file.name);
  if (!format) {
    return {
      ok: false,
      message:
        "Formato não suportado. Envie arquivos .xlsx, .csv, .ofx ou backup .json.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: plan } = await supabase
    .from("plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!plan) {
    return { ok: false, message: "Planejamento não encontrado." };
  }

  const [{ data: existingTx }, { data: categories }, { data: learnedRules }] =
    await Promise.all([
      supabase
        .from("transactions")
        .select("date, type, amount_cents, description, dedup_hash")
        .eq("plan_id", planId)
        .is("deleted_at", null),
      supabase
        .from("categories")
        .select("id, name, kind")
        .eq("plan_id", planId),
      supabase
        .from("ai_categorization_rules")
        .select("pattern, category_id, hits")
        .eq("plan_id", planId),
    ]);

  const existingHashes = new Set<string>();
  for (const tx of existingTx ?? []) {
    if (tx.dedup_hash) existingHashes.add(tx.dedup_hash);
    existingHashes.add(
      computeDedupHash({
        date: tx.date,
        type: tx.type,
        amountCents: Number(tx.amount_cents),
        description: tx.description,
      }),
    );
  }

  try {
    let preview: ParsedImportPreview;

    if (format === "xlsx") {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      // Validação de assinatura ZIP (PK\x03\x04) para arquivos .xlsx
      if (
        bytes.length < 4 ||
        bytes[0] !== 0x50 ||
        bytes[1] !== 0x4b
      ) {
        return {
          ok: false,
          message:
            "O arquivo .xlsx não possui assinatura válida de planilha Excel.",
        };
      }
      const grid = await parseXlsxBufferToGrid(arrayBuf);
      const built = buildCandidatesFromGrid({
        headers: grid.headers,
        rows: grid.rows,
        existingHashes,
      });
      preview = {
        format: "xlsx",
        fileName: file.name,
        layout: built.layout,
        headers: grid.headers,
        rawRows: grid.rows.slice(0, 1500),
        suggestedMapping: built.mapping,
        ignoredTotalRows: built.ignoredTotalRows,
        skippedInvalidRows: built.skippedInvalidRows,
        candidates: built.candidates,
      };
    } else if (format === "csv") {
      const text = await file.text();
      const grid = parseCsvTextToGrid(text);
      const built = buildCandidatesFromGrid({
        headers: grid.headers,
        rows: grid.rows,
        existingHashes,
      });
      preview = {
        format: "csv",
        fileName: file.name,
        layout: built.layout,
        headers: grid.headers,
        rawRows: grid.rows.slice(0, 1500),
        suggestedMapping: built.mapping,
        ignoredTotalRows: built.ignoredTotalRows,
        skippedInvalidRows: built.skippedInvalidRows,
        candidates: built.candidates,
      };
    } else if (format === "ofx") {
      const text = await file.text();
      const parsed = parseOfxTextToCandidates(text, existingHashes);
      preview = {
        format: "ofx",
        fileName: file.name,
        layout: "list",
        headers: [],
        rawRows: [],
        suggestedMapping: {
          descriptionCol: -1,
          dateCol: -1,
          amountCol: -1,
          typeCol: -1,
          categoryCol: -1,
          statusCol: -1,
        },
        ignoredTotalRows: 0,
        skippedInvalidRows: parsed.skippedInvalidRows,
        candidates: parsed.candidates,
      };
    } else {
      const text = await file.text();
      const parsed = parseBackupJsonToCandidates(text, existingHashes);
      preview = {
        format: "json",
        fileName: file.name,
        layout: "list",
        headers: [],
        rawRows: [],
        suggestedMapping: {
          descriptionCol: -1,
          dateCol: -1,
          amountCol: -1,
          typeCol: -1,
          categoryCol: -1,
          statusCol: -1,
        },
        ignoredTotalRows: 0,
        skippedInvalidRows: parsed.skippedInvalidRows,
        candidates: parsed.candidates,
      };
    }

    if (preview.candidates.length === 0 && preview.rawRows.length === 0) {
      return {
        ok: false,
        message:
          "Nenhum lançamento válido foi encontrado no arquivo. Verifique o conteúdo e tente novamente.",
      };
    }

    // Mapeia nomes de categorias existentes automaticamente
    const catByNormName = new Map<string, string>();
    for (const cat of categories ?? []) {
      catByNormName.set(stripAccents(cat.name), cat.id);
    }

    const ruleInputs = (learnedRules ?? []).map((r) => ({
      pattern: r.pattern,
      categoryId: r.category_id,
      hits: r.hits,
    }));

    const categoryIdByTempId: Record<string, string | null> = {};
    for (const cand of preview.candidates) {
      if (cand.categoryName) {
        const matched = catByNormName.get(stripAccents(cand.categoryName));
        if (matched) {
          categoryIdByTempId[cand.tempId] = matched;
          continue;
        }
      }
      const suggested = suggestCategoryForDescription(
        cand.description,
        ruleInputs,
        categories ?? [],
      );
      categoryIdByTempId[cand.tempId] = suggested?.categoryId ?? null;
    }

    return {
      ok: true,
      preview,
      categoryIdByTempId,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível ler o arquivo enviado.",
    };
  }
}

export async function commitImportBatchAction(
  payload: z.input<typeof commitImportSchema>,
): Promise<CommitImportActionResult> {
  const parsed = commitImportSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados da importação.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: plan } = await supabase
    .from("plans")
    .select("id")
    .eq("id", parsed.data.planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!plan) {
    return { ok: false, message: "Planejamento não encontrado." };
  }

  const { data: batch, error: batchError } = await supabase
    .from("import_batches")
    .insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      format: parsed.data.format,
      file_name: parsed.data.fileName,
      imported_count: parsed.data.items.length,
      skipped_count: parsed.data.skippedCount,
      duplicate_count: parsed.data.duplicateCount,
      status: "completed",
      mapping: (parsed.data.mapping ?? {}) as Json,
    })
    .select("id")
    .single();

  if (batchError || !batch) {
    return {
      ok: false,
      message: "Não foi possível registrar o lote de importação.",
    };
  }

  const { data: planCategories } = await supabase
    .from("categories")
    .select("id")
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id);

  const validCategoryIds = new Set((planCategories ?? []).map((c) => c.id));

  const rowsToInsert = parsed.data.items.map((item) => ({
    user_id: user.id,
    plan_id: parsed.data.planId,
    import_batch_id: batch.id,
    dedup_hash: computeDedupHash({
      date: item.date,
      type: item.type,
      amountCents: item.amountCents,
      description: item.description,
    }),
    type: item.type,
    description: item.description,
    amount_cents: item.amountCents,
    date: item.date,
    status: item.status,
    category_id:
      item.categoryId && validCategoryIds.has(item.categoryId)
        ? item.categoryId
        : null,
    is_mandatory: false,
    notes: item.notes ?? "",
  }));

  // Inserção em lotes de 200 linhas para estabilidade
  for (let i = 0; i < rowsToInsert.length; i += 200) {
    const chunk = rowsToInsert.slice(i, i + 200);
    const { error: insertError } = await supabase
      .from("transactions")
      .insert(chunk);

    if (insertError) {
      // Limpa o que foi inserido parcialmente neste lote
      await supabase
        .from("transactions")
        .update({ deleted_at: new Date().toISOString() })
        .eq("import_batch_id", batch.id)
        .eq("user_id", user.id);
      await supabase
        .from("import_batches")
        .update({ status: "undone", undone_at: new Date().toISOString() })
        .eq("id", batch.id)
        .eq("user_id", user.id);

      return {
        ok: false,
        message: "Erro ao gravar os lançamentos importados no banco.",
      };
    }
  }

  revalidateImportRoutes();
  return {
    ok: true,
    batchId: batch.id,
    importedCount: parsed.data.items.length,
    message: `${parsed.data.items.length} lançamento${parsed.data.items.length === 1 ? "" : "s"} importado${parsed.data.items.length === 1 ? "" : "s"} com sucesso.`,
  };
}

export async function undoImportBatchAction(
  planId: string,
  batchId: string,
): Promise<{ ok: boolean; message: string }> {
  if (
    !z.string().uuid().safeParse(planId).success ||
    !z.string().uuid().safeParse(batchId).success
  ) {
    return { ok: false, message: "Lote de importação inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: batch } = await supabase
    .from("import_batches")
    .select("*")
    .eq("id", batchId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!batch) {
    return { ok: false, message: "Lote de importação não encontrado." };
  }

  if (batch.status === "undone") {
    return { ok: false, message: "Esta importação já foi desfeita." };
  }

  const nowIso = new Date().toISOString();

  const { error: txErr } = await supabase
    .from("transactions")
    .update({ deleted_at: nowIso })
    .eq("import_batch_id", batchId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .is("deleted_at", null);

  if (txErr) {
    return {
      ok: false,
      message: "Não foi possível remover os lançamentos desta importação.",
    };
  }

  const { error: batchErr } = await supabase
    .from("import_batches")
    .update({ status: "undone", undone_at: nowIso })
    .eq("id", batchId)
    .eq("user_id", user.id);

  if (batchErr) {
    return { ok: false, message: "Erro ao atualizar status da importação." };
  }

  revalidateImportRoutes();
  return {
    ok: true,
    message: `Importação "${batch.file_name}" desfeita (${batch.imported_count} lançamentos removidos).`,
  };
}
