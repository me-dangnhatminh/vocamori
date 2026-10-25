import "../tokens.css";
import "../web-content.css";
import { startWebContent } from "../src/content/web";

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_idle",
  main() {
    startWebContent();
  },
});
