import { z } from "zod";
import { parseBrlToCents } from "@/lib/finance/money";

const nonNegativeCents = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    if (!raw) return 0;
    try {
      const cents = parseBrlToCents(raw);
      if (cents < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Informe um valor maior ou igual a zero.",
        });
        return z.NEVER;
      }
      return cents;
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Valor monetário inválido.",
      });
      return z.NEVER;
    }
  });

export const seriesScopeSchema = z.enum([
  "single",
  "this_and_following",
  "all",
]);

export const installmentTransactionSchema = z.object({
  planId: z.string().uuid(),
  type: z.enum(["income", "expense", "savings"]).default("expense"),
  description: z.string().trim().min(1, "Informe a descrição.").max(160),
  amountCents: nonNegativeCents.refine((v) => v > 0, {
    message: "Informe um valor maior que zero.",
  }),
  amountMode: z.enum(["total", "per_installment"]).default("total"),
  installmentsCount: z.coerce
    .number()
    .int()
    .min(2, "Mínimo de 2 parcelas.")
    .max(420, "Máximo de 420 parcelas."),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  firstInstallmentPaid: z.boolean().default(false),
  isMandatory: z.boolean().default(false),
  categoryId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  creditCardId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  notes: z.string().trim().max(500).optional().default(""),
});

export const seriesUpdateSchema = z.object({
  planId: z.string().uuid(),
  transactionId: z.string().uuid(),
  scope: seriesScopeSchema,
  description: z.string().trim().min(1).max(160),
  amountCents: nonNegativeCents.refine((v) => v > 0),
  status: z.enum(["paid", "pending"]),
  isMandatory: z.boolean().default(false),
  categoryId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  notes: z.string().trim().max(500).optional().default(""),
  billingDay: z.number().int().min(1).max(31).nullable().optional(),
  isSubscription: z.boolean().optional(),
});

export const goalSchema = z.object({
  planId: z.string().uuid(),
  goalId: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome da meta.").max(80),
  targetCents: nonNegativeCents.refine((v) => v > 0, {
    message: "O valor alvo deve ser maior que zero.",
  }),
  currentCents: nonNegativeCents,
  monthlyContributionCents: nonNegativeCents,
  targetDate: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default("#0F766E"),
  notes: z.string().trim().max(300).optional().default(""),
});
