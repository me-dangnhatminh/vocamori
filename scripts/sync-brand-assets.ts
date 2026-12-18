// Next serves public/ directly and WXT copies public/ into the offline MV3 bundle.
// Only publish the known SVGs. PNGs have different sizes on the two platforms.
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const assets = resolve(root, 'packages/ui/src/assets');
const logos = ['vocamori-app-icon.svg', 'vocamori-logo-horizontal.svg', 'vocamori-logo-stacked-with-tagline.svg'];

for (const target of ['apps/ext/public', 'apps/web/public/assets']) {
  const directory = resolve(root, target);
  mkdirSync(directory, { recursive: true });
  for (const file of logos) copyFileSync(resolve(assets, file), resolve(directory, file));
}
