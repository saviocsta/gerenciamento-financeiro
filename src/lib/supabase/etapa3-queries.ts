import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AccountRow,
  CategoryRow,
  CreditCardRow,
  CreditCardStatementRow,
  HolidayRow,
  PayEventRow,
  PayScheduleRow,
  TransactionRow,
} from "@/lib/supabase/types";

export interface PlanFinancialData {
  holidays: HolidayRow[];
  paySchedules: PayScheduleRow[];
  payEvents: PayEventRow[];
  categories: CategoryRow[];
  accounts: AccountRow[];
  creditCards: CreditCardRow[];
  creditCardStatements: CreditCardStatementRow[];
  transactions: TransactionRow[];
  trashedTransactions: TransactionRow[];
  canUndo: boolean;
  canRedo: boolean;
}

export async function getPlanFinancialData(
  userId: string,
  planId: string,
): Promise<PlanFinancialData> {
  const supabase = await createSupabaseServerClient();

  const [
    { data: holidaysData },
    { data: schedulesData },
    { data: eventsData },
    { data: categoriesData },
    { data: accountsData },
    { data: cardsData },
    { data: statementsData },
    { data: activeTxData },
    { data: trashedTxData },
    { count: undoCount },
    { count: redoCount },
  ] = await Promise.all([
    supabase
      .from("holidays")
      .select("*")
      .eq("user_id", userId)
      .or(`plan_id.is.null,plan_id.eq.${planId}`)
      .order("date", { ascending: true }),
    supabase
      .from("pay_schedules")
      .select("*")
      .eq("plan_id", planId)
      .order("created_at", { ascending: true }),
    supabase
      .from("pay_events")
      .select("*")
      .eq("plan_id", planId)
      .order("adjusted_date", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .eq("plan_id", planId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("accounts")
      .select("*")
      .eq("plan_id", planId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("credit_cards")
      .select("*")
      .eq("plan_id", planId)
      .order("created_at", { ascending: true }),
    supabase
      .from("credit_card_statements")
      .select("*")
      .eq("plan_id", planId)
      .order("statement_month", { ascending: false }),
    supabase
      .from("transactions")
      .select("*")
      .eq("plan_id", planId)
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("transactions")
      .select("*")
      .eq("plan_id", planId)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase
      .from("audit_history")
      .select("id", { count: "exact", head: true })
      .eq("plan_id", planId)
      .is("undone_at", null),
    supabase
      .from("audit_history")
      .select("id", { count: "exact", head: true })
      .eq("plan_id", planId)
      .not("undone_at", "is", null),
  ]);

  return {
    holidays: holidaysData ?? [],
    paySchedules: (schedulesData ?? []).map((item) => ({
      ...item,
      default_amount_cents: Number(item.default_amount_cents),
      gross_amount_cents:
        item.gross_amount_cents === null ? null : Number(item.gross_amount_cents),
      inss_cents: Number(item.inss_cents ?? 0),
      irrf_cents: Number(item.irrf_cents ?? 0),
      clt_loan_total_cents: Number(item.clt_loan_total_cents ?? 0),
      clt_loan_q1_cents: Number(item.clt_loan_q1_cents ?? 0),
      clt_loan_q2_cents: Number(item.clt_loan_q2_cents ?? 0),
      q1_net_cents: item.q1_net_cents === null ? null : Number(item.q1_net_cents),
      q2_net_cents: item.q2_net_cents === null ? null : Number(item.q2_net_cents),
    })),
    payEvents: (eventsData ?? []).map((item) => ({
      ...item,
      amount_cents: Number(item.amount_cents),
    })),
    categories: (categoriesData ?? []).map((item) => ({
      ...item,
      monthly_limit_cents:
        item.monthly_limit_cents === null
          ? null
          : Number(item.monthly_limit_cents),
    })),
    accounts: (accountsData ?? []).map((item) => ({
      ...item,
      initial_balance_cents: Number(item.initial_balance_cents ?? 0),
    })),
    creditCards: (cardsData ?? []).map((item) => ({
      ...item,
      limit_cents: Number(item.limit_cents),
      personal_limit_cents:
        item.personal_limit_cents == null
          ? null
          : Number(item.personal_limit_cents),
    })),
    creditCardStatements: (statementsData ?? []).map((item) => ({
      ...item,
      paid_amount_cents: Number(item.paid_amount_cents ?? 0),
    })),
    transactions: (activeTxData ?? []).map((item) => ({
      ...item,
      amount_cents: Number(item.amount_cents),
      account_id: item.account_id ?? null,
      payment_method: item.payment_method ?? "other",
      transfer_group_id: item.transfer_group_id ?? null,
      statement_payment_id: item.statement_payment_id ?? null,
      is_clt_payroll_loan: Boolean(item.is_clt_payroll_loan),
      payroll_loan_q1_cents: Number(item.payroll_loan_q1_cents ?? 0),
      payroll_loan_q2_cents: Number(item.payroll_loan_q2_cents ?? 0),
    })),
    trashedTransactions: (trashedTxData ?? []).map((item) => ({
      ...item,
      amount_cents: Number(item.amount_cents),
      account_id: item.account_id ?? null,
      payment_method: item.payment_method ?? "other",
      transfer_group_id: item.transfer_group_id ?? null,
      statement_payment_id: item.statement_payment_id ?? null,
      is_clt_payroll_loan: Boolean(item.is_clt_payroll_loan),
      payroll_loan_q1_cents: Number(item.payroll_loan_q1_cents ?? 0),
      payroll_loan_q2_cents: Number(item.payroll_loan_q2_cents ?? 0),
    })),
    canUndo: (undoCount ?? 0) > 0,
    canRedo: (redoCount ?? 0) > 0,
  };
}
