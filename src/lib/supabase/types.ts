export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ThemePreference = "light" | "dark" | "system";

export type PlanIconId =
  | "wallet"
  | "home"
  | "briefcase"
  | "plane"
  | "heart"
  | "car"
  | "graduation-cap"
  | "piggy-bank"
  | "sparkles"
  | "shopping-bag"
  | "building"
  | "target";

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  timezone: string;
  theme: ThemePreference;
  accent_color: string;
  reduced_motion: boolean;
  keyboard_shortcuts_enabled: boolean;
  keyboard_shortcuts: Json;
  dashboard_layout: Json;
  onboarding_completed: boolean;
  active_plan_id: string | null;
  terms_accepted_at: string | null;
  privacy_accepted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PlanRow = {
  id: string;
  user_id: string;
  name: string;
  description: string;
  color: string;
  icon: PlanIconId;
  initial_balance_cents: number;
  initial_balance_date: string;
  is_archived: boolean;
  archived_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type HolidayRow = {
  id: string;
  user_id: string;
  plan_id: string | null;
  date: string;
  name: string;
  scope: "national" | "state" | "municipal" | "custom";
  is_recurring_annual: boolean;
  created_at: string;
  updated_at: string;
};

export type PayScheduleRow = {
  id: string;
  user_id: string;
  plan_id: string;
  name: string;
  frequency: "monthly" | "biweekly" | "weekly" | "custom";
  rule_type: "fixed_day" | "nth_business_day" | "custom_dates";
  day_value: number;
  second_day_value: number | null;
  custom_days: number[];
  count_saturday: boolean;
  anticipate_non_business_day: boolean;
  postpone_if_saturday: boolean;
  default_amount_cents: number;
  gross_amount_cents: number | null;
  is_clt: boolean;
  dependents_count: number;
  inss_cents: number;
  irrf_cents: number;
  company_discounts: Json;
  has_clt_loan: boolean;
  clt_loan_total_cents: number;
  clt_loan_q1_cents: number;
  clt_loan_q2_cents: number;
  clt_loan_end_month: string | null;
  clt_loans: Json;
  salary_adjustments: Json;
  q1_net_cents: number | null;
  q2_net_cents: number | null;
  is_active: boolean;
  effective_from: string;
  effective_to: string | null;
  created_at: string;
  updated_at: string;
};

export type PayEventRow = {
  id: string;
  user_id: string;
  plan_id: string;
  pay_schedule_id: string | null;
  reference_month: string;
  event_type: "salary" | "thirteenth" | "vacation" | "fgts_birthday" | "extra" | "no_salary";
  label: string;
  scheduled_date: string;
  adjusted_date: string;
  amount_cents: number;
  status: "expected" | "received";
  notes: string;
  created_at: string;
  updated_at: string;
};

export type CategoryRow = {
  id: string;
  user_id: string;
  plan_id: string;
  name: string;
  kind: "expense" | "income" | "savings";
  color: string;
  icon: string;
  monthly_limit_cents: number | null;
  alert_threshold_pct: number;
  sort_order: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type AccountRow = {
  id: string;
  user_id: string;
  plan_id: string;
  name: string;
  color: string;
  initial_balance_cents: number;
  balance_date: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type CreditCardRow = {
  id: string;
  user_id: string;
  plan_id: string;
  name: string;
  color: string;
  limit_cents: number;
  personal_limit_cents: number | null;
  closing_day: number;
  due_day: number;
  last4: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type CreditCardStatementRow = {
  id: string;
  user_id: string;
  plan_id: string;
  credit_card_id: string;
  statement_month: string;
  status: "open" | "closed" | "paid" | "overdue";
  paid_amount_cents: number;
  paid_at: string | null;
  paid_account_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type RecurrenceRow = {
  id: string;
  user_id: string;
  plan_id: string;
  kind: "recurring" | "installment";
  frequency: "monthly" | "biweekly" | "weekly" | "yearly";
  description: string;
  type: "income" | "expense" | "savings";
  amount_cents: number;
  total_installments: number | null;
  start_date: string;
  end_date: string | null;
  category_id: string | null;
  credit_card_id: string | null;
  is_mandatory: boolean;
  is_clt_payroll_loan: boolean;
  payroll_loan_q1_cents: number;
  payroll_loan_q2_cents: number;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type TransactionRow = {
  id: string;
  user_id: string;
  plan_id: string;
  category_id: string | null;
  account_id?: string | null;
  credit_card_id: string | null;
  recurrence_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  statement_month: string | null;
  payment_method?: "pix" | "debit" | "credit" | "cash" | "transfer" | "boleto" | "other";
  transfer_group_id?: string | null;
  statement_payment_id?: string | null;
  type: "income" | "expense" | "savings";
  description: string;
  amount_cents: number;
  date: string;
  status: "paid" | "pending";
  is_mandatory: boolean;
  is_clt_payroll_loan: boolean;
  payroll_loan_q1_cents: number;
  payroll_loan_q2_cents: number;
  notes: string;
  import_batch_id: string | null;
  dedup_hash: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ImportBatchRow = {
  id: string;
  user_id: string;
  plan_id: string;
  format: "xlsx" | "csv" | "ofx" | "json";
  file_name: string;
  imported_count: number;
  skipped_count: number;
  duplicate_count: number;
  status: "completed" | "undone";
  mapping: Json;
  created_at: string;
  undone_at: string | null;
};

export type AiConversationRow = {
  id: string;
  user_id: string;
  plan_id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type AiMessageRow = {
  id: string;
  user_id: string;
  plan_id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  proposed_action: Json | null;
  action_status: "pending" | "confirmed" | "rejected" | null;
  created_at: string;
};

export type AiCategorizationRuleRow = {
  id: string;
  user_id: string;
  plan_id: string;
  pattern: string;
  category_id: string;
  hits: number;
  created_at: string;
  updated_at: string;
};

export type AiUsageLogRow = {
  id: string;
  user_id: string;
  plan_id: string;
  month: string;
  request_count: number;
  updated_at: string;
};

export type AuditHistoryRow = {
  id: string;
  user_id: string;
  plan_id: string;
  batch_id: string;
  action_type:
    | "create"
    | "update"
    | "soft_delete"
    | "restore"
    | "bulk_update"
    | "bulk_delete";
  entity_type: "transaction";
  entity_id: string;
  before_state: Json | null;
  after_state: Json | null;
  undone_at: string | null;
  created_at: string;
};

export type GoalRow = {
  id: string;
  user_id: string;
  plan_id: string;
  name: string;
  target_cents: number;
  current_cents: number;
  monthly_contribution_cents: number;
  target_date: string | null;
  color: string;
  status: "active" | "completed" | "paused";
  notes: string;
  created_at: string;
  updated_at: string;
};

export type ScenarioRow = {
  id: string;
  user_id: string;
  plan_id: string;
  name: string;
  adjustments: Json;
  created_at: string;
  updated_at: string;
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Partial<ProfileRow> & { id: string; email: string };
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      plans: {
        Row: PlanRow;
        Insert: Partial<PlanRow> & { user_id: string; name: string };
        Update: Partial<PlanRow>;
        Relationships: [];
      };
      holidays: {
        Row: HolidayRow;
        Insert: Partial<HolidayRow> & {
          user_id: string;
          date: string;
          name: string;
        };
        Update: Partial<HolidayRow>;
        Relationships: [];
      };
      pay_schedules: {
        Row: PayScheduleRow;
        Insert: Partial<PayScheduleRow> & {
          user_id: string;
          plan_id: string;
          name: string;
        };
        Update: Partial<PayScheduleRow>;
        Relationships: [];
      };
      pay_events: {
        Row: PayEventRow;
        Insert: Partial<PayEventRow> & {
          user_id: string;
          plan_id: string;
          reference_month: string;
          label: string;
          scheduled_date: string;
          adjusted_date: string;
        };
        Update: Partial<PayEventRow>;
        Relationships: [];
      };
      categories: {
        Row: CategoryRow;
        Insert: Partial<CategoryRow> & {
          user_id: string;
          plan_id: string;
          name: string;
        };
        Update: Partial<CategoryRow>;
        Relationships: [];
      };
      credit_cards: {
        Row: CreditCardRow;
        Insert: Partial<CreditCardRow> & {
          user_id: string;
          plan_id: string;
          name: string;
          closing_day: number;
          due_day: number;
        };
        Update: Partial<CreditCardRow>;
        Relationships: [];
      };
      recurrences: {
        Row: RecurrenceRow;
        Insert: Partial<RecurrenceRow> & {
          user_id: string;
          plan_id: string;
          description: string;
          type: "income" | "expense" | "savings";
          amount_cents: number;
          start_date: string;
        };
        Update: Partial<RecurrenceRow>;
        Relationships: [];
      };
      transactions: {
        Row: TransactionRow;
        Insert: Partial<TransactionRow> & {
          user_id: string;
          plan_id: string;
          type: "income" | "expense" | "savings";
          description: string;
          amount_cents: number;
          date: string;
        };
        Update: Partial<TransactionRow>;
        Relationships: [];
      };
      audit_history: {
        Row: AuditHistoryRow;
        Insert: Partial<AuditHistoryRow> & {
          user_id: string;
          plan_id: string;
          batch_id: string;
          action_type: AuditHistoryRow["action_type"];
          entity_type: "transaction";
          entity_id: string;
        };
        Update: Partial<AuditHistoryRow>;
        Relationships: [];
      };
      goals: {
        Row: GoalRow;
        Insert: Partial<GoalRow> & {
          user_id: string;
          plan_id: string;
          name: string;
          target_cents: number;
        };
        Update: Partial<GoalRow>;
        Relationships: [];
      };
      scenarios: {
        Row: ScenarioRow;
        Insert: Partial<ScenarioRow> & {
          user_id: string;
          plan_id: string;
          name: string;
        };
        Update: Partial<ScenarioRow>;
        Relationships: [];
      };
      import_batches: {
        Row: ImportBatchRow;
        Insert: Partial<ImportBatchRow> & {
          user_id: string;
          plan_id: string;
          format: ImportBatchRow["format"];
          file_name: string;
        };
        Update: Partial<ImportBatchRow>;
        Relationships: [];
      };
      ai_conversations: {
        Row: AiConversationRow;
        Insert: Partial<AiConversationRow> & {
          user_id: string;
          plan_id: string;
        };
        Update: Partial<AiConversationRow>;
        Relationships: [];
      };
      ai_messages: {
        Row: AiMessageRow;
        Insert: Partial<AiMessageRow> & {
          user_id: string;
          plan_id: string;
          conversation_id: string;
          role: "user" | "assistant";
          content: string;
        };
        Update: Partial<AiMessageRow>;
        Relationships: [];
      };
      ai_categorization_rules: {
        Row: AiCategorizationRuleRow;
        Insert: Partial<AiCategorizationRuleRow> & {
          user_id: string;
          plan_id: string;
          pattern: string;
          category_id: string;
        };
        Update: Partial<AiCategorizationRuleRow>;
        Relationships: [];
      };
      accounts: {
        Row: AccountRow;
        Insert: Partial<AccountRow> & {
          user_id: string;
          plan_id: string;
          name: string;
        };
        Update: Partial<AccountRow>;
        Relationships: [];
      };
      credit_card_statements: {
        Row: CreditCardStatementRow;
        Insert: Partial<CreditCardStatementRow> & {
          user_id: string;
          plan_id: string;
          credit_card_id: string;
          statement_month: string;
        };
        Update: Partial<CreditCardStatementRow>;
        Relationships: [];
      };
      ai_usage_logs: {
        Row: AiUsageLogRow;
        Insert: Partial<AiUsageLogRow> & {
          user_id: string;
          plan_id: string;
          month: string;
        };
        Update: Partial<AiUsageLogRow>;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
