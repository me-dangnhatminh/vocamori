import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import "@lingora/design-tokens/tokens.css";
import "../../src/ui/popup.css";
import { mountPopup } from "../../src/ui/popup";
import { PopupMarkup } from "../../src/ui/react/PopupMarkup";

function Popup() {
  useLayoutEffect(() => { mountPopup(); }, []);
  return <PopupMarkup />;
}

createRoot(document.getElementById("root")!).render(<Popup />);
