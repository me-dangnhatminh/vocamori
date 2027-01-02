import { SensePicker, type SensePickerProps, WordCard, type WordCardProps } from '@vocamori/learning-ui/lookup';

export interface PopupLookupResultProps extends Pick<
  WordCardProps,
  'word' | 'vi' | 'close' | 'accent' | 'meaning' | 'language' | 'phonetic' | 'definitions' | 'audio' | 'actions'
> {
  picker?: SensePickerProps;
  engineLabel: string;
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

export function PopupLookupResult({ editor, picker, actions, engineLabel, ...card }: PopupLookupResultProps) {
  return (
    <WordCard
      key={card.word}
      {...card}
      badge={engineLabel}
      context={editor?.example}
      senses={
        picker && (
          <SensePicker
            {...picker}
            word={card.word}
            selected={picker.selected?.text === card.meaning ? picker.selected : undefined}
          />
        )
      }
      actions={actions && { ...actions, selectClassName: 'ql-deck-select', buttonClassName: 'ql-save-btn' }}
      notes={
        editor && (
          <>
            {!editor.editing && (
              <>
                <strong>{editor.meaning}</strong>
                {editor.example && <p>{editor.example}</p>}
              </>
            )}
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
        )
      }
    />
  );
}
