"use client";

import {
  ArrowRight,
  CalendarClock,
  FolderKanban,
  Keyboard,
  Sparkles,
  X,
} from "lucide-react";
import { useState, useTransition } from "react";
import { completeOnboardingAction } from "@/app/actions/profile";
import { Button } from "@/components/ui/button";

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    icon: FolderKanban,
    title: "1. Planejamentos independentes",
    body: "Use o seletor no topo para separar vida pessoal, casa, viagens ou metas. Cada planejamento mantém seu próprio saldo, categorias, parcelas e histórico.",
  },
  {
    icon: CalendarClock,
    title: "2. Visão entre pagamentos e previsões",
    body: "Cadastre sua regra de pagamento (dias úteis, feriados, 13º e extras) em Pagamentos para saber exatamente quanto está disponível por dia até o próximo salário e simular cenários em Planejar.",
  },
  {
    icon: Sparkles,
    title: "3. Importação, exportação e Assistente IA",
    body: "Importe planilhas XLSX/CSV ou extratos OFX em Relatórios com prévia editável e botão desfazer. No Assistente IA, consulte economia real em R$ — nada é alterado sem sua confirmação.",
  },
  {
    icon: Keyboard,
    title: "4. Produtividade com teclado e blocos móveis",
    body: "Pressione 1–5 para alternar entre as telas principais, Ctrl/Cmd+K para abrir a paleta de comandos, ? para ver todos os atalhos e arraste os cards do Início na ordem que preferir.",
  },
];

export function TutorialModal({ open, onClose }: TutorialModalProps) {
  const [step, setStep] = useState(0);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  function handleFinish() {
    startTransition(async () => {
      await completeOnboardingAction();
      setStep(0);
      onClose();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tutorial rápido do Meu Bolso"
      className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-center justify-center p-4"
    >
      <div className="glass-panel anim-sheet flex w-full max-w-md flex-col overflow-hidden rounded-2xl shadow-2xl">
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-[var(--border)] px-6 pb-3.5 pt-5">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={handleFinish}
            aria-label="Fechar tutorial"
            className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="panel-scroll-body px-6 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Guia rápido · Passo {step + 1} de {STEPS.length}
          </p>
          <h2 className="mt-1 text-lg font-bold text-[var(--fg)]">
            {current.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            {current.body}
          </p>
        </div>

        <div className="shrink-0 flex items-center justify-between gap-2 border-t border-[var(--border)] px-6 py-3.5">
          <div className="flex gap-1.5">
            {STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step
                    ? "w-6 bg-[var(--accent)]"
                    : "w-1.5 bg-[var(--border)]"
                }`}
              />
            ))}
          </div>

          <div className="flex gap-2">
            {step > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep((s) => s - 1)}
              >
                Voltar
              </Button>
            )}
            {isLast ? (
              <Button type="button" loading={isPending} onClick={handleFinish}>
                Começar a usar
              </Button>
            ) : (
              <Button type="button" onClick={() => setStep((s) => s + 1)}>
                Próximo
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
