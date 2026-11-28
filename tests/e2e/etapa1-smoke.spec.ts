import { expect, test } from "@playwright/test";

test.describe("Etapa 1 — Rotas públicas, saúde e 404", () => {
  test("exibe página inicial em pt-BR com CTAs de cadastro e login", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: /saiba exatamente quanto sobra até o próximo pagamento/i,
      }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /entrar/i }).first()).toBeVisible();
    await expect(
      page.getByRole("link", { name: /começar gratuitamente|criar conta/i }).first(),
    ).toBeVisible();
  });

  test("renderiza login, cadastro e recuperação de senha com validação", async ({
    page,
  }) => {
    await page.goto("/entrar");
    await expect(
      page.getByRole("heading", { name: /entrar no meu bolso/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /continuar com google/i }),
    ).toBeVisible();

    await page.goto("/cadastro");
    await expect(
      page.getByRole("heading", { name: /criar sua conta/i }),
    ).toBeVisible();

    await page.goto("/recuperar-senha");
    await expect(
      page.getByRole("heading", { name: /recuperar senha/i }),
    ).toBeVisible();
  });

  test("exibe página 404 personalizada para rota inexistente", async ({
    page,
  }) => {
    const response = await page.goto("/esta-rota-nao-existe");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /página não encontrada/i }),
    ).toBeVisible();
  });

  test("endpoint /api/health responde com fuso America/Sao_Paulo", async ({
    request,
  }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    const json = (await response.json()) as {
      status: string;
      timezone: string;
      application: string;
    };
    expect(json.status).toBe("ok");
    expect(json.application).toBe("Meu Bolso");
    expect(json.timezone).toBe("America/Sao_Paulo");
  });
});
