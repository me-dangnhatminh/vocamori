import { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@lingora/ui/styles.css";
import "../../src/ui/popup.css";
import { mountPopup } from "../../src/ui/popup";
import { PopupLookupResult, type PopupLookupResultProps } from "../../src/ui/react/PopupLookupResult";
import { PopupMarkup } from "../../src/ui/react/PopupMarkup";

function Popup() {
  const [lookup, setLookup] = useState<PopupLookupResultProps | null>(null);
  useLayoutEffect(() => mountPopup(setLookup), []);
  return <PopupMarkup lookupResult={lookup && <PopupLookupResult {...lookup} />} />;
}

createRoot(document.getElementById("root")!).render(<Popup />);
