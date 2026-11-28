import { describe, expect, it } from "vitest";
import {
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  profileUpdateSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validators/auth";

describe("validators/auth.ts", () => {
  it("valida login com e-mail e senha", () => {
    expect(
      loginSchema.safeParse({ email: "teste@meubolso.com.br", password: "123" })
        .success,
    ).toBe(true);
    expect(
      loginSchema.safeParse({ email: "invalido", password: "" }).success,
    ).toBe(false);
  });

  it("exige confirmação de senha igual no cadastro", () => {
    expect(
      registerSchema.safeParse({
        fullName: "Maria Silva",
        email: "maria@exemplo.com.br",
        password: "SenhaForte123",
        confirmPassword: "SenhaForte123",
      }).success,
    ).toBe(true);

    const mismatch = registerSchema.safeParse({
      fullName: "Maria Silva",
      email: "maria@exemplo.com.br",
      password: "SenhaForte123",
      confirmPassword: "OutraSenha123",
    });
    expect(mismatch.success).toBe(false);
  });

  it("valida recuperação e redefinição de senha", () => {
    expect(
      forgotPasswordSchema.safeParse({ email: "maria@exemplo.com.br" }).success,
    ).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        password: "NovaSenha123",
        confirmPassword: "NovaSenha123",
      }).success,
    ).toBe(true);
  });

  it("valida atualização de perfil e cor hexadecimal", () => {
    expect(
      profileUpdateSchema.safeParse({
        fullName: "João Souza",
        theme: "dark",
        accentColor: "#0F766E",
        reducedMotion: true,
        keyboardShortcutsEnabled: true,
      }).success,
    ).toBe(true);

    expect(
      profileUpdateSchema.safeParse({
        fullName: "João Souza",
        theme: "dark",
        accentColor: "azul",
      }).success,
    ).toBe(false);
  });

  it("exige frase exata para exclusão de conta", () => {
    expect(
      deleteAccountSchema.safeParse({
        confirmationText: "EXCLUIR MINHA CONTA",
      }).success,
    ).toBe(true);

    expect(
      deleteAccountSchema.safeParse({
        confirmationText: "excluir minha conta",
      }).success,
    ).toBe(false);
  });
});
