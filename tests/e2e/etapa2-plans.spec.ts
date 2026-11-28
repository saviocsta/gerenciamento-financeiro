import { expect, test } from "@playwright/test";

test.describe("Etapa 2 — Proteção das rotas de planejamentos", () => {
  test("redireciona /planejamentos e /planejamentos/comparar para /entrar quando deslogado", async ({
    page,
  }) => {
    await page.goto("/planejamentos");
    await expect(page).toHaveURL(/\/entrar/);

    await page.goto("/planejamentos/comparar");
    await expect(page).toHaveURL(/\/entrar/);
  });
});
