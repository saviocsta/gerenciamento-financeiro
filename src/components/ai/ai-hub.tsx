"use client";

import {
  AlertTriangle,
  Bot,
  Check,
  Lightbulb,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  clearAiConversationAction,
  confirmAiProposedAction,
  deleteCategorizationRuleAction,
  learnCategorizationRuleAction,
  rejectAiProposedAction,
} from "@/app/actions/ai";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import type { PlanFinancialDigest, ProposedAiAction } from "@/lib/ai/analyzer";
import { suggestCategoryForDescription } from "@/lib/ai/categorizer";
import type { AiExecutionMode } from "@/lib/ai/provider";
import { formatCentsToBrl } from "@/lib/finance/money";
import type {
  AiCategorizationRuleRow,
  AiMessageRow,
  CategoryRow,
  PlanRow,
} from "@/lib/supabase/types";

interface AiHubProps {
  plan: PlanRow;
  digest: PlanFinancialDigest;
  initialMessages: AiMessageRow[];
  categories: CategoryRow[];
  learnedRules: AiCategorizationRuleRow[];
  mode: AiExecutionMode;
  usage: { used: number; limit: number };
}

const QUICK_PROMPTS = [
  "Faça um resumo completo do meu ciclo atual",
  "Onde posso economizar nos próximos meses com valores reais?",
  "Como está minha previsão mês a mês nos próximos 6 meses?",
  "Quais gastos mais pesam no meu orçamento?",
];

function formatInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[var(--fg)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedChatContent({
  content,
  isUser,
}: {
  content: string;
  isUser: boolean;
}) {
  if (isUser) {
    return <p className="whitespace-pre-line">{content}</p>;
  }

  const blocks = content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2.5">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").map((l) => l.trimEnd());
        const firstLine = lines[0]?.trim() ?? "";

        if (firstLine.startsWith("### ")) {
          const rest = lines.slice(1).filter((l) => l.trim().length > 0);
          return (
            <div key={bIdx} className="space-y-1.5">
              <p className="text-sm font-bold text-[var(--fg)]">
                {formatInlineBold(firstLine.slice(4))}
              </p>
              {rest.map((line, lIdx) => (
                <p key={lIdx} className="text-xs leading-relaxed text-[var(--fg)]/90 sm:text-sm">
                  {formatInlineBold(line)}
                </p>
              ))}
            </div>
          );
        }

        const isList = lines.every(
          (l) =>
            l.trim().startsWith("•") ||
            l.trim().startsWith("- ") ||
            l.trim().startsWith("* "),
        );

        if (isList) {
          return (
            <ul key={bIdx} className="space-y-1.5">
              {lines.map((line, lIdx) => {
                const cleaned = line.trim().replace(/^[•\-*]\s*/, "");
                return (
                  <li
                    key={lIdx}
                    className="flex items-start gap-2 text-xs leading-relaxed sm:text-sm"
                  >
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 tabular-nums">
                      {formatInlineBold(cleaned)}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }

        return (
          <div key={bIdx} className="space-y-1">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (
                trimmed.startsWith("•") ||
                trimmed.startsWith("- ") ||
                trimmed.startsWith("* ")
              ) {
                const cleaned = trimmed.replace(/^[•\-*]\s*/, "");
                return (
                  <p
                    key={lIdx}
                    className="flex items-start gap-2 text-xs leading-relaxed sm:text-sm"
                  >
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 tabular-nums">
                      {formatInlineBold(cleaned)}
                    </span>
                  </p>
                );
              }
              return (
                <p
                  key={lIdx}
                  className="text-xs leading-relaxed tabular-nums sm:text-sm"
                >
                  {formatInlineBold(trimmed)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function getModeBadgeLabel(mode: AiExecutionMode): string {
  switch (mode) {
    case "ai_gateway":
      return "IA Conectada · AI Gateway";
    case "gemini":
      return "IA Conectada · Gemini";
    case "openai":
      return "IA Conectada · OpenAI";
    default:
      return "Analista Financeiro Local";
  }
}

export function AiHub({
  plan,
  digest,
  initialMessages,
  categories,
  learnedRules,
  mode,
  usage: initialUsage,
}: AiHubProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<AiMessageRow[]>(initialMessages);
  const [activeMode, setActiveMode] = useState<AiExecutionMode>(mode);
  const [usage, setUsage] = useState(initialUsage);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isSending]);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isActionPending, startActionTransition] = useTransition();

  // Painel de aprendizado de categorização
  const [sampleDesc, setSampleDesc] = useState("");
  const [selectedCatId, setSelectedCatId] = useState(categories[0]?.id ?? "");

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const liveSuggestion = useMemo(() => {
    if (!sampleDesc.trim()) return null;
    return suggestCategoryForDescription(
      sampleDesc,
      learnedRules.map((r) => ({
        pattern: r.pattern,
        categoryId: r.category_id,
        hits: r.hits,
      })),
      categories,
    );
  }, [sampleDesc, learnedRules, categories]);

  async function sendPrompt(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending) return;
    setFeedback(null);
    setIsSending(true);

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          message: trimmed,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        userMessage?: AiMessageRow;
        assistantMessage?: AiMessageRow;
        mode?: AiExecutionMode;
        usage?: { used: number; limit: number };
      };

      if (!response.ok || !payload.userMessage || !payload.assistantMessage) {
        setFeedback({
          type: "error",
          text:
            payload.error ?? "Não foi possível obter resposta do assistente.",
        });
        setIsSending(false);
        return;
      }

      setMessages((prev) => [
        ...prev,
        payload.userMessage as AiMessageRow,
        payload.assistantMessage as AiMessageRow,
      ]);
      if (payload.mode) setActiveMode(payload.mode);
      if (payload.usage) setUsage(payload.usage);
      setInput("");
    } catch {
      setFeedback({
        type: "error",
        text: "Falha de comunicação com o servidor.",
      });
    } finally {
      setIsSending(false);
    }
  }

  function handleConfirmAction(messageId: string) {
    setFeedback(null);
    startActionTransition(async () => {
      const res = await confirmAiProposedAction(plan.id, messageId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, action_status: "confirmed" } : m,
          ),
        );
        router.refresh();
      }
    });
  }

  function handleRejectAction(messageId: string) {
    setFeedback(null);
    startActionTransition(async () => {
      const res = await rejectAiProposedAction(plan.id, messageId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, action_status: "rejected" } : m,
          ),
        );
      }
    });
  }

  function handleLearnRule(event: React.FormEvent) {
    event.preventDefault();
    if (!sampleDesc.trim() || !selectedCatId) return;
    setFeedback(null);
    startActionTransition(async () => {
      const res = await learnCategorizationRuleAction(
        plan.id,
        sampleDesc,
        selectedCatId,
      );
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setSampleDesc("");
        router.refresh();
      }
    });
  }

  function handleDeleteRule(ruleId: string) {
    setFeedback(null);
    startActionTransition(async () => {
      const res = await deleteCategorizationRuleAction(plan.id, ruleId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  }

  function handleClearChat() {
    setFeedback(null);
    startActionTransition(async () => {
      const res = await clearAiConversationAction(plan.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) setMessages([]);
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Assistente Financeiro · Isolado em &ldquo;{plan.name}&rdquo;
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
            Inteligência Artificial do Planejamento
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            Todos os números vêm exclusivamente do motor financeiro determinístico
            em centavos. Nenhuma alteração é aplicada sem sua confirmação.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-semibold text-[var(--fg)]">
            <span
              className={`h-2 w-2 rounded-full ${
                activeMode === "local_deterministic"
                  ? "bg-amber-400"
                  : "bg-emerald-400"
              }`}
              aria-hidden="true"
            />
            {getModeBadgeLabel(activeMode)}
          </span>
          <span className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-semibold tabular-nums text-[var(--fg-muted)]">
            Uso mensal: {usage.used}/{usage.limit}
          </span>
        </div>
      </div>

      <Alert variant="info" title="Transparência e segurança">
        <span className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Este assistente analisa apenas o planejamento{" "}
            <strong>{plan.name}</strong>, não faz recomendações de investimentos
            e nunca altera seus dados sem sua confirmação explícita.
          </span>
        </span>
      </Alert>

      {feedback && (
        <Alert variant={feedback.type === "success" ? "success" : "error"}>
          {feedback.text}
        </Alert>
      )}

      {/* SUGESTÕES AUTOMÁTICAS DE ECONOMIA COM VALORES REAIS */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[var(--fg)]">
            Sugestões concretas de economia ({digest.currentMonth})
          </h2>
        </div>

        {digest.savingsSuggestions.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--fg-muted)]">
            Seu orçamento atual não apresenta alertas de estouro ou projeção
            negativa. Conforme você registrar gastos opcionais ou limites de
            categorias, novas oportunidades com valores exatos em R$ aparecerão
            aqui.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {digest.savingsSuggestions.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-sm font-bold text-[var(--fg)]">
                    {item.title}
                  </h3>
                  <span className="shrink-0 rounded-lg bg-[var(--accent)]/15 px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--accent)]">
                    +{formatCentsToBrl(item.monthlySavingsCents)}/mês
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-muted)]">
                  {item.rationale}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* CHAT ISOLADO POR PLANEJAMENTO */}
        <section className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--fg)]">
                Chat do planejamento
              </h2>
            </div>
            {messages.length > 0 && (
              <Button
                type="button"
                variant="outline"
                loading={isActionPending}
                onClick={handleClearChat}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Limpar conversa
              </Button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isSending}
                onClick={() => void sendPrompt(prompt)}
                className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs font-medium text-[var(--fg)] transition-colors hover:border-[var(--accent)]"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div
            ref={chatScrollRef}
            className="mt-4 flex-1 space-y-3 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 min-h-[280px] max-h-[520px]"
          >
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <Sparkles
                  className="h-7 w-7 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-semibold text-[var(--fg)]">
                  Pergunte sobre o seu planejamento &ldquo;{plan.name}&rdquo;
                </p>
                <p className="mt-1 max-w-md text-xs text-[var(--fg-muted)]">
                  Experimente perguntar{" "}
                  <em>&ldquo;onde posso economizar até março de 2027?&rdquo;</em>,{" "}
                  <em>&ldquo;como fica janeiro de 2027?&rdquo;</em> ou pedir{" "}
                  <em>&ldquo;definir limite de Alimentação para 900&rdquo;</em>.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const proposed = msg.proposed_action as unknown as ProposedAiAction | null;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)]"
                      }`}
                    >
                      <FormattedChatContent
                        content={msg.content}
                        isUser={msg.role === "user"}
                      />

                      {proposed && (
                        <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                          <p className="font-bold text-[var(--fg)]">
                            Ação proposta (requer sua confirmação):
                          </p>
                          <p className="mt-1 text-[var(--fg-muted)]">
                            {proposed.label}
                          </p>
                          {msg.action_status === "pending" && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <Button
                                type="button"
                                loading={isActionPending}
                                onClick={() => handleConfirmAction(msg.id)}
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Confirmar alteração
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                loading={isActionPending}
                                onClick={() => handleRejectAction(msg.id)}
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                Recusar
                              </Button>
                            </div>
                          )}
                          {msg.action_status === "confirmed" && (
                            <p className="mt-2 font-semibold text-[var(--success)]">
                              ✓ Alteração confirmada e aplicada.
                            </p>
                          )}
                          {msg.action_status === "rejected" && (
                            <p className="mt-2 font-semibold text-[var(--fg-muted)]">
                              Proposta recusada pelo usuário.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isSending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--fg-muted)]">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse text-[var(--accent)]" aria-hidden="true" />
                  Analisando suas contas e projeções...
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt(input);
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre sobra, economia, previsão ou peça uma ação..."
              maxLength={1000}
              className="min-h-11 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
            />
            <Button type="submit" loading={isSending} disabled={!input.trim()}>
              <Send className="h-4 w-4" aria-hidden="true" />
              Enviar
            </Button>
          </form>
        </section>

        {/* APRENDIZADO DE CATEGORIZAÇÃO */}
        <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--fg)]">
              Categorização inteligente
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            Teste como o sistema classifica uma descrição e ensine correções
            para que futuras importações classifiquem automaticamente.
          </p>

          <form onSubmit={handleLearnRule} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[var(--fg-muted)]">
              Descrição de exemplo
              <input
                type="text"
                value={sampleDesc}
                onChange={(e) => setSampleDesc(e.target.value)}
                placeholder="Ex.: PIX Padaria Estrela"
                className="block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </label>

            {liveSuggestion && (
              <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 p-3 text-xs">
                <p className="font-semibold text-[var(--fg)]">
                  Sugestão atual:{" "}
                  <span className="text-[var(--accent)]">
                    {categoryById.get(liveSuggestion.categoryId)?.name ?? "—"}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                  Origem:{" "}
                  {liveSuggestion.source === "learned"
                    ? `regra aprendida ("${liveSuggestion.matchedPattern}")`
                    : `dicionário padrão ("${liveSuggestion.matchedPattern}")`}
                </p>
              </div>
            )}

            <CustomSelect
              label="Ensinar categoria correta"
              size="sm"
              value={selectedCatId}
              onChange={setSelectedCatId}
              options={categories.map((cat) => ({
                value: cat.id,
                label: cat.name,
                dotColor: cat.color,
              }))}
            />

            <Button
              type="submit"
              fullWidth
              loading={isActionPending}
              disabled={!sampleDesc.trim() || !selectedCatId}
            >
              Salvar aprendizado
            </Button>
          </form>

          <div className="border-t border-[var(--border)] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Regras aprendidas ({learnedRules.length})
            </h3>
            {learnedRules.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--fg-muted)]">
                Nenhuma regra personalizada neste planejamento ainda.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {learnedRules.slice(0, 12).map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--fg)]">
                        {rule.pattern}
                      </p>
                      <p className="truncate text-[11px] text-[var(--fg-muted)]">
                        → {categoryById.get(rule.category_id)?.name ?? "—"} ({rule.hits}x)
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remover regra ${rule.pattern}`}
                      onClick={() => handleDeleteRule(rule.id)}
                      className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {digest.forecast6m.negativeMonths.length > 0 && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-xs text-[var(--fg)]">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Alerta de projeção
              </p>
              <p className="mt-1 text-[var(--fg-muted)]">
                {digest.forecast6m.negativeMonths.length} mês(es) com saldo
                negativo nos próximos 6 meses.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
