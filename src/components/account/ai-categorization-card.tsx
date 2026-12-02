"use client";

import { Tag, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  deleteCategorizationRuleAction,
  learnCategorizationRuleAction,
} from "@/app/actions/ai";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { suggestCategoryForDescription } from "@/lib/ai/categorizer";
import type {
  AiCategorizationRuleRow,
  CategoryRow,
} from "@/lib/supabase/types";

interface AiCategorizationCardProps {
  planId: string;
  planName: string;
  categories: CategoryRow[];
  learnedRules: AiCategorizationRuleRow[];
}

export function AiCategorizationCard({
  planId,
  planName,
  categories,
  learnedRules,
}: AiCategorizationCardProps) {
  const router = useRouter();
  const [sampleDesc, setSampleDesc] = useState("");
  const [selectedCatId, setSelectedCatId] = useState(categories[0]?.id ?? "");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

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

  function handleLearnRule(event: React.FormEvent) {
    event.preventDefault();
    if (!sampleDesc.trim() || !selectedCatId) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await learnCategorizationRuleAction(
        planId,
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
    startTransition(async () => {
      const res = await deleteCategorizationRuleAction(planId, ruleId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-[12px] font-normal leading-relaxed text-[var(--fg-muted)]">
        Planejamento ativo: <strong className="font-medium text-[var(--fg)]">{planName}</strong>.
        Teste como o sistema classifica uma descrição e ensine correções para
        futuras importações.
      </p>

      {feedback && (
        <Alert variant={feedback.type === "success" ? "success" : "error"}>
          {feedback.text}
        </Alert>
      )}

      <form onSubmit={handleLearnRule} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5 text-[12px] font-medium text-[var(--fg-muted)]">
            Descrição de exemplo
            <input
              type="text"
              value={sampleDesc}
              onChange={(e) => setSampleDesc(e.target.value)}
              placeholder="Ex.: PIX Padaria Estrela"
              className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
            />
          </label>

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
        </div>

        {liveSuggestion && (
          <div className="rounded-[20px] border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] p-3.5 text-[12px]">
            <p className="font-medium text-[var(--fg)]">
              Sugestão atual:{" "}
              <span className="text-[var(--accent)]">
                {categoryById.get(liveSuggestion.categoryId)?.name ?? "—"}
              </span>
            </p>
            <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
              Origem:{" "}
              {liveSuggestion.source === "learned"
                ? `regra aprendida ("${liveSuggestion.matchedPattern}")`
                : `dicionário padrão ("${liveSuggestion.matchedPattern}")`}
            </p>
          </div>
        )}

        <Button
          type="submit"
          loading={isPending}
          disabled={!sampleDesc.trim() || !selectedCatId}
          className="rounded-full bg-[var(--fab-bg)] px-4 text-xs font-medium text-[var(--fab-fg)] hover:opacity-95"
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          Salvar aprendizado
        </Button>
      </form>

      <div className="border-t-[0.5px] border-[var(--border)] pt-3">
        <p className="text-[12px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
          Regras aprendidas ({learnedRules.length})
        </p>
        {learnedRules.length === 0 ? (
          <p className="mt-2 text-[12px] font-normal text-[var(--fg-muted)]">
            Nenhuma regra personalizada neste planejamento ainda.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {learnedRules.slice(0, 15).map((rule) => (
              <li
                key={rule.id}
                className="flex items-center justify-between gap-2 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium text-[var(--fg)]">
                    {rule.pattern}
                  </p>
                  <p className="truncate text-[12px] font-normal text-[var(--fg-muted)]">
                    → {categoryById.get(rule.category_id)?.name ?? "—"} ({rule.hits}x)
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remover regra ${rule.pattern}`}
                  onClick={() => handleDeleteRule(rule.id)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
