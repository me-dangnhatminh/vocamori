import type { DictionaryDefinition } from '@vocamori/shared/linguistics';

interface LookupMeaningProps {
  meaning: string;
  language?: string;
  badge: string;
  className?: string;
  badgeClassName?: string;
}

export function LookupMeaning({ meaning, language, badge, className, badgeClassName }: LookupMeaningProps) {
  return (
    <div className={className}>
      <strong lang={language}>{meaning}</strong>
      <span className={badgeClassName}>{badge}</span>
    </div>
  );
}

export function LookupDefinition({ definition, className }: { definition: DictionaryDefinition; className?: string }) {
  return (
    <div className={className}>
      {definition.partOfSpeech && <span>{definition.partOfSpeech}</span>}
      <p>{definition.definition}</p>
    </div>
  );
}
