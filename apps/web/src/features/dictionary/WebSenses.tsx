import { useEffect, useState, useRef } from 'react';
import { mergeSenses, type DictionarySense } from '@vocamori/shared/linguistics';
import { SensePicker } from '@vocamori/learning-ui/lookup';
import { lookupBilingual, type Options } from './client';

export function WebSenses({
  senses,
  onSelect,
  selected,
  options,
  vi,
  disabled,
  getAccessToken,
}: {
  senses: DictionarySense[];
  onSelect: (sense: DictionarySense) => void;
  selected?: DictionarySense;
  options: Omit<Options, 'token'>;
  vi: boolean;
  disabled?: boolean;
  getAccessToken: () => Promise<string | null>;
}) {
  const [more, setMore] = useState<DictionarySense[]>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  async function supplement() {
    current.current?.abort();
    const controller = (current.current = new AbortController());
    setBusy(true);
    try {
      const token = options.engine === 'siliconflow' ? await getAccessToken() : null;
      const reply = await lookupBilingual({ ...options, mode: 'withTranslation', token }, controller.signal);
      if (controller.signal.aborted) return;
      if (!reply || reply.partial) throw Error();
      setMore(mergeSenses(senses, reply.senses).senses);
      setFailed(false);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const items = more ?? senses;
  return (
    <SensePicker
      word={options.word}
      senses={items}
      selected={items.find(
        (s) => s.group === selected?.group && s.lemma === selected?.lemma && s.text === selected?.text,
      )}
      language={options.targetLanguage}
      disabled={disabled}
      onSelect={onSelect}
      moreLabel={failed ? (vi ? 'Thử lại' : 'Retry') : vi ? 'Xem bản dịch' : 'Show translation'}
      onMore={more || busy ? undefined : supplement}
    />
  );
}
