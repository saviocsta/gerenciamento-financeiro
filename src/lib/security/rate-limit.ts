/**
 * Utilitários de endurecimento de segurança para rotas de API:
 * - Rate limiting por janela deslizante (memória por instância)
 * - Verificação de origem (proteção CSRF para mutações)
 */

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): RateLimitResult {
  const now = params.nowMs ?? Date.now();
  const cutoff = now - params.windowMs;

  const existing = buckets.get(params.key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => ts > cutoff);

  if (recent.length >= params.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + params.windowMs - now) / 1000),
    );
    buckets.set(params.key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.set(params.key, { timestamps: recent });

  // Limpeza periódica para evitar crescimento ilimitado em memória
  if (buckets.size > 2000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((ts) => ts <= cutoff)) {
        buckets.delete(k);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, params.limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStoreForTests(): void {
  buckets.clear();
}

/**
 * Valida se o cabeçalho Origin (quando presente em requisições de navegador)
 * corresponde ao host da aplicação para mitigar ataques CSRF.
 */
export function isTrustedSameOrigin(params: {
  originHeader: string | null;
  hostHeader: string | null;
}): boolean {
  if (!params.originHeader) {
    // Requisições não-browser ou same-origin sem Origin explícito continuam
    // protegidas por cookies SameSite=Lax e verificação de sessão no Supabase.
    return true;
  }
  if (!params.hostHeader) return false;

  try {
    const parsedOrigin = new URL(params.originHeader);
    return parsedOrigin.host.toLowerCase() === params.hostHeader.toLowerCase();
  } catch {
    return false;
  }
}
