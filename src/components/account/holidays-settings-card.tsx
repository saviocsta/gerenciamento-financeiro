"use client";

import { CalendarDays, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions/auth";
import {
  createHolidayAction,
  deleteHolidayAction,
} from "@/app/actions/payments";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { getBrazilianNationalHolidays } from "@/lib/finance/business-days";
import { formatIsoDateBr } from "@/lib/finance/dates";
import type { HolidayRow } from "@/lib/supabase/types";

interface HolidaysSettingsCardProps {
  planId: string;
  todayIso: string;
  holidays: HolidayRow[];
}

export function HolidaysSettingsCard({
  planId,
  todayIso,
  holidays,
}: HolidaysSettingsCardProps) {
  const currentYear = Number(todayIso.slice(0, 4));
  const nationalHolidays = getBrazilianNationalHolidays(currentYear);

  const [holidayDate, setHolidayDate] = useState(todayIso);
  const [holidayScope, setHolidayScope] = useState("municipal");
  const [showNational, setShowNational] = useState(false);
  const [notice, setNotice] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [isMutating, startMutation] = useTransition();

  const [, holidayAction, isSavingHoliday] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createHolidayAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  function handleDelete(holidayId: string) {
    setNotice(null);
    startMutation(async () => {
      const res = await deleteHolidayAction(holidayId);
      if (res.message) {
        setNotice({ variant: res.ok ? "success" : "error", text: res.message });
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-[12px] font-normal text-[var(--fg-muted)]">
        Cadastre feriados municipais ou estaduais para o cálculo automático de
        dias úteis do seu salário. Os feriados nacionais de {currentYear} já são
        considerados automaticamente.
      </p>

      {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}

      <form action={holidayAction} className="space-y-3">
        <input type="hidden" name="planId" value={planId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            name="name"
            label="Nome do feriado"
            placeholder="Ex.: Aniversário da cidade"
            required
          />
          <DatePicker
            name="date"
            value={holidayDate}
            onChange={setHolidayDate}
            label="Data"
            required
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CustomSelect
            name="scope"
            ariaLabel="Abrangência do feriado"
            size="sm"
            value={holidayScope}
            onChange={setHolidayScope}
            className="w-40"
            options={[
              { value: "municipal", label: "Municipal" },
              { value: "state", label: "Estadual" },
              { value: "custom", label: "Personalizado" },
            ]}
          />
          <label className="flex cursor-pointer items-center gap-2 text-[12px] font-normal text-[var(--fg)]">
            <input
              type="checkbox"
              name="isRecurringAnnual"
              defaultChecked
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
            Repete todo ano
          </label>
          <Button
            type="submit"
            loading={isSavingHoliday}
            className="rounded-full bg-[var(--fab-bg)] px-4 text-xs font-medium text-[var(--fab-fg)] hover:opacity-95"
          >
            Adicionar feriado
          </Button>
        </div>
      </form>

      {holidays.length > 0 && (
        <ul className="space-y-2 border-t-[0.5px] border-[var(--border)] pt-3">
          {holidays.map((h) => (
            <li
              key={h.id}
              className="flex items-center justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[12px]"
            >
              <span className="font-normal text-[var(--fg)]">
                <strong className="font-medium tabular-nums text-[var(--fg)]">
                  {formatIsoDateBr(h.date)}
                </strong>{" "}
                — {h.name}{" "}
                {h.is_recurring_annual && (
                  <span className="text-[var(--fg-muted)]">(anual)</span>
                )}
              </span>
              <button
                type="button"
                disabled={isMutating}
                aria-label={`Remover feriado ${h.name}`}
                onClick={() => handleDelete(h.id)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--danger)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="border-t-[0.5px] border-[var(--border)] pt-3">
        <button
          type="button"
          onClick={() => setShowNational((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full text-[12px] font-medium text-[var(--accent)] hover:underline"
        >
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          {showNational
            ? `Ocultar feriados nacionais de ${currentYear}`
            : `Ver feriados nacionais automáticos de ${currentYear} (${nationalHolidays.length})`}
        </button>

        {showNational && (
          <ul className="mt-2.5 grid gap-1.5 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3.5 text-[12px] sm:grid-cols-2">
            {nationalHolidays.map((h) => (
              <li
                key={`${h.date}-${h.name}`}
                className="flex items-center gap-2"
              >
                <span className="font-mono font-medium text-[var(--accent)]">
                  {formatIsoDateBr(h.date).slice(0, 5)}
                </span>
                <span className="truncate font-normal text-[var(--fg)]">{h.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
