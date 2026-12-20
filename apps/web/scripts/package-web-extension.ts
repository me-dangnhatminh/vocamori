import { spawnSync } from 'node:child_process';
import { extensionOrigin } from '../../../scripts/extension-origin';

const env = { ...process.env };
const origin = extensionOrigin(env);
if (origin) env.EXTENSION_API_ORIGIN = origin;

const result = spawnSync('bun', ['run', 'package:ext'], {
  cwd: new URL('../../../', import.meta.url),
  env,
  stdio: 'inherit',
});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
