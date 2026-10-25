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
      vocabulary: {
        Row: {
          id: string;
          user_id: string;
          word: string;
          normalized_word: string;
          context: string;
          url: string;
          saved_at: string;
          book: string;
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
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
