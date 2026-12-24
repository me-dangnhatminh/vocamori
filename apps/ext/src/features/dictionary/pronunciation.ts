import { playSpeech } from '@vocamori/learning-ui/speech';
import { selectPronunciation, type DictionaryResult, type PreferenceSettings } from '@vocamori/shared';

export type SpeechSettings = Pick<PreferenceSettings, 'pronunciationAccent' | 'voiceEngine' | 'speechRate'>;

/** Use only audio already available for the word. Saved items need no new lookup. */
export function speakPronunciation(
  text: string,
  result: Partial<Pick<DictionaryResult, 'pronunciations'>> | null | undefined,
  language: string,
  { pronunciationAccent, voiceEngine, speechRate }: SpeechSettings,
  callbacks: { onError: () => void; onEnd?: () => void; isCurrent?: () => boolean },
) {
  return playSpeech({
    text,
    language,
    pronunciationAccent,
    voiceEngine,
    speechRate,
    audioUrl: language === 'en' ? selectPronunciation(result?.pronunciations, pronunciationAccent)?.audio : undefined,
    ...callbacks,
  });
}
