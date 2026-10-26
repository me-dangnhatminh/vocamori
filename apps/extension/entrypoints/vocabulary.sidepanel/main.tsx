import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import "@lingora/design-tokens/tokens.css";
import "../../src/ui/vocabulary.css";
import "../../src/shared/highlight.css";
import { mountVocabulary } from "../../src/ui/vocabulary";
import { VocabularyMarkup } from "../../src/ui/react/VocabularyMarkup";

function Vocabulary() {
  useLayoutEffect(() => { mountVocabulary(); }, []);
  return <VocabularyMarkup />;
}

createRoot(document.getElementById("root")!).render(<Vocabulary />);
