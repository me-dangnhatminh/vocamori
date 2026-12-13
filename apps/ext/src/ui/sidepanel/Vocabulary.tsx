import { useLayoutEffect, useRef, useState } from 'react';
import '@lingora/ui/styles.css';
import '@lingora/learning-ui/styles.css';
import './styles.css';
import '../../features/highlighting/highlight.css';
import { mountVocabulary } from './controller';
import { VocabularyMarkup } from './VocabularyMarkup';
import { initialVocabularyFilters } from './filters';

export function Vocabulary() {
  const [filters, setFilters] = useState(initialVocabularyFilters);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearchAfterRender = useRef(false);
  const controller = useRef<ReturnType<typeof mountVocabulary>>(null);

  useLayoutEffect(() => {
    const mounted = mountVocabulary({
      onFilters: setFilters,
      requestSearchFocus: () => {
        focusSearchAfterRender.current = true;
      },
    });
    controller.current = mounted;
    return () => {
      controller.current = null;
      focusSearchAfterRender.current = false;
      mounted.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    if (focusSearchAfterRender.current && filters.scope === 'library') {
      focusSearchAfterRender.current = false;
      searchRef.current?.focus();
    }
  }, [filters]);

  return (
    <VocabularyMarkup
      filters={filters}
      searchRef={searchRef}
      onSearch={(search) => controller.current?.setSearch(search)}
      onScope={(scope) => controller.current?.selectScope(scope)}
    />
  );
}
