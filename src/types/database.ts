export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_advice: {
        Row: {
          advice: string | null
          advice_date: string
          ai_count: number
          data_hash: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          advice?: string | null
          advice_date: string
          ai_count?: number
          data_hash?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          advice?: string | null
          advice_date?: string
          ai_count?: number
          data_hash?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          count: number
          kind: string
          updated_at: string
          usage_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          kind: string
          updated_at?: string
          usage_date: string
          user_id: string
        }
        Update: {
          count?: number
          kind?: string
          updated_at?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          id: number
          monthly_budget: number
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          monthly_budget?: number
          name: string
          user_id: string
        }
        Update: {
          id?: never
          monthly_budget?: number
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      commitments: {
        Row: {
          id: number
          monthly_amount: number
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          monthly_amount: number
          name: string
          user_id: string
        }
        Update: {
          id?: never
          monthly_amount?: number
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      estimate_memory: {
        Row: {
          amount: number
          kind: string
          prompt_version: string | null
          source: string
          title_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          kind: string
          prompt_version?: string | null
          source: string
          title_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          kind?: string
          prompt_version?: string | null
          source?: string
          title_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          ends_at: string | null
          estimated_amount: number
          google_event_id: string | null
          id: number
          job_id: number | null
          kind: string
          starts_at: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ends_at?: string | null
          estimated_amount?: number
          google_event_id?: string | null
          id?: never
          job_id?: number | null
          kind: string
          starts_at: string
          title: string
          user_id: string
        }
        Update: {
          ends_at?: string | null
          estimated_amount?: number
          google_event_id?: string | null
          id?: never
          job_id?: number | null
          kind?: string
          starts_at?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category_id: number | null
          event_id: number | null
          id: number
          spent_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category_id?: number | null
          event_id?: number | null
          id?: never
          spent_on?: string
          user_id: string
        }
        Update: {
          amount?: number
          category_id?: number | null
          event_id?: number | null
          id?: never
          spent_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_costs: {
        Row: {
          amount: number
          id: number
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: never
          name: string
          user_id: string
        }
        Update: {
          amount?: number
          id?: never
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          id: number
          months: number
          name: string
          saved_amount: number
          target_amount: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          months: number
          name: string
          saved_amount?: number
          target_amount: number
          user_id: string
        }
        Update: {
          id?: never
          months?: number
          name?: string
          saved_amount?: number
          target_amount?: number
          user_id?: string
        }
        Relationships: []
      }
      google_tokens: {
        Row: {
          access_token: string
          expires_at: string
          last_synced_at: string | null
          refresh_token: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          expires_at: string
          last_synced_at?: string | null
          refresh_token?: string | null
          user_id: string
        }
        Update: {
          access_token?: string
          expires_at?: string
          last_synced_at?: string | null
          refresh_token?: string | null
          user_id?: string
        }
        Relationships: []
      }
      incomes: {
        Row: {
          amount: number
          id: number
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: never
          name: string
          user_id: string
        }
        Update: {
          amount?: number
          id?: never
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          hourly_wage: number
          id: number
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          hourly_wage: number
          id?: never
          name: string
          user_id: string
        }
        Update: {
          hourly_wage?: number
          id?: never
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          big_expense_threshold: number
          holiday_bonus: number
          hourly_wage: number
          night_rate: number
          plan: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          big_expense_threshold?: number
          holiday_bonus?: number
          hourly_wage?: number
          night_rate?: number
          plan?: string
          user_id: string
        }
        Update: {
          big_expense_threshold?: number
          holiday_bonus?: number
          hourly_wage?: number
          night_rate?: number
          plan?: string
          user_id?: string
        }
        Relationships: []
      }
      trial_advice: {
        Row: {
          advice: string
          advice_date: string
          created_at: string
          data_hash: string
        }
        ComputedFields: never
        Insert: {
          advice: string
          advice_date: string
          created_at?: string
          data_hash: string
        }
        Update: {
          advice?: string
          advice_date?: string
          created_at?: string
          data_hash?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
