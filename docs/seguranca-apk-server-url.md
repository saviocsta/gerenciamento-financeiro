# Avaliação de Segurança — `server.url` no APK Android em Produção

## 1. Cenário Atual

O APK Android do **Meu Bolso** utiliza Capacitor com:

- `server.url: "https://meu-bolso-sigma-five.vercel.app/inicio"`
- `cleartext: false` e `allowMixedContent: false`
- `webContentsDebuggingEnabled: false`
- `allowNavigation` restrito a `meu-bolso-sigma-five.vercel.app` e `*.supabase.co`

## 2. Análise de Riscos em Produção

| Risco | Gravidade | Impacto |
|---|---|---|
| **Dependência de rede no boot** | Média | Sem internet, a WebView não baixa o HTML remoto e cai em `offline.html` (cookies de sessão continuam salvos, mas não há uso offline completo). |
| **Execução de JS remoto com acesso à bridge nativa** | Média-Alta | Se o domínio remoto fosse comprometido ou interceptado via CA instalada no aparelho, scripts maliciosos teriam acesso aos plugins nativos (widget, lembretes, futuro leitor de notificações). |
| **Backup em nuvem do Android (`allowBackup="true"`)** | Média | Poderia incluir cookies da WebView e `SharedPreferences` no backup automático do Android. |
| **Publicação futura na Google Play Store** | Baixa (atual) / Alta (Play Store) | Apps 100% WebView remota podem ser recusados na revisão da Play Store. |

## 3. Mitigações Aplicadas na Fase 3 (Hardening Imediato)

Mantendo o benefício de atualização imediata via Vercel enquanto o APK é distribuído por GitHub Releases:

1. **`android:allowBackup="false"`** no `AndroidManifest.xml` para evitar vazamento de cookies e preferências financeiras em backups do sistema.
2. **`network_security_config.xml`** exigindo HTTPS exclusivo (`cleartextTrafficPermitted="false"`) e confiando **somente em CAs de sistema** (bloqueando proxies MITM baseados em CAs de usuário).
3. **Abertura direta em `/inicio`** no `capacitor.config.ts` (pulando a página de apresentação no APK) + preservação de sessão offline no `session.ts` e `offline.html`.
4. **Limpeza completa do estado nativo ao sair da conta:** `clearAllClientCache()` limpa o widget da tela inicial e cancela lembretes agendados.

## 4. Proposta de Alternativa Arquitetural (Para Play Store / Offline-First)

Para eliminar totalmente a dependência de `server.url` em produção (especialmente antes da Play Store ou para uso 100% offline na Fase 4):

1. **Empacotar o frontend estático dentro do APK** (shell React/Next embarcado em `mobile-shell/` sem `server.url`), comunicando-se exclusivamente via HTTPS com as APIs do Supabase/Vercel.
2. **Cache local criptografado (SQLite/IndexedDB)** com fila de sincronização offline (essencial também para o leitor de Pix da Fase 4 funcionar com o app fechado/sem rede).
3. **Atualizações controladas** via Google Play Store ou pacote OTA assinado criptograficamente.
