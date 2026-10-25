import { API_BASE_URL, apiRequest } from "../../shared/api";
import type { DataRecord } from "../../shared/types";

export interface DictionaryDefinition {
  partOfSpeech: string;
  definition: string;
  example: string;
}

export interface Pronunciation {
  phonetic: string;
  audio: string;
  accent: "US" | "UK";
}

export interface DictionaryResult {
  phonetic: string;
  pronunciations: Record<string, Pronunciation>;
  definitions: DictionaryDefinition[];
}

export async function fetchDictionaryEntry(word: string): Promise<DictionaryResult | null> {
  const result = await apiRequest<DataRecord>("/api/dictionary", {
    method: "POST",
    body: JSON.stringify({ word }),
  });
  const data = result.entry ? [result.entry as DataRecord] : [];
  if (!data.length) return null;
  let phonetic = "";
  const pronunciations: Record<string, Pronunciation> = {};
  const definitions: DictionaryDefinition[] = [];
  for (const entry of data) {
    if (!phonetic && typeof entry.phonetic === "string") phonetic = normalizePhonetic(entry.phonetic);
    for (const item of Array.isArray(entry.phonetics) ? entry.phonetics : []) {
      if (!item || typeof item !== "object") continue;
      const phoneticItem = item as DataRecord;
      const text = normalizePhonetic(phoneticItem.text);
      const audio = safePronunciationAudio(phoneticItem.audio);
      const accent = pronunciationAccentFromAudio(audio);
      if (!phonetic && text) phonetic = text;
      if (accent && !pronunciations[accent] && (text || audio)) {
        pronunciations[accent] = { phonetic: text, audio, accent };
      }
    }
    for (const meaning of Array.isArray(entry.meanings) ? entry.meanings : []) {
      if (!meaning || typeof meaning !== "object") continue;
      const meaningRecord = meaning as DataRecord;
      for (const item of Array.isArray(meaningRecord.definitions) ? meaningRecord.definitions : []) {
        if (!item || typeof item !== "object") continue;
        const definition = item as DataRecord;
        if (!definition.definition) continue;
        definitions.push({
          partOfSpeech: typeof meaningRecord.partOfSpeech === "string" ? meaningRecord.partOfSpeech : "",
          definition: String(definition.definition).slice(0, 500),
          example: typeof definition.example === "string" ? definition.example.slice(0, 300) : "",
        });
        if (definitions.length >= 3) return { phonetic, pronunciations, definitions };
      }
    }
  }
  return { phonetic, pronunciations, definitions };
}

function normalizePhonetic(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/^\/+|\/+$/g, "").slice(0, 80) : "";
}

function safePronunciationAudio(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    const apiHost = new URL(API_BASE_URL).hostname;
    return url.protocol === "https:" && url.hostname === apiHost ? url.href : "";
  } catch {
    return "";
  }
}

function pronunciationAccentFromAudio(audio: string): "US" | "UK" | "" {
  if (/(?:^|[-_/])us(?:[-_.?/]|$)/i.test(audio)) return "US";
  if (/(?:^|[-_/])(?:uk|gb)(?:[-_.?/]|$)/i.test(audio)) return "UK";
  return "";
}
