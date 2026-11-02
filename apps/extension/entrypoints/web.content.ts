import "@lingora/ui/tokens.css";
import "../src/shared/highlight.css";
import { startWebContent } from "../src/content/web";
import { startAuthBridge } from "../src/content/auth-bridge";

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_idle",
  main() {
    startAuthBridge();
    startWebContent();
  },
});
