import '../src/features/highlighting/highlight.css';
import undoCss from '@vocamori/learning-ui/undo.css?inline';
import { startWebContent } from '../src/content/web';
import { startAuthBridge } from '../src/features/auth/bridge';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  main(ctx) {
    startAuthBridge((cleanup) => ctx.onInvalidated(cleanup));
    startWebContent({ undoCss, onDispose: (cleanup) => ctx.onInvalidated(cleanup) });
  },
});
