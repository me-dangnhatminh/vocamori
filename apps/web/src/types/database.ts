export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      user_preferences: {
        Row: {
          user_id: string;
          settings: Json;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          settings?: Json;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          settings?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      books: {
        Row: {
          id: string; user_id: string; name: string; name_key: string; created_at: string;
        };
        Insert: {
          id?: string; user_id: string; name: string; name_key?: never; created_at?: string;
        };
        Update: {
          id?: string; user_id?: string; name?: string; name_key?: never; created_at?: string;
        };
        Relationships: [];
      };
      vocabs: {
        Row: {
          id: string;
          user_id: string;
          word: string;
          normalized_word: string;
          context: string;
          url: string;
          saved_at: string;
          book: string;
          review_stage: "new" | "learning" | "review" | "mastered";
          interval_days: number;
          ease_factor: number;
          reps: number;
          lapses: number;
          due_at: string;
          last_reviewed_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          word: string;
          normalized_word?: never;
          context?: string;
          url?: string;
          saved_at?: string;
          book?: string;
          review_stage?: "new" | "learning" | "review" | "mastered";
          interval_days?: number;
          ease_factor?: number;
          reps?: number;
          lapses?: number;
          due_at?: string;
          last_reviewed_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          word?: string;
          normalized_word?: never;
          context?: string;
          url?: string;
          saved_at?: string;
          book?: string;
          review_stage?: "new" | "learning" | "review" | "mastered";
          interval_days?: number;
          ease_factor?: number;
          reps?: number;
          lapses?: number;
          due_at?: string;
          last_reviewed_at?: string | null;
        };
        Relationships: [];
      };
      sentences: {
        Row: {
          id: string; user_id: string; source_text: string; translated_text: string;
          source_language: string; target_language: string; source_url: string;
          timestamp_ms: number | null; saved_at: string;
          client_mutation_id: string | null;
        };
        Insert: {
          id?: string; user_id: string; source_text: string; translated_text?: string;
          source_language?: string; target_language?: string; source_url?: string;
          timestamp_ms?: number | null; saved_at?: string;
          client_mutation_id?: string | null;
        };
        Update: {
          id?: string; user_id?: string; source_text?: string; translated_text?: string;
          source_language?: string; target_language?: string; source_url?: string;
          timestamp_ms?: number | null; saved_at?: string;
          client_mutation_id?: string | null;
        };
        Relationships: [];
      };
      reviews: {
        Row: {
          id: string; user_id: string; vocab_id: string; client_mutation_id: string;
          grade: "again" | "hard" | "good" | "easy"; reviewed_at: string;
        };
        Insert: {
          id?: string; user_id: string; vocab_id: string; client_mutation_id: string;
          grade: "again" | "hard" | "good" | "easy"; reviewed_at?: string;
        };
        Update: {
          id?: string; user_id?: string; vocab_id?: string; client_mutation_id?: string;
          grade?: "again" | "hard" | "good" | "easy"; reviewed_at?: string;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_book: { Args: { p_name: string }; Returns: Json };
      review_vocab: {
        Args: { p_vocab_id: string; p_grade: string; p_mutation_id: string };
        Returns: Json;
      };
      learning_overview: { Args: Record<PropertyKey, never>; Returns: Json };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
