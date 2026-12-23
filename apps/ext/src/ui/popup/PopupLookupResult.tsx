import { SensePicker, type SensePickerProps, LookupDefinition, LookupMeaning } from '@vocamori/learning-ui/lookup';
import { DeckSaveControl, type DeckSaveControlProps } from '@vocamori/learning-ui/vocabulary';
import type { DictionaryDefinition } from '@vocamori/shared/linguistics';

import { lucideIcon } from '../icons';

export interface PopupLookupResultProps {
  picker?: SensePickerProps;
  meaning: string;
  language?: string;
  engineLabel: string;
  phonetic?: string;
  definitions: readonly DictionaryDefinition[];
  audio?: { label: string; onListen(): void };
  actions?: DeckSaveControlProps;
  editor?: {
    editing: boolean;
    meaning: string;
    example: string;
    editLabel: string;
    meaningLabel: string;
    exampleLabel: string;
    cancelLabel: string;
    onToggle(): void;
    onInput(field: 'meaning' | 'example', value: string): void;
  };
}

export function PopupLookupResult({
  meaning,
  language,
  engineLabel,
  phonetic,
  definitions,
  audio,
  actions,
  editor,
  picker,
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
      {picker && <SensePicker {...picker} />}
      {editor && (
        <>
          {editor.example && !editor.editing && <p className="ql-example">“{editor.example}”</p>}
          {actions?.state === 'idle' && (
            <button type="button" className="ql-edit" aria-expanded={editor.editing} onClick={editor.onToggle}>
              {editor.editing ? editor.cancelLabel : editor.editLabel}
            </button>
          )}
          {editor.editing && (
            <div className="ql-editor">
              <label>
                {editor.meaningLabel}
                <textarea
                  autoFocus
                  required
                  rows={2}
                  maxLength={500}
                  disabled={actions?.state !== 'idle'}
                  value={editor.meaning}
                  onChange={(event) => editor.onInput('meaning', event.currentTarget.value)}
                />
              </label>
              <label>
                {editor.exampleLabel}
                <textarea
                  rows={2}
                  maxLength={2000}
                  disabled={actions?.state !== 'idle'}
                  value={editor.example}
                  onChange={(event) => editor.onInput('example', event.currentTarget.value)}
                />
              </label>
            </div>
          )}
        </>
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
