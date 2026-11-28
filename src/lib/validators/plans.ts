import { z } from "zod";
import { parseBrlToCents } from "@/lib/finance/money";

export const PLAN_ICON_VALUES = [
  "wallet",
  "home",
  "briefcase",
  "plane",
  "heart",
  "car",
  "graduation-cap",
  "piggy-bank",
  "sparkles",
  "shopping-bag",
  "building",
  "target",
] as const;

const brlAmountToCentsSchema = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    if (!raw) {
      return 0;
    }
    try {
      return parseBrlToCents(raw);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe um saldo inicial válido (ex.: 1.500,00 ou -200,50).",
      });
      return z.NEVER;
    }
  });

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida no formato AAAA-MM-DD.");

const basePlanFields = {
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome do planejamento.")
    .max(80, "O nome deve ter no máximo 80 caracteres."),
  description: z
    .string()
    .trim()
    .max(300, "A descrição deve ter no máximo 300 caracteres.")
    .optional()
    .default(""),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Selecione uma cor hexadecimal válida."),
  icon: z.enum(PLAN_ICON_VALUES, {
    message: "Selecione um ícone válido.",
  }),
  initialBalanceCents: brlAmountToCentsSchema,
  initialBalanceDate: isoDateSchema,
};

export const createPlanSchema = z.object({
  ...basePlanFields,
  activateImmediately: z.boolean().optional().default(true),
});

export const updatePlanSchema = z.object({
  planId: z.string().uuid("Identificador do planejamento inválido."),
  ...basePlanFields,
});

export const planIdSchema = z.object({
  planId: z.string().uuid("Identificador do planejamento inválido."),
});

export const deletePlanSchema = z.object({
  planId: z.string().uuid("Identificador do planejamento inválido."),
  confirmationName: z.string().trim().min(1, "Digite o nome do planejamento para confirmar."),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
