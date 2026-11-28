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

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          avatar_url?: string | null;
          timezone?: string;
          theme?: ThemePreference;
          accent_color?: string;
          reduced_motion?: boolean;
          keyboard_shortcuts_enabled?: boolean;
          keyboard_shortcuts?: Json;
          dashboard_layout?: Json;
          onboarding_completed?: boolean;
          active_plan_id?: string | null;
          terms_accepted_at?: string | null;
          privacy_accepted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          avatar_url?: string | null;
          timezone?: string;
          theme?: ThemePreference;
          accent_color?: string;
          reduced_motion?: boolean;
          keyboard_shortcuts_enabled?: boolean;
          keyboard_shortcuts?: Json;
          dashboard_layout?: Json;
          onboarding_completed?: boolean;
          active_plan_id?: string | null;
          terms_accepted_at?: string | null;
          privacy_accepted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: PlanRow;
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          description?: string;
          color?: string;
          icon?: PlanIconId;
          initial_balance_cents?: number;
          initial_balance_date?: string;
          is_archived?: boolean;
          archived_at?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          description?: string;
          color?: string;
          icon?: PlanIconId;
          initial_balance_cents?: number;
          initial_balance_date?: string;
          is_archived?: boolean;
          archived_at?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
