import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import "@lingora/design-tokens/tokens.css";
import "../../src/ui/vocabulary.css";
import "../../src/shared/highlight.css";
import markup from "../../src/ui/vocabulary-markup.html?raw";
import { mountVocabulary } from "../../src/ui/vocabulary";

function Vocabulary() {
  useLayoutEffect(() => { mountVocabulary(); }, []);
  return <div dangerouslySetInnerHTML={{ __html: markup }} />;
}

createRoot(document.getElementById("root")!).render(<Vocabulary />);
