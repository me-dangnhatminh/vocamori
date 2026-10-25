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
  lemma?: string;
  synonyms?: string[];
}

function deriveLemmaCandidates(word: string): string[] {
  const lower = word.toLowerCase();
  const list = new Set<string>([word, lower]);
  if (lower.length > 4) {
    if (lower.endsWith("ies")) list.add(lower.slice(0, -3) + "y");
    if (lower.endsWith("ves")) {
      list.add(lower.slice(0, -3) + "f");
      list.add(lower.slice(0, -3) + "fe");
    }
    if (lower.endsWith("ing") && lower.length > 5) {
      const stem = lower.slice(0, -3);
      list.add(stem);
      list.add(stem + "e");
      if (/(.)\1$/.test(stem)) list.add(stem.slice(0, -1));
    }
    if (lower.endsWith("ed") && lower.length > 4) {
      const stem = lower.slice(0, -2);
      list.add(stem);
      list.add(lower.slice(0, -1));
      if (/(.)\1$/.test(stem)) list.add(stem.slice(0, -1));
    }
    if (lower.endsWith("ly") && lower.length > 4) {
      list.add(lower.slice(0, -2));
      if (lower.endsWith("ily")) list.add(lower.slice(0, -3) + "y");
    }
    if (lower.endsWith("es")) list.add(lower.slice(0, -2));
    if (lower.endsWith("s") && !lower.endsWith("ss")) list.add(lower.slice(0, -1));
  }
  return [...list].filter(Boolean);
}

async function fetchDirectDictionaryApi(word: string): Promise<DataRecord | null> {
  if (typeof fetch !== "function") return null;
  for (const candidate of deriveLemmaCandidates(word)) {
    try {
      const response = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(candidate)}`,
      );
      if (!response.ok) continue;
      const payload = await response.json();
      if (Array.isArray(payload) && payload[0] && typeof payload[0] === "object") {
        return { ...(payload[0] as DataRecord), lemma: candidate };
      }
    } catch {
      // Fall through
    }
  }
  return null;
}

export async function fetchDictionaryEntry(word: string): Promise<DictionaryResult | null> {
  let entryRecord: DataRecord | null = null;
  try {
    const result = await apiRequest<DataRecord>("/api/dictionary", {
      method: "POST",
      body: JSON.stringify({ word }),
    });
    if (result.entry && typeof result.entry === "object") {
      entryRecord = result.entry as DataRecord;
    }
  } catch (error) {
    entryRecord = await fetchDirectDictionaryApi(word);
    if (!entryRecord) throw error;
  }

  const data = entryRecord ? [entryRecord] : [];
  if (!data.length) return null;
  let phonetic = "";
  let lemma = "";
  const pronunciations: Record<string, Pronunciation> = {};
  const definitions: DictionaryDefinition[] = [];
  const synonymSet = new Set<string>();

  for (const entry of data) {
    if (!lemma && typeof entry.lemma === "string") lemma = entry.lemma;
    if (!lemma && typeof entry.word === "string") lemma = entry.word;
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
      if (Array.isArray(meaningRecord.synonyms)) {
        for (const syn of meaningRecord.synonyms) {
          if (typeof syn === "string" && syn.trim() && synonymSet.size < 6) {
            synonymSet.add(syn.trim());
          }
        }
      }
      for (const item of Array.isArray(meaningRecord.definitions) ? meaningRecord.definitions : []) {
        if (!item || typeof item !== "object") continue;
        const definition = item as DataRecord;
        if (!definition.definition) continue;
        if (Array.isArray(definition.synonyms)) {
          for (const syn of definition.synonyms) {
            if (typeof syn === "string" && syn.trim() && synonymSet.size < 6) {
              synonymSet.add(syn.trim());
            }
          }
        }
        if (definitions.length < 3) {
          definitions.push({
            partOfSpeech: typeof meaningRecord.partOfSpeech === "string" ? meaningRecord.partOfSpeech : "",
            definition: String(definition.definition).slice(0, 500),
            example: typeof definition.example === "string" ? definition.example.slice(0, 300) : "",
          });
        }
      }
    }
  }
  return {
    phonetic,
    pronunciations,
    definitions,
    ...(lemma ? { lemma } : {}),
    ...(synonymSet.size ? { synonyms: [...synonymSet] } : {}),
  };
}

function normalizePhonetic(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/^\/+|\/+$/g, "").slice(0, 80) : "";
}

function safePronunciationAudio(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    const apiHost = new URL(API_BASE_URL).hostname;
    const allowedHosts = new Set([apiHost, "api.dictionaryapi.dev", "ssl.gstatic.com"]);
    return url.protocol === "https:" && allowedHosts.has(url.hostname) ? url.href : "";
  } catch {
    return "";
  }
}

function pronunciationAccentFromAudio(audio: string): "US" | "UK" | "" {
  if (/(?:^|[-_/])us(?:[-_.?/]|$)/i.test(audio)) return "US";
  if (/(?:^|[-_/])(?:uk|gb)(?:[-_.?/]|$)/i.test(audio)) return "UK";
  return "";
}
