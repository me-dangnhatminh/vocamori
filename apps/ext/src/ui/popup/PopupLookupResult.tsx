import { LookupDefinition, LookupMeaning } from '@lingora/learning-ui/lookup';
import { DeckSaveControl, type DeckSaveControlProps } from '@lingora/learning-ui/vocabulary';
import type { DictionaryDefinition } from '@lingora/shared/linguistics';

export interface PopupLookupResultProps {
  meaning: string;
  language?: string;
  engineLabel: string;
  phonetic?: string;
  definitions: readonly DictionaryDefinition[];
  actions?: DeckSaveControlProps;
}

export function PopupLookupResult({
  meaning,
  language,
  engineLabel,
  phonetic,
  definitions,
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
      {phonetic && <small className="ql-phonetic">{phonetic}</small>}
      {definitions.map((definition, index) => (
        <LookupDefinition key={index} definition={definition} className="ql-def" />
      ))}
      {actions && (
        <DeckSaveControl
          {...actions}
          className="quick-lookup-fields"
          selectClassName="ql-deck-select"
          buttonClassName="ql-save-btn"
        />
      )}
    </>
  );
}
