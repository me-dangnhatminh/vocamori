import "@lingora/design-tokens/tokens.css";
import "../static/web-content.css";
import { startWebContent } from "../src/content/web";

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_idle",
  main() {
    startWebContent();
  },
});
