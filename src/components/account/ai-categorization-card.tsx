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
      <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
        Planejamento ativo: <strong className="text-[var(--fg)]">{planName}</strong>.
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

        <Button
          type="submit"
          loading={isPending}
          disabled={!sampleDesc.trim() || !selectedCatId}
          className="text-xs"
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          Salvar aprendizado
        </Button>
      </form>

      <div className="border-t border-[var(--border)] pt-3">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
          Regras aprendidas ({learnedRules.length})
        </p>
        {learnedRules.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--fg-muted)]">
            Nenhuma regra personalizada neste planejamento ainda.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {learnedRules.slice(0, 15).map((rule) => (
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
    </div>
  );
}
