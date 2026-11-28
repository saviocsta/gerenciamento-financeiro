import { expect, test } from "@playwright/test";

test.describe("Etapa 3 — Proteção das rotas financeiras", () => {
  test("redireciona /lancamentos, /pagamentos e /categorias para /entrar quando deslogado", async ({
    page,
  }) => {
    for (const route of ["/lancamentos", "/pagamentos", "/categorias"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/entrar/);
    }
  });
});
