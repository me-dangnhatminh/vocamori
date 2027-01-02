'use client';

import { useId, useRef, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { t } from '@vocamori/shared/i18n';
import type { DictionaryDefinition } from '@vocamori/shared/linguistics';
import { DeckSaveControl, type DeckSaveControlProps } from '../vocabulary/DeckSaveControl';
import { LookupDefinition, LookupMeaning } from './LookupDetails';
import { contextParts, nextTab, wordTabLabels } from './card-model';

export interface WordCardProps extends ComponentPropsWithRef<'section'> {
  word: string;
  vi: boolean;
  meaning: string;
  language?: string;
  badge?: string;
  context?: string;
  accent?: string;
  phonetic?: string;
  audio?: { label: string; onListen(): void };
  close: { label: string; onClose(): void };
  actions?: DeckSaveControlProps;
  definitions: readonly DictionaryDefinition[];
  senses?: ReactNode;
  notes?: ReactNode;
  loadingMessage?: string;
  emptyMessage?: string;
  feedback?: ReactNode;
}

export function WordCard({
  word,
  vi,
  meaning,
  language,
  badge,
  context,
  accent,
  phonetic,
  audio,
  close,
  actions,
  definitions,
  senses,
  notes,
  loadingMessage,
  emptyMessage,
  feedback,
  className,
  ...section
}: WordCardProps) {
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const [before, match, after] = contextParts(context || '', word);
  const panels = [
    <>
      {meaning ? (
        <LookupMeaning className="ql-head" meaning={meaning} language={language} badge={badge} />
      ) : (
        emptyMessage && <p>{emptyMessage}</p>
      )}
      {senses}
      {context && (
        <div className="word-context">
          <div>
            {before}
            {match && <mark>{match}</mark>}
            {after}
          </div>
        </div>
      )}
    </>,
    <>
      {definitions.length === 0 && <p>{t(vi ? 'vi' : 'en', 'noDefinitions')}</p>}
      {definitions.map((definition, index) => (
        <LookupDefinition key={index} className="ql-def" definition={definition} />
      ))}
    </>,
  ];
  if (notes) panels.push(<>{notes}</>);
  const labels = wordTabLabels(vi);
  return (
    <section {...section} className={['vm-card vm-word', className].filter(Boolean).join(' ')}>
      <header className="hover-header">
        <div>
          <strong className="hover-word">{word}</strong>
          {(audio || phonetic) && (
            <div className="pronunciation lc-word-phonetic">
              {accent && <span className="accent-chip">{accent}</span>}
              {phonetic && <span className="word-ipa ql-phonetic">{phonetic}</span>}
              {audio && (
                <button
                  type="button"
                  className="listen-button"
                  aria-label={audio.label}
                  title={audio.label}
                  onClick={audio.onListen}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 9h4l5-4v14l-5-4H3zM15 8q4 4 0 8M18 5q7 7 0 14" />
                  </svg>
                </button>
              )}
            </div>
          )}
        </div>
        <div className="hover-actions">
          {actions && (
            <DeckSaveControl
              {...actions}
              className="vm-save"
              icon={
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 21 3.4 12.4C-2 5.5 6.4 0 12 6.5 17.6 0 26 5.5 20.6 12.4Z" />
                </svg>
              }
            />
          )}
          <button type="button" className="close" aria-label={close.label} title={close.label} onClick={close.onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 5l14 14M5 19L19 5" />
            </svg>
          </button>
        </div>
      </header>
      {loadingMessage ? (
        <p role="status">{loadingMessage}</p>
      ) : (
        <>
          <div className="vm-tabs" role="tablist" aria-label={word} ref={tabs}>
            {panels.map((_, index) => (
              <button
                key={index}
                type="button"
                role="tab"
                id={id + '-tab-' + index}
                aria-selected={index === selected}
                className={index === 2 ? 'vm-notes-tab' : undefined}
                aria-controls={id + '-panel-' + index}
                tabIndex={index === selected ? 0 : -1}
                onClick={() => setSelected(index)}
                onKeyDown={(event) => {
                  const next = nextTab(event.key, index, panels.length);
                  if (next === undefined) return;
                  event.preventDefault();
                  setSelected(next);
                  tabs.current?.querySelectorAll('button')[next]?.focus();
                }}
              >
                {labels[index]}
              </button>
            ))}
          </div>
          {panels.map((panel, index) => (
            <div
              key={index}
              className="vm-panel"
              id={id + '-panel-' + index}
              role="tabpanel"
              aria-labelledby={id + '-tab-' + index}
              tabIndex={0}
              hidden={selected !== index}
            >
              {panel}
            </div>
          ))}
        </>
      )}
      {feedback}
      {actions && actions.state !== 'idle' && (
        <div className="vm-save-feedback">
          {actions.saveLabel} · {actions.deck}
        </div>
      )}
    </section>
  );
}
