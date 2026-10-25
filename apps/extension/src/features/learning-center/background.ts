import { apiRequest } from "../../shared/api";
import type { DataRecord } from "../../shared/types";

const YOUTUBE_WATCH = /^https:\/\/www\.youtube\.com\/watch(?:\?|$)/;

export async function saveCaptionSentence(
  message: DataRecord,
  sender: { tab?: { url?: string } },
): Promise<DataRecord> {
  const sourceUrl = sender.tab?.url || "";
  const sourceText = typeof message.sourceText === "string" ? message.sourceText.trim().normalize("NFC") : "";
  const translatedText = typeof message.translatedText === "string" ? message.translatedText.trim().normalize("NFC") : "";
  const sourceLanguage = message.sourceLanguage;
  const targetLanguage = message.targetLanguage;
  const timestampMs = message.timestampMs;
  if (!YOUTUBE_WATCH.test(sourceUrl) || !sourceText || sourceText.length > 2000 ||
      translatedText.length > 2000 || typeof sourceLanguage !== "string" ||
      typeof targetLanguage !== "string" || !/^[a-z]{2}$/.test(sourceLanguage) ||
      !/^[a-z]{2}$/.test(targetLanguage) ||
      typeof timestampMs !== "number" || !Number.isInteger(timestampMs) ||
      timestampMs < 0 || timestampMs > 864000000) {
    throw new Error("Invalid caption sentence");
  }
  return apiRequest("/api/sentences", {
    method: "POST",
    body: JSON.stringify({ sourceText, translatedText, sourceLanguage, targetLanguage,
      sourceUrl, timestampMs, clientMutationId: crypto.randomUUID() }),
  }, true);
}
