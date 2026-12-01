import { z } from "zod";
import { parseBrlToCents } from "@/lib/finance/money";

const signedBrlCents = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    if (!raw) return 0;
    try {
      return parseBrlToCents(raw);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Valor inválido. Exemplo: 1.250,00 ou -200,00.",
      });
      return z.NEVER;
    }
  });

const nonNegativeBrlCents = z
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
        message: "Valor inválido. Exemplo: 1.250,00.",
      });
      return z.NEVER;
    }
  });

const optionalNonNegativeBrlCents = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    if (!raw) return null;
    try {
      const cents = parseBrlToCents(raw);
      if (cents < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O limite deve ser maior ou igual a zero.",
        });
        return z.NEVER;
      }
      return cents;
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Limite inválido. Exemplo: 800,00.",
      });
      return z.NEVER;
    }
  });

const optionalNonNegativeAmountCents = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    if (!raw) return null;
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
        message: "Valor inválido. Exemplo: 750,00.",
      });
      return z.NEVER;
    }
  });

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).");

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Cor hexadecimal inválida.");

export const holidaySchema = z.object({
  planId: z.string().uuid().optional().nullable(),
  date: isoDate,
  name: z.string().trim().min(2, "Informe o nome do feriado.").max(100),
  scope: z.enum(["state", "municipal", "custom"]).default("municipal"),
  isRecurringAnnual: z.boolean().default(true),
});

export const payScheduleSchema = z.object({
  planId: z.string().uuid(),
  scheduleId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .pipe(z.string().uuid().optional()),
  name: z.string().trim().min(1, "Informe o nome do pagamento.").max(80),
  frequency: z.enum(["monthly", "biweekly", "weekly", "custom"]),
  ruleType: z.enum(["fixed_day", "nth_business_day", "custom_dates"]),
  dayValue: z.coerce.number().int().min(1).max(31),
  secondDayValue: z
    .union([z.coerce.number().int().min(1).max(31), z.literal(""), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" ? v : null)),
  customDaysRaw: z.string().optional().default(""),
  countSaturday: z.boolean().default(false),
  anticipateNonBusinessDay: z.boolean().default(true),
  postponeIfSaturday: z.boolean().default(false),
  defaultAmountCents: nonNegativeBrlCents,
  grossAmountCents: optionalNonNegativeBrlCents.optional().default(null),
  isClt: z.boolean().optional().default(false),
  dependentsCount: z.coerce.number().int().min(0).max(20).optional().default(0),
  companyDiscountsRaw: z.string().optional().default("[]"),
  hasCltLoan: z.boolean().optional().default(false),
  cltLoansRaw: z.string().optional().default("[]"),
  salaryAdjustmentsRaw: z.string().optional().default("[]"),
  cltLoanTotalCents: nonNegativeBrlCents.optional().default(0),
  cltLoanQ1Cents: nonNegativeBrlCents.optional().default(0),
  cltLoanQ2Cents: nonNegativeBrlCents.optional().default(0),
  cltLoanEndMonth: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && /^\d{4}-\d{2}$/.test(v) ? v : null)),
  referenceMonth: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && /^\d{4}-\d{2}$/.test(v) ? v : null)),
  q1AdvanceMode: z.enum(["percent", "fixed"]).optional().default("percent"),
  q1AdvancePct: z.coerce.number().int().min(10).max(90).optional().default(40),
  q1AdvanceFixedCents: optionalNonNegativeAmountCents.optional().default(null),
  effectiveFrom: isoDate,
});

export const payEventSchema = z.object({
  planId: z.string().uuid(),
  payScheduleId: z.string().uuid().optional().nullable(),
  referenceMonth: z.string().regex(/^\d{4}-\d{2}$/, "Mês inválido (AAAA-MM)."),
  eventType: z.enum([
    "salary",
    "thirteenth",
    "vacation",
    "fgts_birthday",
    "extra",
    "no_salary",
  ]),
  label: z.string().trim().min(1, "Informe uma descrição.").max(100),
  adjustedDate: isoDate,
  amountCents: nonNegativeBrlCents,
  status: z.enum(["expected", "received"]).default("expected"),
  notes: z.string().trim().max(300).optional().default(""),
  skipNextMonthSalary: z.boolean().optional().default(false),
});

export const categorySchema = z.object({
  planId: z.string().uuid(),
  categoryId: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome da categoria.").max(60),
  kind: z.enum(["expense", "income", "savings"]).default("expense"),
  color: hexColor,
  icon: z.string().trim().min(1).max(40).default("tag"),
  monthlyLimitCents: optionalNonNegativeBrlCents,
  alertThresholdPct: z.coerce.number().int().min(1).max(100).default(80),
});

export const mergeCategoriesSchema = z
  .object({
    planId: z.string().uuid(),
    sourceCategoryId: z.string().uuid(),
    targetCategoryId: z.string().uuid(),
  })
  .refine((d) => d.sourceCategoryId !== d.targetCategoryId, {
    message: "Escolha duas categorias diferentes para mesclar.",
  });

export const creditCardSchema = z.object({
  planId: z.string().uuid(),
  cardId: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome do cartão.").max(60),
  color: hexColor,
  limitCents: nonNegativeBrlCents,
  personalLimitCents: optionalNonNegativeBrlCents.optional().default(null),
  closingDay: z.coerce.number().int().min(1).max(31),
  dueDay: z.coerce.number().int().min(1).max(31),
  last4: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || /^[0-9]{4}$/.test(v), {
      message: "Informe apenas os 4 últimos dígitos (ou deixe em branco).",
    }),
});

export const accountSchema = z.object({
  planId: z.string().uuid(),
  accountId: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome da conta.").max(60),
  color: hexColor,
  initialBalanceCents: signedBrlCents,
  balanceDate: isoDate,
});

export const adjustAccountBalanceSchema = z.object({
  planId: z.string().uuid(),
  accountId: z.string().uuid(),
  desiredBalanceCents: signedBrlCents,
  date: isoDate,
  notes: z.string().trim().max(300).optional().default(""),
});

export const transferBetweenAccountsSchema = z
  .object({
    planId: z.string().uuid(),
    fromAccountId: z.string().uuid(),
    toAccountId: z.string().uuid(),
    amountCents: nonNegativeBrlCents.refine((v) => v > 0, {
      message: "Informe um valor maior que zero para transferir.",
    }),
    date: isoDate,
    notes: z.string().trim().max(300).optional().default(""),
  })
  .refine((d) => d.fromAccountId !== d.toAccountId, {
    message: "Escolha duas contas diferentes para transferir.",
    path: ["toAccountId"],
  });

export const payCardStatementSchema = z.object({
  planId: z.string().uuid(),
  cardId: z.string().uuid(),
  statementMonth: z.string().regex(/^\d{4}-\d{2}$/, "Competência inválida (AAAA-MM)."),
  paidAmountCents: nonNegativeBrlCents.refine((v) => v > 0, {
    message: "Informe um valor pago maior que zero.",
  }),
  accountId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  paidAt: isoDate,
  isFullPayment: z.boolean().default(true),
  notes: z.string().trim().max(300).optional().default(""),
});

export const manualCardStatementSchema = z.object({
  planId: z.string().uuid(),
  cardId: z.string().uuid(),
  statementMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Informe o mês de vencimento (AAAA-MM)."),
  amountCents: nonNegativeBrlCents.refine((v) => v > 0, {
    message: "Informe o valor da fatura maior que zero.",
  }),
  notes: z.string().trim().max(300).optional().default(""),
});

export const transactionSchema = z.object({
  planId: z.string().uuid(),
  transactionId: z.string().uuid().optional(),
  type: z.enum(["income", "expense", "savings"]),
  description: z.string().trim().min(1, "Informe a descrição.").max(160),
  amountCents: nonNegativeBrlCents.refine((v) => v > 0, {
    message: "O valor deve ser maior que zero.",
  }),
  date: isoDate,
  status: z.enum(["paid", "pending"]).default("pending"),
  isMandatory: z.boolean().default(false),
  isCltPayrollLoan: z.boolean().optional().default(false),
  payrollLoanQ1Cents: nonNegativeBrlCents.optional().default(0),
  payrollLoanQ2Cents: nonNegativeBrlCents.optional().default(0),
  categoryId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  accountId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  creditCardId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  paymentMethod: z
    .enum([
      "pix",
      "debit",
      "credit",
      "pix_credit",
      "cash",
      "transfer",
      "boleto",
      "other",
    ])
    .optional()
    .default("pix"),
  isCardSubscription: z.boolean().optional().default(false),
  subscriptionBillingDay: z.coerce
    .number()
    .int()
    .min(1)
    .max(31)
    .optional()
    .nullable(),
  includedInManualStatement: z.boolean().optional().default(false),
  notes: z.string().trim().max(500).optional().default(""),
  isRecurring: z.boolean().optional().default(false),
  recurrenceFrequency: z
    .enum(["monthly", "biweekly", "weekly", "yearly"])
    .optional()
    .default("monthly"),
  recurrenceOccurrences: z.coerce.number().int().min(1).max(120).optional().default(12),
});

export const bulkTransactionUpdateSchema = z.object({
  planId: z.string().uuid(),
  ids: z.array(z.string().uuid()).min(1, "Selecione ao menos um lançamento."),
  operation: z.enum([
    "mark_paid",
    "mark_pending",
    "mark_mandatory",
    "unmark_mandatory",
    "set_category",
    "soft_delete",
  ]),
  categoryId: z.string().uuid().optional().nullable(),
});
