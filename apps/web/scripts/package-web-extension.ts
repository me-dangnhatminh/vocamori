import { spawnSync } from 'node:child_process';

const env = { ...process.env };
if (env.VERCEL_ENV === 'production' && !env.EXTENSION_API_ORIGIN) {
  if (!env.VERCEL_PROJECT_PRODUCTION_URL) {
    console.error('Set EXTENSION_API_ORIGIN or enable Vercel System Environment Variables for the production build.');
    process.exit(1);
  }
  env.EXTENSION_API_ORIGIN = `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
}

const result = spawnSync('bun', ['run', 'package:ext'], {
  cwd: new URL('../../../', import.meta.url),
  env,
  stdio: 'inherit',
});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
