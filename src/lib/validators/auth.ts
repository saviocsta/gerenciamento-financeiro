import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
});

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Informe seu nome com pelo menos 2 caracteres.")
      .max(100, "Nome muito longo."),
    email: z.string().trim().email("Informe um e-mail válido."),
    password: z
      .string()
      .min(8, "A senha deve ter no mínimo 8 caracteres.")
      .max(72, "A senha deve ter no máximo 72 caracteres."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "A nova senha deve ter no mínimo 8 caracteres.")
      .max(72, "A nova senha deve ter no máximo 72 caracteres."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  });

export const profileUpdateSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Informe seu nome com pelo menos 2 caracteres.")
    .max(100, "Nome muito longo."),
  theme: z.enum(["light", "dark", "system"]),
  accentColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Cor inválida. Use formato hexadecimal (#0F766E)."),
  reducedMotion: z.boolean().optional(),
  keyboardShortcutsEnabled: z.boolean().optional(),
});

export const deleteAccountSchema = z.object({
  confirmationText: z
    .string()
    .trim()
    .refine((value) => value === "EXCLUIR MINHA CONTA", {
      message: 'Digite exatamente "EXCLUIR MINHA CONTA" para confirmar.',
    }),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
