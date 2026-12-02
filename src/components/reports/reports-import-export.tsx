"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  PieChart as PieChartIcon,
  RotateCcw,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  commitImportBatchAction,
  parseImportFileAction,
  undoImportBatchAction,
} from "@/app/actions/imports";
import { PageHeader } from "@/components/layout/page-header";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  AnimatedTabBar,
  DirectionalSlide,
  FloatingToast,
  StaggerCard,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { isNeutralForBudgetTotals } from "@/lib/finance/accounts";
import { CategoryIcon } from "@/lib/finance/category-icons";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
import { parseBrlToCents, sumCents } from "@/lib/finance/money";
import { calculateMonthlySummary } from "@/lib/finance/monthly-summary";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import {
  buildCandidatesFromGrid,
  type ColumnMapping,
  type ImportTxStatus,
  type ImportTxType,
  type ParsedImportCandidate,
  type ParsedImportPreview,
  type SheetLayout,
} from "@/lib/import-export/parse";
import type {
  CategoryRow,
  HolidayRow,
  ImportBatchRow,
  PayEventRow,
  PayScheduleRow,
  PlanRow,
  TransactionRow,
} from "@/lib/supabase/types";

interface ReportsImportExportProps {
  plan: PlanRow;
  todayIso: string;
  categories: CategoryRow[];
  transactions: TransactionRow[];
  paySchedules?: PayScheduleRow[];
  payEvents?: PayEventRow[];
  holidays?: HolidayRow[];
  importBatches: ImportBatchRow[];
}

type ActiveTab = "graficos" | "exportar" | "importar";

interface EditableRow extends ParsedImportCandidate {
  categoryId: string;
  amountInput: string;
}

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

function formatYmFullPt(ym: string): string {
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  return `${MONTH_NAMES_PT[idx] ?? m} de ${y}`;
}

export function ReportsImportExport({
  plan,
  todayIso,
  categories,
  transactions,
  paySchedules = [],
  payEvents = [],
  holidays = [],
  importBatches,
}: ReportsImportExportProps) {
  const router = useRouter();
  const { formatMoney, hideValues } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const [tab, setTab] = useState<ActiveTab>("graficos");
  const [tabDir, setTabDir] = useState<1 | -1 | 0>(0);
  const REPORT_TABS: readonly ActiveTab[] = ["graficos", "exportar", "importar"];
  function selectTab(next: ActiveTab) {
    const prevIdx = REPORT_TABS.indexOf(tab);
    const nextIdx = REPORT_TABS.indexOf(next);
    setTabDir(nextIdx > prevIdx ? 1 : nextIdx < prevIdx ? -1 : 0);
    setTab(next);
    setFeedback(null);
  }
  const [summaryMonth, setSummaryMonth] = useState(todayIso.slice(0, 7));
  const [summaryMonthDir, setSummaryMonthDir] = useState<1 | -1 | 0>(0);
  const [activeSliceIndex, setActiveSliceIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Filtros de relatório e exportação
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [categoryFilterId, setCategoryFilterId] = useState("");

  // Estado do assistente de importação
  const [isParsing, startParsing] = useTransition();
  const [isCommitting, startCommitting] = useTransition();
  const [isUndoing, startUndoing] = useTransition();
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);
  const [layoutOverride, setLayoutOverride] = useState<SheetLayout>("list");
  const [mapping, setMapping] = useState<ColumnMapping>({
    descriptionCol: 0,
    dateCol: 1,
    amountCol: 2,
    typeCol: -1,
    categoryCol: -1,
    statusCol: -1,
  });
  const [editableRows, setEditableRows] = useState<EditableRow[]>([]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  // Resumo determinístico do mês selecionado (entradas, saídas, sobra, top categorias e comparação)
  const monthlySummary = useMemo(
    () =>
      calculateMonthlySummary({
        month: summaryMonth,
        schedules: paySchedules.map(mapPayScheduleRowToResolved),
        manualEvents: payEvents.map((e) => ({
          id: e.id,
          payScheduleId: e.pay_schedule_id,
          referenceMonth: e.reference_month,
          eventType: e.event_type,
          label: e.label,
          scheduledDate: e.scheduled_date,
          adjustedDate: e.adjusted_date,
          amountCents: e.amount_cents,
          status: e.status,
          notes: e.notes,
        })),
        transactions: transactions.map((t) => ({
          id: t.id,
          type: t.type,
          amountCents: t.amount_cents,
          date: t.date,
          status: t.status,
          isCltPayrollLoan: t.is_clt_payroll_loan,
          isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
          categoryId: t.category_id,
          description: t.description,
          installmentTotal: t.installment_total,
        })),
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          icon: c.icon,
        })),
        customHolidays: holidays.map((h) => ({
          date: h.date,
          name: h.name,
          scope: h.scope,
          isRecurringAnnual: h.is_recurring_annual,
        })),
        todayIso,
      }),
    [summaryMonth, paySchedules, payEvents, transactions, categories, holidays, todayIso],
  );

  function openCategoryInTransactions(categoryId: string) {
    const qs = new URLSearchParams({ mes: summaryMonth });
    if (categoryId && categoryId !== "sem-categoria") {
      qs.set("categoria", categoryId);
    }
    router.push(`/lancamentos?${qs.toString()}`);
  }

  // Transações filtradas para gráficos e resumo
  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (fromDate && tx.date < fromDate) return false;
      if (toDate && tx.date > toDate) return false;
      if (categoryFilterId && tx.category_id !== categoryFilterId) return false;
      return true;
    });
  }, [transactions, fromDate, toDate, categoryFilterId]);

  const totals = useMemo(() => {
    const income = sumCents(
      filteredTransactions
        .filter((t) => t.type === "income")
        .map((t) => t.amount_cents),
    );
    const expense = sumCents(
      filteredTransactions
        .filter((t) => t.type === "expense")
        .map((t) => t.amount_cents),
    );
    const savings = sumCents(
      filteredTransactions
        .filter((t) => t.type === "savings")
        .map((t) => t.amount_cents),
    );
    return {
      income,
      expense,
      savings,
      net: income - expense - savings,
    };
  }, [filteredTransactions]);

  // Dados mensais para gráfico de barras
  const monthlyChartData = useMemo(() => {
    const byMonth = new Map<
      string,
      { month: string; entradas: number; saidas: number; guardado: number }
    >();
    for (const tx of filteredTransactions) {
      const ym = tx.date.slice(0, 7);
      const cur = byMonth.get(ym) ?? {
        month: ym,
        entradas: 0,
        saidas: 0,
        guardado: 0,
      };
      if (tx.type === "income") cur.entradas += tx.amount_cents / 100;
      else if (tx.type === "expense") cur.saidas += tx.amount_cents / 100;
      else cur.guardado += tx.amount_cents / 100;
      byMonth.set(ym, cur);
    }
    return Array.from(byMonth.values()).sort((a, b) =>
      a.month.localeCompare(b.month),
    );
  }, [filteredTransactions]);

  // Dados por categoria para gráfico de pizza/ranking
  const categoryBreakdown = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const tx of filteredTransactions) {
      if (tx.type !== "expense") continue;
      const key = tx.category_id ?? "sem-categoria";
      byCat.set(key, (byCat.get(key) ?? 0) + tx.amount_cents);
    }
    return Array.from(byCat.entries())
      .map(([catId, cents]) => {
        const cat = categoryById.get(catId);
        return {
          id: catId,
          name: cat?.name ?? "Sem categoria",
          color: cat?.color ?? "#64748B",
          cents,
          value: cents / 100,
        };
      })
      .sort((a, b) => b.cents - a.cents);
  }, [filteredTransactions, categoryById]);

  function buildExportUrl(format: "xlsx" | "csv" | "pdf" | "json"): string {
    const qs = new URLSearchParams({
      planId: plan.id,
      format,
    });
    if (fromDate) qs.set("from", fromDate);
    if (toDate) qs.set("to", toDate);
    if (categoryFilterId) qs.set("categoryId", categoryFilterId);
    return `/api/reports/export?${qs.toString()}`;
  }

  function hydrateEditableRows(
    candidates: ParsedImportCandidate[],
    categoryIdByTempId: Record<string, string | null> = {},
  ) {
    setEditableRows(
      candidates.map((c) => ({
        ...c,
        categoryId: categoryIdByTempId[c.tempId] ?? "",
        amountInput: (c.amountCents / 100).toFixed(2).replace(".", ","),
      })),
    );
  }

  function handleFileUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const formData = new FormData(event.currentTarget);
    formData.set("planId", plan.id);

    startParsing(async () => {
      const res = await parseImportFileAction(formData);
      if (!res.ok || !res.preview) {
        setFeedback({
          type: "error",
          text: res.message ?? "Não foi possível ler o arquivo.",
        });
        return;
      }
      setPreview(res.preview);
      setLayoutOverride(res.preview.layout);
      setMapping(res.preview.suggestedMapping);
      hydrateEditableRows(res.preview.candidates, res.categoryIdByTempId ?? {});
      setFeedback({
        type: "success",
        text: `Arquivo "${res.preview.fileName}" lido com sucesso (${res.preview.candidates.length} lançamentos na prévia).`,
      });
    });
  }

  function recomputePreviewFromGrid(
    nextLayout: SheetLayout,
    nextMapping: ColumnMapping,
  ) {
    if (!preview || preview.rawRows.length === 0) return;
    const existingHashes = new Set(
      transactions.map((t) => t.dedup_hash).filter((h): h is string => Boolean(h)),
    );
    const rebuilt = buildCandidatesFromGrid({
      headers: preview.headers,
      rows: preview.rawRows,
      layout: nextLayout,
      mapping: nextMapping,
      existingHashes,
    });
    setPreview({
      ...preview,
      layout: rebuilt.layout,
      ignoredTotalRows: rebuilt.ignoredTotalRows,
      skippedInvalidRows: rebuilt.skippedInvalidRows,
      candidates: rebuilt.candidates,
    });
    hydrateEditableRows(rebuilt.candidates);
  }

  function updateEditableRow(
    tempId: string,
    patch: Partial<EditableRow>,
  ) {
    setEditableRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row)),
    );
  }

  function handleCommitImport() {
    if (!preview) return;
    setFeedback(null);

    const selected = editableRows.filter((r) => r.include);
    if (selected.length === 0) {
      setFeedback({
        type: "error",
        text: "Marque ao menos um lançamento para confirmar a importação.",
      });
      return;
    }

    const items: {
      description: string;
      date: string;
      amountCents: number;
      type: ImportTxType;
      categoryId: string | null;
      status: ImportTxStatus;
      notes: string;
    }[] = [];

    for (const row of selected) {
      let amountCents = row.amountCents;
      try {
        amountCents = Math.abs(parseBrlToCents(row.amountInput));
      } catch {
        setFeedback({
          type: "error",
          text: `Valor inválido na linha "${row.description}": "${row.amountInput}".`,
        });
        return;
      }
      if (!row.description.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || amountCents <= 0) {
        setFeedback({
          type: "error",
          text: `Revise descrição, data e valor da linha "${row.description || "sem descrição"}".`,
        });
        return;
      }
      items.push({
        description: row.description.trim(),
        date: row.date,
        amountCents,
        type: row.type,
        categoryId: row.categoryId || null,
        status: row.status,
        notes: row.notes,
      });
    }

    const duplicateCount = editableRows.filter((r) => r.isDuplicate).length;
    const skippedCount =
      editableRows.length - selected.length + preview.skippedInvalidRows;

    startCommitting(async () => {
      const res = await commitImportBatchAction({
        planId: plan.id,
        format: preview.format,
        fileName: preview.fileName,
        duplicateCount,
        skippedCount,
        mapping: { layout: layoutOverride, ...mapping },
        items,
      });

      if (!res.ok) {
        setFeedback({ type: "error", text: res.message });
        return;
      }

      setPreview(null);
      setEditableRows([]);
      setFeedback({ type: "success", text: res.message });
      router.refresh();
    });
  }

  function handleUndoBatch(batchId: string) {
    setFeedback(null);
    startUndoing(async () => {
      const res = await undoImportBatchAction(plan.id, batchId);
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) router.refresh();
    });
  }

  const selectedCount = editableRows.filter((r) => r.include).length;
  const duplicateCount = editableRows.filter((r) => r.isDuplicate).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Relatórios · ${plan.name}`}
        actions={
          <AnimatedTabBar
            layoutId="reports-section-tabs"
            ariaLabel="Seções de relatórios"
            activeId={tab}
            onSelect={selectTab}
            items={[
              {
                id: "graficos",
                label: "Resumo",
                icon: <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />,
              },
              {
                id: "exportar",
                label: "Exportar",
                icon: <Download className="h-3.5 w-3.5" aria-hidden="true" />,
              },
              {
                id: "importar",
                label: "Importar",
                icon: <Upload className="h-3.5 w-3.5" aria-hidden="true" />,
              },
            ]}
          />
        }
      />

      <FloatingToast
        message={feedback?.text ?? null}
        variant={feedback?.type === "error" ? "error" : "success"}
        onDismiss={() => setFeedback(null)}
      />

      {/* FILTROS COMPARTILHADOS PARA GRÁFICOS E EXPORTAÇÃO */}
      {(tab === "graficos" || tab === "exportar") && (
        <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-[12px] font-medium text-[var(--fg-muted)]">
              Data inicial
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 text-[14px] text-[var(--fg)]"
              />
            </label>
            <label className="space-y-1 text-[12px] font-medium text-[var(--fg-muted)]">
              Data final
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 text-[14px] text-[var(--fg)]"
              />
            </label>
            <label className="space-y-1 text-[12px] font-medium text-[var(--fg-muted)]">
              Categoria
              <select
                value={categoryFilterId}
                onChange={(e) => setCategoryFilterId(e.target.value)}
                className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 text-[14px] text-[var(--fg)]"
              >
                <option value="">Todas as categorias</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <Button
                type="button"
                variant="outline"
                fullWidth
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setCategoryFilterId("");
                }}
                className="h-[46px] rounded-full border-[0.5px] border-[var(--border)] font-medium"
              >
                Limpar filtros
              </Button>
            </div>
          </div>
        </section>
      )}

      <DirectionalSlide slideKey={tab} direction={tabDir}>
      {/* TAB 1: RESUMO DO MÊS + GRÁFICO DE ROSCA CLICÁVEL + BARRAS */}
      {tab === "graficos" && (
        <div className="space-y-5">
          {/* RESUMO DO MÊS (MESMO MOTOR DETERMINÍSTICO) */}
          <section
            aria-label="Resumo do mês"
            className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-medium text-[var(--fg)]">
                  Resumo do mês
                </h2>
                <p className="text-[12px] text-[var(--fg-muted)]">
                  Entradas, saídas, sobra e comparação com{" "}
                  {formatYmFullPt(monthlySummary.previousMonth)}
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-1">
                <button
                  type="button"
                  aria-label="Mês anterior no resumo"
                  onClick={() => {
                    setSummaryMonthDir(-1);
                    setActiveSliceIndex(null);
                    setSummaryMonth((prev) => addYearMonths(prev, -1));
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg)] hover:bg-[var(--surface)]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[130px] text-center text-[12px] font-medium text-[var(--fg)]">
                  {formatYmFullPt(summaryMonth)}
                </span>
                <button
                  type="button"
                  aria-label="Próximo mês no resumo"
                  onClick={() => {
                    setSummaryMonthDir(1);
                    setActiveSliceIndex(null);
                    setSummaryMonth((prev) => addYearMonths(prev, 1));
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg)] hover:bg-[var(--surface)]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <DirectionalSlide
              slideKey={summaryMonth}
              direction={summaryMonthDir}
              distance={18}
            >
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Entradas
                </p>
                <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--success)] sm:text-[24px]">
                  <MoneyValue cents={monthlySummary.incomeCents} prefix="+" />
                </p>
              </div>
              <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Saídas
                </p>
                <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--danger)] sm:text-[24px]">
                  <MoneyValue cents={monthlySummary.expenseCents} prefix="-" />
                </p>
                {monthlySummary.comparison.expenseDeltaPct !== null && (
                  <p
                    className={`mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${
                      monthlySummary.comparison.expenseDeltaCents > 0
                        ? "text-[var(--danger)]"
                        : "text-[var(--success)]"
                    }`}
                  >
                    {monthlySummary.comparison.expenseDeltaCents > 0 ? (
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                    )}
                    {monthlySummary.comparison.expenseDeltaCents > 0 ? "+" : ""}
                    {monthlySummary.comparison.expenseDeltaPct}% vs mês anterior
                  </p>
                )}
              </div>
              <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Guardado
                </p>
                <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--accent)] sm:text-[24px]">
                  <MoneyValue cents={monthlySummary.savingsCents} />
                </p>
              </div>
              <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Sobra do mês
                </p>
                <p
                  className={`mt-1 text-[20px] font-medium tabular-nums sm:text-[24px] ${
                    monthlySummary.remainingCents < 0
                      ? "text-[var(--danger)]"
                      : "text-[var(--fg)]"
                  }`}
                >
                  <MoneyValue cents={monthlySummary.remainingCents} />
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-[var(--fg-muted)]">
                  Mês ant.: {formatMoney(monthlySummary.comparison.prevRemainingCents)}
                </p>
              </div>
            </div>

            {/* GRÁFICO DE ROSCA CLICÁVEL COM DESTAQUE DE FATIA TOCADA */}
            <div className="mt-5 border-t-[0.5px] border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[15px] font-medium text-[var(--fg)]">
                  Gastos por categoria em {formatYmFullPt(summaryMonth)}
                </h3>
                <span className="text-[12px] text-[var(--fg-muted)]">
                  {activeSliceIndex !== null && monthlySummary.topCategories[activeSliceIndex]
                    ? `Destaque: ${monthlySummary.topCategories[activeSliceIndex]!.name} · toque novamente para ver em Gastos`
                    : "Toque numa fatia para destacar e ver em Gastos"}
                </span>
              </div>

              {monthlySummary.topCategories.length === 0 ? (
                <div className="mt-3">
                  <EmptyState
                    compact
                    icon={PieChartIcon}
                    title="Sem despesas neste mês"
                    description="Quando você registrar saídas neste mês, o gráfico de rosca aparece aqui."
                  />
                </div>
              ) : (
                <div className="mt-3 grid gap-4 sm:grid-cols-2 sm:items-center">
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={monthlySummary.topCategories.map((c) => ({
                            ...c,
                            value: c.cents / 100,
                          }))}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={84}
                          paddingAngle={2}
                          isAnimationActive={!reducedMotion}
                          animationDuration={550}
                          animationEasing="ease-out"
                          onMouseEnter={(_data, idx) => setActiveSliceIndex(idx)}
                          onMouseLeave={() => setActiveSliceIndex(null)}
                          onClick={(entry, idx) => {
                            if (activeSliceIndex !== idx) {
                              setActiveSliceIndex(idx);
                              return;
                            }
                            const data = entry as unknown as {
                              categoryId?: string;
                              payload?: { categoryId?: string };
                            };
                            const catId =
                              data?.categoryId ?? data?.payload?.categoryId;
                            if (typeof catId === "string") {
                              openCategoryInTransactions(catId);
                            }
                          }}
                          className="cursor-pointer"
                        >
                          {monthlySummary.topCategories.map((entry, idx) => {
                            const isActive = activeSliceIndex === idx;
                            const hasSelection = activeSliceIndex !== null;
                            return (
                              <Cell
                                key={entry.categoryId}
                                fill={entry.color}
                                fillOpacity={
                                  hasSelection ? (isActive ? 1 : 0.45) : 0.95
                                }
                                stroke={isActive ? "var(--fg)" : "var(--surface)"}
                                strokeWidth={isActive ? 2.5 : 1}
                                className="cursor-pointer outline-none transition-opacity duration-200"
                              />
                            );
                          })}
                        </Pie>
                        <Tooltip
                          formatter={(val) =>
                            hideValues
                              ? "R$ ••••"
                              : formatMoney(Math.round(Number(val ?? 0) * 100))
                          }
                          contentStyle={{
                            backgroundColor: "var(--surface)",
                            borderColor: "var(--border)",
                            borderWidth: "0.5px",
                            borderRadius: "16px",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <ul className="space-y-1.5 text-[12px]">
                    {monthlySummary.topCategories.slice(0, 7).map((item, idx) => {
                      const isActive = activeSliceIndex === idx;
                      return (
                      <li key={item.categoryId}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveSliceIndex(idx)}
                          onMouseLeave={() => setActiveSliceIndex(null)}
                          onClick={() =>
                            openCategoryInTransactions(item.categoryId)
                          }
                          className={`flex w-full items-center justify-between gap-2 rounded-[16px] border-[0.5px] px-3 py-2 text-left transition-colors ${
                            isActive
                              ? "border-[var(--accent)]/60 bg-[var(--active-surface)]"
                              : "border-transparent hover:bg-[var(--bg)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: `${item.color}1A`,
                                color: item.color,
                              }}
                              aria-hidden="true"
                            >
                              <CategoryIcon
                                icon={item.icon}
                                name={item.name}
                                className="h-3.5 w-3.5"
                              />
                            </span>
                            <span className="truncate font-medium text-[var(--fg)]">
                              {item.name}
                            </span>
                            <span className="text-[11px] tabular-nums text-[var(--fg-muted)]">
                              {item.sharePct}%
                            </span>
                          </span>
                          <span className="shrink-0 font-medium tabular-nums text-[var(--fg)]">
                            {formatMoney(item.cents)}
                          </span>
                        </button>
                      </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
            </DirectionalSlide>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="text-[16px] font-medium text-[var(--fg)]">
                Entradas vs. Saídas por mês
              </h2>
              {monthlyChartData.length === 0 ? (
                <p className="mt-8 text-center text-[14px] text-[var(--fg-muted)]">
                  Sem lançamentos no período selecionado.
                </p>
              ) : (
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyChartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => (hideValues ? "•••" : String(v))}
                      />
                      <Tooltip
                        formatter={(val) =>
                          hideValues
                            ? "R$ ••••"
                            : formatMoney(Math.round(Number(val ?? 0) * 100))
                        }
                        contentStyle={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--border)",
                          borderWidth: "0.5px",
                          borderRadius: "16px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend />
                      <Bar
                        dataKey="entradas"
                        name="Entradas"
                        fill="#4ADE9A"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                        animationDuration={550}
                        animationEasing="ease-out"
                      />
                      <Bar
                        dataKey="saidas"
                        name="Saídas"
                        fill="#F0716B"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                        animationDuration={550}
                        animationEasing="ease-out"
                      />
                      <Bar
                        dataKey="guardado"
                        name="Guardado"
                        fill="#3FB6A0"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                        animationDuration={550}
                        animationEasing="ease-out"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="text-[16px] font-medium text-[var(--fg)]">
                Totais no filtro personalizado
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <article className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                  <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Entradas manuais
                  </p>
                  <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--success)]">
                    {formatMoney(totals.income)}
                  </p>
                </article>
                <article className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                  <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Saídas no filtro
                  </p>
                  <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--danger)]">
                    {formatMoney(totals.expense)}
                  </p>
                </article>
                <article className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                  <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Guardado
                  </p>
                  <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--accent)]">
                    {formatMoney(totals.savings)}
                  </p>
                </article>
                <article className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5">
                  <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Lançamentos
                  </p>
                  <p className="mt-1 text-[20px] font-medium tabular-nums text-[var(--fg)]">
                    {filteredTransactions.length}
                  </p>
                </article>
              </div>
              {categoryBreakdown.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t-[0.5px] border-[var(--border)] pt-3 text-[12px]">
                  {categoryBreakdown.slice(0, 5).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate font-medium text-[var(--fg)]">
                          {item.name}
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-[var(--fg)]">
                        {formatMoney(item.cents)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: EXPORTAR */}
      {tab === "exportar" && (
        <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <h2 className="text-[16px] font-medium text-[var(--fg)]">
            Baixar lançamentos de &ldquo;{plan.name}&rdquo;
          </h2>
          <p className="mt-1 text-[14px] text-[var(--fg-muted)]">
            {filteredTransactions.length} lançamento
            {filteredTransactions.length === 1 ? "" : "s"} correspondem aos
            filtros selecionados acima. Todas as planilhas são protegidas contra
            injeção de fórmulas.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StaggerCard index={0} onceKey="report-export:xlsx">
            <a
              href={buildExportUrl("xlsx")}
              className="flex h-full flex-col justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4 transition-colors hover:border-[var(--accent)] hover:bg-[var(--active-surface)]/40"
            >
              <div>
                <FileSpreadsheet className="h-6 w-6 text-[var(--accent)]" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--fg)]">
                  Planilha Excel (.xlsx)
                </h3>
                <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                  Inclui aba Resumo e aba Lançamentos formatados em R$.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)]">
                <Download className="h-3.5 w-3.5" />
                Baixar XLSX
              </span>
            </a>
            </StaggerCard>

            <StaggerCard index={1} onceKey="report-export:csv">
            <a
              href={buildExportUrl("csv")}
              className="flex h-full flex-col justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4 transition-colors hover:border-[var(--accent)] hover:bg-[var(--active-surface)]/40"
            >
              <div>
                <FileSpreadsheet className="h-6 w-6 text-[var(--accent)]" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--fg)]">
                  Planilha CSV (.csv)
                </h3>
                <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                  Separado por ponto e vírgula com UTF-8 BOM para Excel pt-BR.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)]">
                <Download className="h-3.5 w-3.5" />
                Baixar CSV
              </span>
            </a>
            </StaggerCard>

            <StaggerCard index={2} onceKey="report-export:pdf">
            <a
              href={buildExportUrl("pdf")}
              className="flex h-full flex-col justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4 transition-colors hover:border-[var(--accent)] hover:bg-[var(--active-surface)]/40"
            >
              <div>
                <FileText className="h-6 w-6 text-[var(--accent)]" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--fg)]">
                  Relatório PDF (.pdf)
                </h3>
                <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                  Documento pronto para imprimir ou compartilhar com resumo.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)]">
                <Download className="h-3.5 w-3.5" />
                Baixar PDF
              </span>
            </a>
            </StaggerCard>

            <StaggerCard index={3} onceKey="report-export:json">
            <a
              href={buildExportUrl("json")}
              className="flex h-full flex-col justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4 transition-colors hover:border-[var(--accent)] hover:bg-[var(--active-surface)]/40"
            >
              <div>
                <FileText className="h-6 w-6 text-[var(--accent)]" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--fg)]">
                  Backup JSON (.json)
                </h3>
                <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                  Estrutura completa em centavos, pronta para reimportação.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)]">
                <Download className="h-3.5 w-3.5" />
                Baixar JSON
              </span>
            </a>
            </StaggerCard>
          </div>
        </section>
      )}

      {/* TAB 3: IMPORTAR */}
      {tab === "importar" && (
        <div className="space-y-6">
          <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <h2 className="text-[16px] font-medium text-[var(--fg)]">
              Importar planilha, extrato bancário ou backup
            </h2>
            <p className="mt-1 text-[14px] text-[var(--fg-muted)]">
              Aceita <strong className="font-medium text-[var(--fg)]">.xlsx</strong>,{" "}
              <strong className="font-medium text-[var(--fg)]">.csv</strong>,{" "}
              <strong className="font-medium text-[var(--fg)]">.ofx</strong> e{" "}
              <strong className="font-medium text-[var(--fg)]">.json</strong> (máx. 5 MB).
              Detecta automaticamente listas simples ou planilhas com meses em
              colunas, ignora linhas de total e identifica duplicados antes de
              salvar.
            </p>

            <form
              onSubmit={handleFileUpload}
              className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center"
            >
              <input
                type="file"
                name="file"
                accept=".xlsx,.csv,.ofx,.qfx,.json"
                required
                className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[14px] text-[var(--fg)] file:mr-3 file:rounded-full file:border-0 file:bg-[var(--fab-bg)] file:px-3 file:py-1 file:text-[12px] file:font-medium file:text-[var(--fab-fg)]"
              />
              <Button
                type="submit"
                loading={isParsing}
                className="h-[46px] shrink-0 rounded-full bg-[var(--fab-bg)] px-5 font-medium text-[var(--fab-fg)]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Analisar arquivo
              </Button>
            </form>
          </section>

          {/* PRÉVIA EDITÁVEL E MAPEAMENTO */}
          {preview && (
            <section className="space-y-4 rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-[16px] font-medium text-[var(--fg)]">
                    Prévia editável — {preview.fileName}
                  </h3>
                  <p className="text-[12px] text-[var(--fg-muted)]">
                    Formato:{" "}
                    <strong className="font-medium text-[var(--fg)]">
                      {preview.format.toUpperCase()}
                    </strong>{" "}
                    · Layout detectado:{" "}
                    <strong className="font-medium text-[var(--fg)]">
                      {layoutOverride === "monthly_matrix"
                        ? "Meses em colunas"
                        : "Lista de lançamentos"}
                    </strong>{" "}
                    · {selectedCount} selecionado
                    {selectedCount === 1 ? "" : "s"} de {editableRows.length}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setPreview(null);
                      setEditableRows([]);
                    }}
                    className="rounded-full border-[0.5px] border-[var(--border)] font-medium"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    loading={isCommitting}
                    disabled={selectedCount === 0}
                    onClick={handleCommitImport}
                    className="rounded-full bg-[var(--fab-bg)] font-medium text-[var(--fab-fg)]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Confirmar importação ({selectedCount})
                  </Button>
                </div>
              </div>

              {(preview.ignoredTotalRows > 0 || duplicateCount > 0) && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {preview.ignoredTotalRows > 0 && (
                    <Alert variant="info">
                      {preview.ignoredTotalRows} linha
                      {preview.ignoredTotalRows === 1 ? "" : "s"} de total /
                      resumo ignorada
                      {preview.ignoredTotalRows === 1 ? "" : "s"}{" "}
                      automaticamente.
                    </Alert>
                  )}
                  {duplicateCount > 0 && (
                    <Alert variant="warning">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {duplicateCount} possível
                        {duplicateCount === 1 ? "" : "is"} duplicado
                        {duplicateCount === 1 ? "" : "s"} desmarcado
                        {duplicateCount === 1 ? "" : "s"} por padrão.
                      </span>
                    </Alert>
                  )}
                </div>
              )}

              {/* REMAPEAMENTO DE COLUNAS PARA CSV / XLSX */}
              {preview.headers.length > 0 && (
                <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
                      Mapeamento de colunas
                    </p>
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="text-[var(--fg-muted)]">Layout:</span>
                      <select
                        value={layoutOverride}
                        onChange={(e) => {
                          const next = e.target.value as SheetLayout;
                          setLayoutOverride(next);
                          recomputePreviewFromGrid(next, mapping);
                        }}
                        className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px] text-[var(--fg)]"
                      >
                        <option value="list">Lista (1 lançamento por linha)</option>
                        <option value="monthly_matrix">
                          Meses em colunas (Jan, Fev, Mar...)
                        </option>
                      </select>
                    </div>
                  </div>

                  {layoutOverride === "list" && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                      {(
                        [
                          { key: "descriptionCol", label: "Descrição" },
                          { key: "dateCol", label: "Data" },
                          { key: "amountCol", label: "Valor" },
                          { key: "typeCol", label: "Tipo (opc.)" },
                          { key: "categoryCol", label: "Categoria (opc.)" },
                          { key: "statusCol", label: "Status (opc.)" },
                        ] as const
                      ).map(({ key, label }) => (
                        <label
                          key={key}
                          className="space-y-1 text-[12px] font-medium text-[var(--fg-muted)]"
                        >
                          {label}
                          <select
                            value={mapping[key]}
                            onChange={(e) => {
                              const nextMapping = {
                                ...mapping,
                                [key]: Number(e.target.value),
                              };
                              setMapping(nextMapping);
                              recomputePreviewFromGrid(
                                layoutOverride,
                                nextMapping,
                              );
                            }}
                            className="block w-full rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px] text-[var(--fg)]"
                          >
                            <option value={-1}>— Não usar —</option>
                            {preview.headers.map((h, idx) => (
                              <option key={`${key}-${idx}`} value={idx}>
                                {h || `Coluna ${idx + 1}`}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TABELA EDITÁVEL DA PRÉVIA */}
              <div className="overflow-x-auto rounded-[20px] border-[0.5px] border-[var(--border)]">
                <table className="min-w-full divide-y divide-[var(--border)]/60 text-left text-[12px]">
                  <thead className="bg-[var(--bg)] text-[var(--fg-muted)]">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Usar</th>
                      <th className="px-3 py-2.5 font-medium">Data</th>
                      <th className="px-3 py-2.5 font-medium">Descrição</th>
                      <th className="px-3 py-2.5 font-medium">Tipo</th>
                      <th className="px-3 py-2.5 font-medium">Valor (R$)</th>
                      <th className="px-3 py-2.5 font-medium">Categoria</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]/60 bg-[var(--surface)]">
                    {editableRows.slice(0, 200).map((row) => (
                      <tr
                        key={row.tempId}
                        className={
                          row.isDuplicate
                            ? "bg-[var(--warning)]/10"
                            : !row.include
                              ? "opacity-55"
                              : ""
                        }
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.include}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                include: e.target.checked,
                              })
                            }
                            aria-label={`Incluir ${row.description}`}
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                date: e.target.value,
                              })
                            }
                            className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] text-[var(--fg)]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={row.description}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                description: e.target.value,
                              })
                            }
                            className="w-48 rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] text-[var(--fg)]"
                          />
                          {row.isDuplicate && (
                            <span className="mt-1 block text-[11px] font-medium text-[var(--warning)]">
                              {row.duplicateReason === "database"
                                ? "Duplicado já existente no planejamento"
                                : "Duplicado dentro do arquivo"}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={row.type}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                type: e.target.value as ImportTxType,
                              })
                            }
                            className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] text-[var(--fg)]"
                          >
                            <option value="expense">Saída</option>
                            <option value="income">Entrada</option>
                            <option value="savings">Guardado</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={row.amountInput}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                amountInput: e.target.value,
                              })
                            }
                            className="w-24 rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-right text-[12px] tabular-nums text-[var(--fg)]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={row.categoryId}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                categoryId: e.target.value,
                              })
                            }
                            className="w-36 rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] text-[var(--fg)]"
                          >
                            <option value="">Sem categoria</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={row.status}
                            onChange={(e) =>
                              updateEditableRow(row.tempId, {
                                status: e.target.value as ImportTxStatus,
                              })
                            }
                            className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] text-[var(--fg)]"
                          >
                            <option value="paid">Pago</option>
                            <option value="pending">Pendente</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {editableRows.length > 200 && (
                  <p className="border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-[12px] text-[var(--fg-muted)]">
                    Exibindo as primeiras 200 linhas para edição rápida. Todas as{" "}
                    {selectedCount} linhas selecionadas serão importadas.
                  </p>
                )}
              </div>
            </section>
          )}

          {/* HISTÓRICO DE IMPORTAÇÕES COM BOTÃO DESFAZER */}
          <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <h3 className="text-[16px] font-medium text-[var(--fg)]">
              Histórico de importações
            </h3>
            {importBatches.length === 0 ? (
              <p className="mt-2 text-[14px] text-[var(--fg-muted)]">
                Nenhuma importação realizada neste planejamento ainda.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--border)]/60">
                {importBatches.map((batch) => (
                  <li
                    key={batch.id}
                    className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-[14px] font-medium text-[var(--fg)]">
                        {batch.file_name}{" "}
                        <span className="ml-1 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--accent)]">
                          {batch.format}
                        </span>
                      </p>
                      <p className="text-[12px] text-[var(--fg-muted)]">
                        {batch.imported_count} importado
                        {batch.imported_count === 1 ? "" : "s"} ·{" "}
                        {batch.duplicate_count} duplicado
                        {batch.duplicate_count === 1 ? "" : "s"} ·{" "}
                        {formatIsoDateBr(batch.created_at.slice(0, 10))}
                        {batch.status === "undone" && " · Desfeita"}
                      </p>
                    </div>

                    {batch.status === "completed" ? (
                      <Button
                        type="button"
                        variant="outline"
                        loading={isUndoing}
                        onClick={() => handleUndoBatch(batch.id)}
                        className="rounded-full border-[0.5px] border-[var(--border)] font-medium"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Desfazer importação
                      </Button>
                    ) : (
                      <span className="inline-flex items-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-[12px] font-medium text-[var(--fg-muted)]">
                        Importação desfeita
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      </DirectionalSlide>
    </div>
  );
}
