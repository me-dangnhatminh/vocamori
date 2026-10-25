import "@lingora/design-tokens/tokens.css";
import "../src/shared/highlight.css";
import { startWebContent } from "../src/content/web";

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_idle",
  main() {
    startWebContent();
  },
});
