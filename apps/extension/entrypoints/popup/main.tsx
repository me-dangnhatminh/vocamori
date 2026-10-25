import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import "@lingora/design-tokens/tokens.css";
import "../../static/popup.css";
import markup from "../../src/ui/popup-markup.html?raw";
import { mountPopup } from "../../src/ui/popup";

function Popup() {
  useLayoutEffect(() => { mountPopup(); }, []);
  return <div dangerouslySetInnerHTML={{ __html: markup }} />;
}

createRoot(document.getElementById("root")!).render(<Popup />);
