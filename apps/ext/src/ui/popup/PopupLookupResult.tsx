import { LookupDefinition, LookupMeaning } from '@vocamori/learning-ui/lookup';
import { DeckSaveControl, type DeckSaveControlProps } from '@vocamori/learning-ui/vocabulary';
import type { DictionaryDefinition } from '@vocamori/shared/linguistics';

import { lucideIcon } from '../icons';

export interface PopupLookupResultProps {
  meaning: string;
  language?: string;
  engineLabel: string;
  phonetic?: string;
  definitions: readonly DictionaryDefinition[];
  audio?: { label: string; onListen(): void };
  actions?: DeckSaveControlProps;
}

export function PopupLookupResult({
  meaning,
  language,
  engineLabel,
  phonetic,
  definitions,
  audio,
  actions,
}: PopupLookupResultProps) {
  return (
    <>
      <LookupMeaning
        meaning={meaning}
        language={language}
        badge={engineLabel}
        className="ql-head"
        badgeClassName="plan-badge"
      />
      {(audio || phonetic) && (
        <div className="ql-sound">
          {audio && (
            <button type="button" className="listen-button" onClick={audio.onListen}>
              <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: lucideIcon('volume2') }} />
              {audio.label}
            </button>
          )}
          {phonetic && <small className="ql-phonetic">{phonetic}</small>}
        </div>
      )}
      {actions && (
        <DeckSaveControl
          {...actions}
          className="quick-lookup-fields"
          selectClassName="ql-deck-select"
          buttonClassName="ql-save-btn"
        />
      )}
      {definitions.map((definition, index) => (
        <LookupDefinition key={index} definition={definition} className="ql-def" />
      ))}
    </>
  );
}
