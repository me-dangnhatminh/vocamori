import { Button, Select } from "@lingora/ui";

export interface PopupLookupResultProps {
  meaning: string;
  language?: string;
  engineLabel: string;
  phonetic?: string;
  definitions: readonly string[];
  actions?: {
    decks: readonly string[];
    deck: string;
    deckLabel: string;
    saveLabel: string;
    saving: boolean;
    saved: boolean;
    onDeckChange: (deck: string) => void;
    onSave: () => void;
  };
}

export function PopupLookupResult({ meaning, language, engineLabel, phonetic, definitions, actions }: PopupLookupResultProps) {
  return <>
    <div className="ql-head">
      <strong lang={language}>{meaning}</strong>
      <span className="plan-badge">{engineLabel}</span>
    </div>
    {phonetic && <small className="ql-phonetic">{phonetic}</small>}
    {definitions.map((definition, index) => <p key={index} className="ql-def">{definition}</p>)}
    {actions && <div className="quick-lookup-fields">
      <Select
        size="sm"
        className="ql-deck-select"
        aria-label={actions.deckLabel}
        value={actions.deck}
        options={actions.decks.map(deck => ({ value: deck, label: deck }))}
        disabled={actions.saving || actions.saved}
        onChange={event => actions.onDeckChange(event.currentTarget.value)}
      />
      <Button
        size="sm"
        variant={actions.saved ? "secondary" : "primary"}
        className="ql-save-btn"
        loading={actions.saving}
        disabled={actions.saved}
        data-saved={actions.saved || undefined}
        onClick={actions.onSave}
      >
        {actions.saveLabel}
      </Button>
    </div>}
  </>;
}
