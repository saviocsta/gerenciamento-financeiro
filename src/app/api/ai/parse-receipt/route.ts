import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getConfiguredAiMode } from "@/lib/ai/provider";
import { isCreditCardPaymentMethod, type FormPaymentMethod } from "@/lib/finance/accounts";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { parseBrlToCents } from "@/lib/finance/money";
import {
  parseQuickEntryText,
  type ParsedQuickEntry,
} from "@/lib/finance/quick-entry-parser";
import { checkRateLimit, isTrustedSameOrigin } from "@/lib/security/rate-limit";
import { createSupabaseClientFromRequest } from "@/lib/supabase/server";

const parseReceiptBodySchema = z.object({
  planId: z.string().uuid("Planejamento inválido."),
  text: z.string().trim().max(1500).optional(),
  imageDataUrl: z
    .string()
    .regex(
      /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/,
      "Envie uma imagem JPEG, PNG ou WEBP válida.",
    )
    .max(5_800_000, "Imagem muito grande. Use um print ou foto menor que 4 MB.")
    .optional(),
});

interface VisionExtractedJson {
  description?: string;
  amountBrl?: string | number;
  dateIso?: string;
  type?: "expense" | "income" | "savings";
  paymentMethod?: string;
  cardOrBankHint?: string;
  isSubscription?: boolean;
  billingDay?: number | null;
  notes?: string;
}

const VISION_PROMPT = `Você é um extrator de comprovantes financeiros brasileiros (comprovante Pix, nota fiscal, cupom, print de compra no cartão ou notificação bancária).
Analise a imagem e retorne APENAS um JSON válido (sem markdown, sem comentários) com este formato exato:
{
  "description": "nome curto do estabelecimento, pessoa ou serviço (ex.: Supermercado Extra, Farmácia Drogasil, Uber, Pix para João)",
  "amountBrl": "valor em reais com vírgula, ex.: 87,50",
  "dateIso": "YYYY-MM-DD se visível na imagem, ou vazio",
  "type": "expense" | "income" | "savings",
  "paymentMethod": "pix" | "credit" | "pix_credit" | "debit" | "boleto" | "cash" | "other",
  "cardOrBankHint": "nome do banco/cartão visível (ex.: Nubank, PicPay, Inter, Itaú) ou vazio",
  "isSubscription": false,
  "billingDay": null,
  "notes": "detalhe curto opcional (ex.: parcelas se houver)"
}
Regras:
- Se for "Pix enviado", "Pagamento", "Compra aprovada" ou cupom fiscal -> type = "expense".
- Se for "Pix recebido", "Transferência recebida" ou depósito -> type = "income".
- Se for comprovante de compra no crédito -> paymentMethod = "credit".
- Seja objetivo e nunca invente valores que não estejam na imagem.`;

function extractJsonObject(raw: string): VisionExtractedJson | null {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as VisionExtractedJson;
  } catch {
    return null;
  }
}

async function extractFromImageWithProvider(params: {
  imageDataUrl: string;
  oidcToken?: string | null;
}): Promise<{ data: VisionExtractedJson | null; mode: string }> {
  const mode = getConfiguredAiMode(params.oidcToken);
  if (mode === "local_deterministic") {
    return { data: null, mode };
  }

  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/.exec(
    params.imageDataUrl,
  );
  if (!match) return { data: null, mode };
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1]!;
  const base64Data = match[2]!;

  try {
    if (mode === "gemini") {
      const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: VISION_PROMPT },
                  {
                    inlineData: {
                      mimeType,
                      data: base64Data,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 450,
            },
          }),
          signal: AbortSignal.timeout(22000),
        },
      );

      if (response.ok) {
        const json = (await response.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        return { data: extractJsonObject(text), mode };
      }
    } else if (mode === "openai" || mode === "ai_gateway") {
      const isGateway = mode === "ai_gateway";
      const token = isGateway
        ? process.env.AI_GATEWAY_API_KEY?.trim() ||
          params.oidcToken?.trim() ||
          process.env.VERCEL_OIDC_TOKEN?.trim() ||
          ""
        : process.env.OPENAI_API_KEY?.trim() ?? "";
      const endpoint = isGateway
        ? "https://ai-gateway.vercel.sh/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
      const model = isGateway
        ? process.env.AI_GATEWAY_MODEL?.trim() || "google/gemini-2.5-flash"
        : "gpt-4o-mini";

      if (token) {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            max_tokens: 450,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: VISION_PROMPT },
                  {
                    type: "image_url",
                    image_url: { url: params.imageDataUrl },
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(22000),
        });

        if (response.ok) {
          const json = (await response.json()) as {
            choices?: { message?: { content?: string } }[];
          };
          const text = json.choices?.[0]?.message?.content ?? "";
          return { data: extractJsonObject(text), mode };
        }
      }
    }
  } catch {
    // fallback tratado abaixo
  }

  return { data: null, mode };
}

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

    const raw = await request.json().catch(() => null);
    const parsed = parseReceiptBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 },
      );
    }

    if (!parsed.data.text && !parsed.data.imageDataUrl) {
      return NextResponse.json(
        { error: "Digite uma frase ou envie um print/foto do comprovante." },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseClientFromRequest(request);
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

    const limit = checkRateLimit({
      key: `quick-parse:${user.id}`,
      limit: 25,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Muitas solicitações seguidas. Aguarde alguns segundos." },
        { status: 429 },
      );
    }

    const [categoriesRes, cardsRes, accountsRes, recentTxRes] =
      await Promise.all([
        supabase
          .from("categories")
          .select("id, name, kind")
          .eq("plan_id", parsed.data.planId)
          .eq("user_id", user.id),
        supabase
          .from("credit_cards")
          .select("id, name")
          .eq("plan_id", parsed.data.planId)
          .eq("user_id", user.id)
          .eq("is_active", true),
        supabase
          .from("accounts")
          .select("id, name")
          .eq("plan_id", parsed.data.planId)
          .eq("user_id", user.id)
          .eq("is_active", true),
        supabase
          .from("transactions")
          .select("description, category_id, type")
          .eq("plan_id", parsed.data.planId)
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .order("date", { ascending: false })
          .limit(120),
      ]);

    const todayIso = todayIsoInSaoPaulo();
    const ctx = {
      todayIso,
      categories: categoriesRes.data ?? [],
      creditCards: cardsRes.data ?? [],
      accounts: accountsRes.data ?? [],
      history: (recentTxRes.data ?? []).map((t) => ({
        description: t.description,
        categoryId: t.category_id,
        type: t.type,
      })),
    };

    if (parsed.data.imageDataUrl) {
      const oidcToken = request.headers.get("x-vercel-oidc-token");
      const vision = await extractFromImageWithProvider({
        imageDataUrl: parsed.data.imageDataUrl,
        oidcToken,
      });

      if (!vision.data) {
        return NextResponse.json(
          {
            error:
              vision.mode === "local_deterministic"
                ? "A leitura automática de imagem precisa de um provedor de IA ativo no servidor. Você ainda pode digitar uma frase curta ou colar o texto do comprovante!"
                : "Não consegui ler os dados deste comprovante com clareza. Tente um print mais nítido ou digite a frase curta.",
          },
          { status: 422 },
        );
      }

      const v = vision.data;
      const syntheticPhrase = [
        v.type === "income" ? "recebi" : v.type === "savings" ? "guardei" : "paguei",
        v.description ?? "",
        v.amountBrl ? `R$ ${String(v.amountBrl)}` : "",
        v.paymentMethod === "pix_credit"
          ? "pix no crédito"
          : v.paymentMethod === "credit"
            ? "crédito"
            : v.paymentMethod === "debit"
              ? "débito"
              : v.paymentMethod === "boleto"
                ? "boleto"
                : v.paymentMethod === "cash"
                  ? "dinheiro"
                  : "pix",
        v.cardOrBankHint ?? "",
        v.isSubscription ? "assinatura" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const base = parseQuickEntryText(syntheticPhrase, ctx);

      let amountCents = base.amountCents;
      if (v.amountBrl != null && String(v.amountBrl).trim()) {
        try {
          const parsedAmt = parseBrlToCents(String(v.amountBrl).replace(".", ","));
          if (parsedAmt > 0) amountCents = parsedAmt;
        } catch {
          // mantém base
        }
      }

      const validDate =
        v.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(v.dateIso)
          ? v.dateIso
          : base.date;

      const allowedPaymentMethods: readonly FormPaymentMethod[] = [
        "pix",
        "debit",
        "credit",
        "pix_credit",
        "cash",
        "boleto",
        "other",
      ];
      const validPm = allowedPaymentMethods.includes(
        v.paymentMethod as FormPaymentMethod,
      )
        ? (v.paymentMethod as FormPaymentMethod)
        : base.paymentMethod;

      const entry: ParsedQuickEntry = {
        ...base,
        type:
          v.type === "income" || v.type === "savings" || v.type === "expense"
            ? v.type
            : base.type,
        description: v.description?.trim() || base.description,
        amountCents,
        date: validDate,
        paymentMethod: validPm,
        status: isCreditCardPaymentMethod(validPm)
          ? "pending"
          : validDate > todayIso
            ? "pending"
            : "paid",
        notes: v.notes?.trim() ?? "",
        confidence: amountCents ? "high" : "medium",
      };

      return NextResponse.json({ entry, source: "vision" });
    }

    const entry = parseQuickEntryText(parsed.data.text ?? "", ctx);
    return NextResponse.json({ entry, source: "local" });
  } catch {
    return NextResponse.json(
      { error: "Erro inesperado ao interpretar o lançamento." },
      { status: 500 },
    );
  }
}
