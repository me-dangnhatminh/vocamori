import { startYoutubeContent } from "../src/content/youtube";

export default defineContentScript({
  matches: ["https://www.youtube.com/*"],
  runAt: "document_idle",
  main() {
    startYoutubeContent();
  },
});
