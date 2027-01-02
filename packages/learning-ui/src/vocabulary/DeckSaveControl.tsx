'use client';

import type { WordSaveState } from '@vocamori/shared/vocabulary';
import { Button, Select } from '@vocamori/ui';
import type { ReactNode } from 'react';

export interface DeckSaveControlProps {
  decks: readonly string[];
  deck: string;
  deckLabel: string;
  saveLabel: string;
  state: WordSaveState;
  onDeckChange: (deck: string) => void;
  onSave: () => void;
  showDeckLabel?: boolean;
  className?: string;
  selectClassName?: string;
  buttonClassName?: string;
  icon?: ReactNode;
}

export function DeckSaveControl({
  decks,
  deck,
  deckLabel,
  saveLabel,
  state,
  onDeckChange,
  onSave,
  showDeckLabel,
  className,
  selectClassName,
  buttonClassName,
  icon,
}: DeckSaveControlProps) {
  const saved = state === 'saved' || state === 'pending';
  const busy = state === 'saving';
  const select = (
    <Select
      size="sm"
      className={selectClassName}
      aria-label={deckLabel}
      title={deckLabel + ' · ' + deck}
      value={deck}
      options={decks.map((value) => ({ value, label: value }))}
      disabled={busy || saved}
      onChange={(event) => onDeckChange(event.currentTarget.value)}
    />
  );
  return (
    <div className={['lg-deck-save', className].filter(Boolean).join(' ')}>
      {showDeckLabel ? (
        <label>
          {deckLabel}
          {select}
        </label>
      ) : (
        select
      )}
      <Button
        size="sm"
        variant={saved ? 'secondary' : 'primary'}
        className={buttonClassName}
        loading={busy}
        disabled={saved}
        data-saved={saved || undefined}
        title={saveLabel + ' · ' + deck}
        leftIcon={icon}
        onClick={onSave}
      >
        {saveLabel}
      </Button>
    </div>
  );
}
