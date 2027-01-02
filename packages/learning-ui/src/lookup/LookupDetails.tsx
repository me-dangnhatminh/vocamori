import { meaningGroup, type DictionaryDefinition } from '@vocamori/shared/linguistics';

interface LookupMeaningProps {
  meaning: string;
  language?: string;
  badge?: string;
  className?: string;
  badgeClassName?: string;
}

export function LookupMeaning({ meaning, language, badge, className, badgeClassName }: LookupMeaningProps) {
  return (
    <div className={className}>
      <strong lang={language}>{meaning}</strong>
      {badge && <span className={badgeClassName}>{badge}</span>}
    </div>
  );
}

export function LookupDefinition({ definition, className }: { definition: DictionaryDefinition; className?: string }) {
  const pos = meaningGroup(definition.partOfSpeech);
  return (
    <div className={className}>
      <div>
        {definition.partOfSpeech && (
          <span className="vm-sense-label" data-pos={pos}>
            {pos === 'web' ? definition.partOfSpeech : pos + '.'}
          </span>
        )}
        {definition.definition && <p>{definition.definition}</p>}
      </div>
      {definition.example && <small>{definition.example}</small>}
    </div>
  );
}
