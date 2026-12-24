import { defineConfig } from 'wxt';
import { version } from './package.json';
import { resolveExtensionOrigin } from '../../scripts/extension-origin';

const origin = resolveExtensionOrigin(process.env, 'build');

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: {
    minimum_chrome_version: '116',
    name: 'VocaMori — Bilingual captions',
    version: '0.3.0.8',
    version_name: version,
    description: 'Learn with bilingual YouTube captions, selected text translation, and a personal vocabulary shelf.',
    icons: {
      16: 'vocamori-app-icon-16.png',
      32: 'vocamori-app-icon-32.png',
      48: 'vocamori-app-icon-48.png',
      128: 'vocamori-app-icon.png',
    },
    permissions: ['storage', 'tabs', 'sidePanel'],
    host_permissions: ['http://*/*', 'https://*/*', `${origin}/*`],
    action: {
      default_title: 'VocaMori',
      default_icon: { 16: 'vocamori-app-icon-16.png', 32: 'vocamori-app-icon-32.png' },
    },
    web_accessible_resources: [{ resources: ['vocamori-app-icon.png'], matches: ['http://*/*', 'https://*/*'] }],
  },
  vite: () => ({
    define: {
      __VOCAMORI_HYBRID__: JSON.stringify(!process.env.VOCAMORI_DICTIONARY_PROBE),
      __VOCAMORI_API_ORIGIN__: JSON.stringify(origin),
    },
  }),
});
