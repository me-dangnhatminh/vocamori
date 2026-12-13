import { spawnSync } from 'node:child_process';

const network = 'lingora-supabase-local';
const inspect = spawnSync('docker', ['network', 'inspect', network], { encoding: 'utf8' });

if (inspect.status === 0) {
  let options: Record<string, unknown>;
  try {
    options = JSON.parse(inspect.stdout)[0]?.Options || {};
  } catch {
    options = {};
  }
  if (options['com.docker.network.bridge.host_binding_ipv4'] !== '127.0.0.1') {
    console.error(`Docker network ${network} exists without the required localhost-only binding.`);
    process.exit(1);
  }
} else {
  const create = spawnSync(
    'docker',
    [
      'network',
      'create',
      '--driver',
      'bridge',
      '--opt',
      'com.docker.network.bridge.host_binding_ipv4=127.0.0.1',
      network,
    ],
    { stdio: 'inherit' },
  );
  if (create.status !== 0) process.exit(create.status || 1);
}

const start = spawnSync('bun', ['run', '--bun', 'supabase', 'start', '--network-id', network], { stdio: 'inherit' });
if (start.error) {
  console.error(start.error.message);
  process.exit(1);
}
process.exit(start.status ?? 1);
