import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { VoiceSettings } from '@vocamori/learning-ui/voice-settings';
import type { PreferenceSettings } from '@vocamori/shared';
import '@vocamori/ui/styles.css';
import '@vocamori/learning-ui/styles.css';
import './styles.css';
import '../../features/highlighting/highlight.css';
import { mountVocabulary } from './controller';
import { VocabularyMarkup } from './VocabularyMarkup';
import { initialVocabularyFilters } from './filters';

export function Vocabulary() {
  const [filters, setFilters] = useState(initialVocabularyFilters);
  const [voiceSettings, setVoiceSettings] = useState<PreferenceSettings | null>(null);
  const [stage, setStage] = useState<ReactNode>(null);
  const focusPracticeAfterRender = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearchAfterRender = useRef(false);
  const controller = useRef<ReturnType<typeof mountVocabulary>>(null);

  useLayoutEffect(() => {
    const mounted = mountVocabulary({
      onVoiceSettings: setVoiceSettings,
      onFilters: setFilters,
      onStage: (content, focus = false) => {
        focusPracticeAfterRender.current = focus;
        setStage(content);
      },
      requestSearchFocus: () => {
        focusSearchAfterRender.current = true;
      },
    });
    controller.current = mounted;
    return () => {
      controller.current = null;
      focusSearchAfterRender.current = false;
      mounted.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    if (focusSearchAfterRender.current && filters.scope === 'library') {
      focusSearchAfterRender.current = false;
      searchRef.current?.focus();
    }
  }, [filters]);

  // Wait for the new card to be committed before moving keyboard focus.
  useLayoutEffect(() => {
    if (!focusPracticeAfterRender.current) return;
    focusPracticeAfterRender.current = false;
    const panel = document.getElementById('practice-tab');
    if (!panel || panel.hidden) return;
    const target =
      panel.querySelector<HTMLElement>('.inline-form input, .empty-title, .srs-answer') ??
      panel.querySelector<HTMLElement>('.srs-meta');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [stage]);

  return (
    <VocabularyMarkup
      filters={filters}
      stage={stage}
      voiceSettings={
        voiceSettings && (
          <VoiceSettings
            draft={voiceSettings}
            uiLanguage={voiceSettings.uiLanguage ?? 'en'}
            disabled={false}
            onChange={(patch) => controller.current?.saveVoiceSettings(patch)}
          />
        )
      }
      searchRef={searchRef}
      onSearch={(search) => controller.current?.setSearch(search)}
      onScope={(scope) => controller.current?.selectScope(scope)}
    />
  );
}
