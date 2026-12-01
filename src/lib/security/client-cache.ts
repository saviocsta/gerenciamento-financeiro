/**
 * Limpeza defensiva de cache do lado do cliente ao sair da conta ou excluir conta.
 * Garante que preferências sensíveis, resumos em cache ou dados de sessão anterior
 * nunca vazem para outro usuário no mesmo navegador/aparelho.
 */

const PRESERVED_NON_SENSITIVE_KEYS = new Set<string>([
  "meu-bolso:theme",
]);

export function clearAllClientCache(): void {
  if (typeof window === "undefined") return;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && !PRESERVED_NON_SENSITIVE_KEYS.has(key)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignora restrições de storage (ex.: aba privada)
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // ignora
  }

  try {
    document.documentElement.removeAttribute("data-hide-values");
  } catch {
    // ignora
  }

  // Limpa caches do Service Worker / Cache API em segundo plano, se disponíveis
  try {
    if ("caches" in window && typeof window.caches?.keys === "function") {
      void window.caches
        .keys()
        .then((names) =>
          Promise.all(names.map((name) => window.caches.delete(name))),
        )
        .catch(() => undefined);
    }
  } catch {
    // ignora
  }
}
