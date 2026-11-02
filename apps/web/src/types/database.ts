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
      languages: {
        Row: { code: string; name: string; native_name: string };
        Insert: { code: string; name: string; native_name: string };
        Update: { code?: string; name?: string; native_name?: string };
        Relationships: [];
      };
      lexemes: {
        Row: { id: number; language_code: string; lemma: string; lemma_key: string; part_of_speech: string; source_id: number | null; created_at: string };
        Insert: { id?: number; language_code: string; lemma: string; lemma_key: string; part_of_speech?: string; source_id?: number | null; created_at?: string };
        Update: { id?: number; language_code?: string; lemma?: string; lemma_key?: string; part_of_speech?: string; source_id?: number | null; created_at?: string };
        Relationships: [];
      };
      forms: {
        Row: { id: number; lexeme_id: number; form: string; form_key: string; form_kind: "canonical" | "other"; locale_tag: string | null; features: Json };
        Insert: { id?: number; lexeme_id: number; form: string; form_key: string; form_kind?: "canonical" | "other"; locale_tag?: string | null; features?: Json };
        Update: { id?: number; lexeme_id?: number; form?: string; form_key?: string; form_kind?: "canonical" | "other"; locale_tag?: string | null; features?: Json };
        Relationships: [];
      };
      lexical_sources: {
        Row: { id: number; name: string; homepage_url: string | null; license: string | null; attribution: string | null; created_at: string };
        Insert: { id?: number; name: string; homepage_url?: string | null; license?: string | null; attribution?: string | null; created_at?: string };
        Update: { id?: number; name?: string; homepage_url?: string | null; license?: string | null; attribution?: string | null; created_at?: string };
        Relationships: [];
      };
      pronunciations: {
        Row: { id: number; lexeme_id: number; locale_tag: string; ipa: string | null; audio_url: string | null; source_id: number | null };
        Insert: { id?: number; lexeme_id: number; locale_tag: string; ipa?: string | null; audio_url?: string | null; source_id?: number | null };
        Update: { id?: number; lexeme_id?: number; locale_tag?: string; ipa?: string | null; audio_url?: string | null; source_id?: number | null };
        Relationships: [];
      };
      senses: {
        Row: { id: number; lexeme_id: number; sense_no: number; domain: string | null; usage_locales: string[]; source_id: number | null };
        Insert: { id?: number; lexeme_id: number; sense_no: number; domain?: string | null; usage_locales?: string[]; source_id?: number | null };
        Update: { id?: number; lexeme_id?: number; sense_no?: number; domain?: string | null; usage_locales?: string[]; source_id?: number | null };
        Relationships: [];
      };
      sense_glosses: {
        Row: { id: number; sense_id: number; language_code: string; gloss: string; sort_order: number };
        Insert: { id?: number; sense_id: number; language_code: string; gloss: string; sort_order?: number };
        Update: { id?: number; sense_id?: number; language_code?: string; gloss?: string; sort_order?: number };
        Relationships: [];
      };
      sense_translations: {
        Row: { id: number; source_sense_id: number; target_language_code: string; translation: string; translation_key: string; target_sense_id: number | null; locale_tag: string | null; rank: number; source_id: number | null; created_at: string };
        Insert: { id?: number; source_sense_id: number; target_language_code: string; translation: string; translation_key: string; target_sense_id?: number | null; locale_tag?: string | null; rank?: number; source_id?: number | null; created_at?: string };
        Update: { id?: number; source_sense_id?: number; target_language_code?: string; translation?: string; translation_key?: string; target_sense_id?: number | null; locale_tag?: string | null; rank?: number; source_id?: number | null; created_at?: string };
        Relationships: [];
      };
      sense_examples: {
        Row: { id: number; sense_id: number; language_code: string; sentence: string; source_id: number | null };
        Insert: { id?: number; sense_id: number; language_code: string; sentence: string; source_id?: number | null };
        Update: { id?: number; sense_id?: number; language_code?: string; sentence?: string; source_id?: number | null };
        Relationships: [];
      };
      example_translations: {
        Row: { example_id: number; language_code: string; sentence: string };
        Insert: { example_id: number; language_code: string; sentence: string };
        Update: { example_id?: number; language_code?: string; sentence?: string };
        Relationships: [];
      };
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
      decks: {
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
          mutation_revision: string;
          word: string;
          normalized_word: string;
          context: string;
          translation: string;
          phonetic: string;
          url: string;
          saved_at: string;
          deck: string;
          lexeme_id: number;
          target_language_code: string;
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
          mutation_revision?: string;
          word: string;
          normalized_word?: never;
          context?: string;
          translation?: string;
          phonetic?: string;
          url?: string;
          saved_at?: string;
          deck?: string;
          lexeme_id?: number;
          target_language_code?: string;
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
          mutation_revision?: string;
          word?: string;
          normalized_word?: never;
          context?: string;
          translation?: string;
          phonetic?: string;
          url?: string;
          saved_at?: string;
          deck?: string;
          lexeme_id?: number;
          target_language_code?: string;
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
      upsert_user_vocabs: { Args: { p_rows: Json }; Returns: number };
      ensure_lexemes: {
        Args: { p_entries: Json };
        Returns: Array<{ language_code: string; lemma_key: string; part_of_speech: string; lexeme_id: number }>;
      };
      create_deck: { Args: { p_name: string }; Returns: Json };
      rename_deck: { Args: { p_old_name: string; p_new_name: string }; Returns: Json };
      delete_deck: { Args: { p_name: string }; Returns: Json };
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
