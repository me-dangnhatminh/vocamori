import { senseGroups, type DictionarySense } from '@vocamori/shared/linguistics';

import { senseLabel } from './card-model';

export interface SensePickerProps {
  word?: string;
  senses: DictionarySense[];
  selected?: DictionarySense;
  language: string;
  disabled?: boolean;
  onSelect: (sense: DictionarySense) => void;
  moreLabel?: string;
  onMore?: () => void;
}

export function SensePicker({
  word,
  senses,
  selected,
  language,
  disabled,
  onSelect,
  moreLabel,
  onMore,
}: SensePickerProps) {
  return (
    <div className="vm-senses" data-single={senses.length === 1 || undefined}>
      {senseGroups(senses).map(([label, items]) => (
        <div key={label} role="group" aria-label={label} className="vm-sense-group">
          <span className="vm-sense-label" data-pos={items[0]?.group}>
            {senseLabel(word, label, items[0]!)}
          </span>
          <div className="vm-sense-list">
            {items.map((sense) => (
              <button
                type="button"
                className="vm-sense-chip"
                key={`${sense.lemma ?? ''}:${sense.group}:${sense.text}`}
                lang={language}
                title={sense.sources.join(', ')}
                disabled={disabled}
                aria-pressed={selected === sense}
                onClick={() => onSelect(sense)}
              >
                {sense.text}
              </button>
            ))}
          </div>
        </div>
      ))}
      {onMore && (
        <button type="button" className="vm-sense-more" disabled={disabled} onClick={onMore}>
          {moreLabel}
        </button>
      )}
    </div>
  );
}
