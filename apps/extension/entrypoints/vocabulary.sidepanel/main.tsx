import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@lingora/ui/styles.css";
import "../../src/ui/vocabulary.css";
import "../../src/shared/highlight.css";
import { mountVocabulary } from "../../src/ui/vocabulary";
import { VocabularyMarkup } from "../../src/ui/react/VocabularyMarkup";
import { initialVocabularyFilters } from "../../src/ui/vocabulary-filters";

function Vocabulary() {
  const [filters, setFilters] = useState(initialVocabularyFilters);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearchAfterRender = useRef(false);
  const controller = useRef<ReturnType<typeof mountVocabulary>>(null);

  useLayoutEffect(() => {
    const mounted = mountVocabulary({
      onFilters: setFilters,
      requestSearchFocus: () => { focusSearchAfterRender.current = true; },
    });
    controller.current = mounted;
    return () => {
      controller.current = null;
      focusSearchAfterRender.current = false;
      mounted.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    if (focusSearchAfterRender.current && filters.scope === "library") {
      focusSearchAfterRender.current = false;
      searchRef.current?.focus();
    }
  }, [filters]);

  return <VocabularyMarkup
    filters={filters}
    searchRef={searchRef}
    onSearch={search => controller.current?.setSearch(search)}
    onScope={scope => controller.current?.selectScope(scope)}
  />;
}

createRoot(document.getElementById("root")!).render(<Vocabulary />);
