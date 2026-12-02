"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  Info,
  Lightbulb,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import {
  clearAiConversationAction,
  confirmAiProposedAction,
  rejectAiProposedAction,
} from "@/app/actions/ai";
import { PageHeader } from "@/components/layout/page-header";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  CollapsibleSection,
  FloatingToast,
  MotionSheet,
} from "@/components/motion/primitives";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import type { PlanFinancialDigest, ProposedAiAction } from "@/lib/ai/analyzer";
import type { AiExecutionMode } from "@/lib/ai/provider";
import { DURATION, EASE_ENTER } from "@/lib/motion";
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
  "Resumo do meu ciclo atual",
  "Onde posso economizar?",
  "Previsão dos próximos 6 meses",
  "Quais gastos mais pesam?",
];

function formatInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-medium text-[var(--fg)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function renderMarkdownBlocks(rawText: string) {
  const blocks = rawText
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
              <p className="text-[15px] font-medium text-[var(--fg)]">
                {formatInlineBold(firstLine.slice(4))}
              </p>
              {rest.map((line, lIdx) => (
                <p
                  key={lIdx}
                  className="text-[14px] leading-relaxed text-[var(--fg)]/90"
                >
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
                    className="flex items-start gap-2 text-[14px] leading-relaxed"
                  >
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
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
                    className="flex items-start gap-2 text-[14px] leading-relaxed"
                  >
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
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
                  className="text-[14px] leading-relaxed tabular-nums"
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

function FormattedChatContent({
  content,
  isUser,
}: {
  content: string;
  isUser: boolean;
}) {
  const [showDetails, setShowDetails] = useState(false);

  if (isUser) {
    return <p className="whitespace-pre-line">{content}</p>;
  }

  const parts = content.split(/\n*---DETALHES---\n*/);
  const summaryPart = parts[0]?.trim() ?? "";
  const detailsPart = parts.slice(1).join("\n\n").trim();

  return (
    <div className="space-y-2.5">
      {renderMarkdownBlocks(summaryPart)}
      {detailsPart && (
        <div className="border-t-[0.5px] border-[var(--border)]/70 pt-2">
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
          >
            <span>{showDetails ? "Ocultar detalhes" : "Ver detalhes"}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                showDetails ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          <CollapsibleSection open={showDetails}>
            <div className="mt-2.5 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)]/60 p-3">
              {renderMarkdownBlocks(detailsPart)}
            </div>
          </CollapsibleSection>
        </div>
      )}
    </div>
  );
}

function getModeBadgeLabel(mode: AiExecutionMode): string {
  switch (mode) {
    case "ai_gateway":
      return "IA Conectada";
    case "gemini":
      return "Gemini";
    case "openai":
      return "OpenAI";
    default:
      return "Analista Local";
  }
}

export function AiHub({
  plan,
  digest,
  initialMessages,
  mode,
  usage: initialUsage,
}: AiHubProps) {
  const router = useRouter();
  const { formatMoney } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const [messages, setMessages] = useState<AiMessageRow[]>(initialMessages);
  const [initialMessageCount] = useState(initialMessages.length);
  const [activeMode, setActiveMode] = useState<AiExecutionMode>(mode);
  const [usage, setUsage] = useState(initialUsage);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const endOfChatRef = useRef<HTMLDivElement>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isActionPending, startActionTransition] = useTransition();

  useEffect(() => {
    if (messages.length > initialMessages.length || isSending) {
      endOfChatRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, isSending, initialMessages.length]);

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

  function handleClearChat() {
    setFeedback(null);
    startActionTransition(async () => {
      const res = await clearAiConversationAction(plan.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) setMessages([]);
    });
  }

  const visibleSuggestions = showAllSuggestions
    ? digest.savingsSuggestions
    : digest.savingsSuggestions.slice(0, 1);

  return (
    <div className="mx-auto flex max-w-3xl flex-col space-y-4">
      <PageHeader
        title="Assistente IA"
        actions={
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--fg-muted)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  activeMode === "local_deterministic"
                    ? "bg-[var(--warning)]"
                    : "bg-[var(--success)]"
                }`}
                aria-hidden="true"
              />
              {getModeBadgeLabel(activeMode)}
            </span>
            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              aria-label="Informações de segurança e uso da IA"
              title="Segurança e uso da IA"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--fg)]"
            >
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                disabled={isActionPending}
                onClick={handleClearChat}
                aria-label="Limpar conversa"
                title="Limpar conversa"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        }
      />

      <FloatingToast
        message={feedback?.text ?? null}
        variant={feedback?.type === "error" ? "error" : "success"}
        onDismiss={() => setFeedback(null)}
      />

      {/* 1 SUGESTÃO EM DESTAQUE + BOTÃO "VER TODAS" */}
      {digest.savingsSuggestions.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--fg-muted)]">
              <Lightbulb
                className="h-3.5 w-3.5 text-[var(--accent)]"
                aria-hidden="true"
              />
              Sugestão de economia
            </span>
            {digest.savingsSuggestions.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAllSuggestions((prev) => !prev)}
                className="text-[12px] font-medium text-[var(--accent)] hover:underline"
              >
                {showAllSuggestions
                  ? "Mostrar menos"
                  : `Ver todas (${digest.savingsSuggestions.length})`}
              </button>
            )}
          </div>

          <div className="space-y-2">
            {visibleSuggestions.map((item) => (
              <article
                key={item.id}
                className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-[14px] font-medium text-[var(--fg)]">
                    {item.title}
                  </h2>
                  <span className="shrink-0 rounded-full bg-[var(--active-surface)] px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-[var(--accent)]">
                    {formatMoney(item.monthlySavingsCents, { prefix: "+" })}/mês
                  </span>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--fg-muted)]">
                  {item.rationale}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* CHAT EM TELA CHEIA (SEM ROLAGEM DENTRO DE ROLAGEM) */}
      <section className="flex flex-1 flex-col space-y-3">
        {messages.length === 0 && !isSending ? (
          <div className="anim-rise rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
            <Sparkles
              className="anim-float mx-auto h-7 w-7 text-[var(--accent)]"
              aria-hidden="true"
            />
            <p className="mt-2.5 text-[16px] font-medium text-[var(--fg)]">
              Pergunte sobre &ldquo;{plan.name}&rdquo;
            </p>
            <p className="mx-auto mt-1 max-w-sm text-[12px] text-[var(--fg-muted)]">
              Tire dúvidas sobre saldo, previsão mês a mês ou peça para ajustar
              um limite de categoria.
            </p>

            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isSending}
                  onClick={() => void sendPrompt(prompt)}
                  className="rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--active-surface)]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <AnimatePresence initial={false}>
            {messages.map((msg, idx) => {
              const proposed =
                msg.proposed_action as unknown as ProposedAiAction | null;
              const isNew = idx >= initialMessageCount;
              return (
                <motion.div
                  key={msg.id}
                  initial={
                    reducedMotion || !isNew
                      ? false
                      : {
                          opacity: 0,
                          y: 10,
                          x: msg.role === "user" ? 10 : -10,
                        }
                  }
                  animate={{ opacity: 1, y: 0, x: 0 }}
                  transition={{ duration: DURATION.base, ease: EASE_ENTER }}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-[20px] px-4 py-3 text-[14px] leading-relaxed ${
                      msg.role === "user"
                        ? "bg-[var(--fab-bg)] text-[var(--fab-fg)]"
                        : "border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg)]"
                    }`}
                  >
                    <FormattedChatContent
                      content={msg.content}
                      isUser={msg.role === "user"}
                    />

                    {proposed && (
                      <div className="mt-3 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3 text-[12px]">
                        <p className="font-medium text-[var(--fg)]">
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
                              className="rounded-full bg-[var(--fab-bg)] font-medium text-[var(--fab-fg)]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Confirmar
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              loading={isActionPending}
                              onClick={() => handleRejectAction(msg.id)}
                              className="rounded-full border-[0.5px] border-[var(--border)] font-medium"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              Recusar
                            </Button>
                          </div>
                        )}
                        {msg.action_status === "confirmed" && (
                          <p className="mt-2 font-medium text-[var(--success)]">
                            ✓ Alteração confirmada e aplicada.
                          </p>
                        )}
                        {msg.action_status === "rejected" && (
                          <p className="mt-2 font-medium text-[var(--fg-muted)]">
                            Proposta recusada.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}

            {isSending && (
              <motion.div
                key="ai-typing-bubble"
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: DURATION.exit } }}
                transition={{ duration: DURATION.base, ease: EASE_ENTER }}
                className="flex items-start"
              >
                <div className="inline-flex items-center gap-2.5 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-[12px] text-[var(--fg-muted)]">
                  <Sparkles
                    className="h-3.5 w-3.5 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <span>Analisando suas contas</span>
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="mb-typing-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    <span className="mb-typing-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    <span className="mb-typing-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  </span>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>
        )}

        <div ref={endOfChatRef} />

        {/* BARRA DE PERGUNTA FIXA NO RODAPÉ DO CHAT */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="sticky bottom-20 z-20 flex items-center gap-2 rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-2 lg:bottom-4"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pergunte sobre seu saldo, mês ou economia..."
            maxLength={1000}
            className="h-[46px] flex-1 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
          />
          <Button
            type="submit"
            loading={isSending}
            disabled={!input.trim()}
            className="h-[46px] rounded-full bg-[var(--fab-bg)] px-4 text-[var(--fab-fg)]"
            aria-label="Enviar mensagem"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
      </section>

      {/* MODAL DE SEGURANÇA E TRANSPARÊNCIA (ÍCONE ⓘ) */}
      <MotionSheet
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
        ariaLabelledBy="ai-info-title"
        maxWidthClass="max-w-md"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 border-b-[0.5px] border-[var(--border)] px-5 pb-3.5 pt-4">
          <div className="flex items-center gap-2">
            <ShieldAlert
              className="h-5 w-5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <h2
              id="ai-info-title"
              className="text-[16px] font-medium text-[var(--fg)]"
            >
              Transparência e segurança
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setShowInfoModal(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="panel-scroll-body space-y-2.5 px-5 py-4 text-[12px] leading-relaxed text-[var(--fg-muted)]">
          <p>
            Este assistente analisa apenas o planejamento{" "}
            <strong className="font-medium text-[var(--fg)]">{plan.name}</strong>. Todos
            os números vêm do motor financeiro determinístico em centavos.
          </p>
          <p>
            Não faz recomendações de investimentos e nunca altera seus dados
            sem a sua confirmação explícita.
          </p>
          <div className="flex items-center justify-between rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px]">
            <span>Uso mensal</span>
            <strong className="font-medium tabular-nums text-[var(--fg)]">
              {usage.used}/{usage.limit}
            </strong>
          </div>
          <p>
            Quer treinar regras de categorização automática?{" "}
            <Link
              href="/conta#categorizacao"
              onClick={() => setShowInfoModal(false)}
              className="font-medium text-[var(--accent)] underline"
            >
              Abrir em Configurações
            </Link>
          </p>
        </div>

        <div className="shrink-0 border-t-[0.5px] border-[var(--border)] px-5 py-3.5">
          <Button
            type="button"
            fullWidth
            onClick={() => setShowInfoModal(false)}
            className="rounded-full bg-[var(--fab-bg)] text-[13px] font-medium text-[var(--fab-fg)]"
          >
            Entendi
          </Button>
        </div>
      </MotionSheet>
    </div>
  );
}
