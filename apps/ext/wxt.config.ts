import { defineConfig } from 'wxt';
import { version } from './package.json';

const origin = (
  process.env.EXTENSION_API_ORIGIN ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
).replace(/\/$/, '');
const parsed = new URL(origin);
if (
  !['https:', 'http:'].includes(parsed.protocol) ||
  parsed.username ||
  parsed.password ||
  parsed.pathname !== '/' ||
  parsed.search ||
  parsed.hash ||
  (parsed.protocol === 'http:' && parsed.host !== 'localhost:3000')
) {
  throw new Error('EXTENSION_API_ORIGIN must be an HTTPS origin or http://localhost:3000');
}
if (process.env.VERCEL && origin === 'http://localhost:3000') {
  throw new Error('Vercel builds require EXTENSION_API_ORIGIN or VERCEL_URL');
}

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: {
    minimum_chrome_version: '116',
    name: 'VocaMori — Bilingual captions',
    version: '0.3.0.4',
    version_name: version,
    description: 'Learn with bilingual YouTube captions, selected text translation, and a personal vocabulary shelf.',
    icons: {
      16: 'vocamori-app-icon-16.png',
      32: 'vocamori-app-icon-32.png',
      48: 'vocamori-app-icon-48.png',
      128: 'vocamori-app-icon.png',
    },
    permissions: ['storage', 'tabs', 'sidePanel'],
    host_permissions: [
      'http://*/*',
      'https://*/*',
      ...(parsed.host === 'localhost:3000' ? ['http://localhost:3000/*'] : [`${origin}/*`]),
    ],
    action: {
      default_title: 'VocaMori',
      default_icon: { 16: 'vocamori-app-icon-16.png', 32: 'vocamori-app-icon-32.png' },
    },
    web_accessible_resources: [{ resources: ['vocamori-app-icon.png'], matches: ['http://*/*', 'https://*/*'] }],
  },
  vite: () => ({
    define: { __VOCAMORI_API_ORIGIN__: JSON.stringify(origin) },
  }),
});
