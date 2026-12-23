import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const settingTypes = {
  framework: 'string',
  commandForIgnoringBuildStep: 'string|null',
  serverlessFunctionRegion: 'string',
  rootDirectory: 'string',
  sourceFilesOutsideRootDirectory: 'boolean',
  enableAffectedProjectsDeployments: 'boolean',
  autoExposeSystemEnvs: 'boolean',
};

type Settings = Record<string, unknown>;
type ProjectConfig = {
  teamId: string;
  name: string;
  projectId?: string;
  git: Record<string, string>;
  settings: Settings;
};
type VercelProject = Settings & {
  id: string;
  name: string;
  accountId: string;
  link?: { type: string; org: string; repo: string; productionBranch?: string };
};

function validate({ teamId, name, projectId, git, settings }: ProjectConfig) {
  if (
    typeof teamId !== 'string' ||
    !/^team_[A-Za-z0-9]+$/.test(teamId) ||
    (projectId !== undefined && !/^prj_[A-Za-z0-9]+$/.test(projectId)) ||
    typeof name !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,99}$/.test(name)
  ) {
    throw new Error('Set the teamId and name of the Vercel project in project.json.');
  }
  for (const key of ['owner', 'repo', 'productionBranch']) {
    if (typeof git?.[key] !== 'string' || !git[key].trim()) throw new Error(`Invalid git.${key}.`);
  }
  if (!settings || Object.keys(settings).length !== Object.keys(settingTypes).length) {
    throw new Error('Set only the project settings supported by this script.');
  }
  for (const [key, type] of Object.entries(settingTypes)) {
    const value = settings[key];
    const valid =
      type === 'string|null'
        ? value === null || (typeof value === 'string' && value !== '')
        : typeof value === type && value !== '';
    if (!valid) throw new Error(`Invalid settings.${key}.`);
  }
}

export function compare(current: Settings, settings: Settings) {
  return Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => {
      const actual =
        settingTypes[key as keyof typeof settingTypes] === 'string|null' ? (current[key] ?? null) : current[key];
      return actual !== value;
    }),
  );
}

export function verifyTarget(current: VercelProject, { teamId, name, projectId, git }: ProjectConfig) {
  const link = current.link;
  if (
    current.name !== name ||
    (projectId && current.id !== projectId) ||
    !/^prj_[A-Za-z0-9]+$/.test(current.id) ||
    current.accountId !== teamId ||
    link?.type !== 'github' ||
    link.org !== git.owner ||
    link.repo !== git.repo
  ) {
    throw new Error('The Vercel project does not match the team and GitHub repository in project.json.');
  }
  // Vercel defaults to main when it exists and no production branch is set.
  if ((link.productionBranch ?? 'main') !== git.productionBranch) {
    throw new Error('Set the production branch in Vercel Environments to the branch in project.json.');
  }
}

async function run() {
  const [mode = '--plan', ...rest] = process.argv.slice(2);
  if (rest.length || !['--plan', '--apply', '--create', '--validate'].includes(mode)) {
    throw new Error('Usage: bun infra/vercel/sync.ts [--plan | --apply | --create | --validate]');
  }
  const desired: ProjectConfig = JSON.parse(await readFile(new URL('project.json', import.meta.url), 'utf8'));
  validate(desired);
  if (mode === '--validate') {
    console.log('Vercel project configuration is valid.');
    return;
  }

  const request = async (method: 'GET' | 'POST' | 'PATCH', path: string, body?: Settings): Promise<VercelProject> => {
    const token = process.env.VERCEL_TOKEN;
    const url = new URL(path, 'https://api.vercel.com');
    url.searchParams.set('teamId', desired.teamId);
    if (!token) {
      // Keep CLI-managed credentials out of this process and project files.
      const result = spawnSync(
        'vercel',
        [
          'api',
          url.pathname,
          '-q',
          `teamId=${desired.teamId}`,
          '--raw',
          '-X',
          method,
          ...(body ? ['--input', '-'] : []),
        ],
        {
          input: body ? JSON.stringify(body) : undefined,
          encoding: 'utf8',
          timeout: 45_000,
        },
      );
      if (result.error || result.status !== 0)
        throw new Error(
          `Vercel CLI ${method} failed. Check vercel whoami, team access and GitHub integration, or set VERCEL_TOKEN.`,
        );
      return JSON.parse(result.stdout);
    }
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Vercel ${method} project failed (HTTP ${response.status}).`);
    return response.json();
  };

  let project = desired.projectId ?? desired.name;
  if (mode === '--create') {
    if (desired.projectId) throw new Error('A Vercel project ID is already pinned. Use --plan.');
    const { framework, rootDirectory, serverlessFunctionRegion, enableAffectedProjectsDeployments } = desired.settings;
    const created = await request('POST', '/v11/projects', {
      name: desired.name,
      framework,
      rootDirectory,
      serverlessFunctionRegion,
      enableAffectedProjectsDeployments,
      gitRepository: { type: 'github', repo: `${desired.git.owner}/${desired.git.repo}` },
    });
    if (!/^prj_[A-Za-z0-9]+$/.test(created.id)) throw new Error('Missing Vercel project ID.');
    project = created.id;
    console.log('Pin the new projectId in project.json:', created.id);
  }
  const current = await request('GET', `/v9/projects/${project}`);
  verifyTarget(current, desired);
  const target = `/v9/projects/${current.id}`;
  const patch = compare(current, desired.settings);
  if (Object.keys(patch).length === 0) {
    console.log('Vercel project settings match project.json.');
    return;
  }
  for (const [key, value] of Object.entries(patch)) {
    console.log(`${key}: ${JSON.stringify(current[key]) ?? '(unset)'} → ${JSON.stringify(value)}`);
  }
  if (mode === '--plan') return;

  await request('PATCH', target, patch);
  const applied = await request('GET', target);
  verifyTarget(applied, desired);
  if (Object.keys(compare(applied, desired.settings)).length !== 0) {
    throw new Error('Vercel returned different settings after the update. Run a plan to see what remains.');
  }
  console.log('Vercel project settings applied and verified.');
}

if (import.meta.main) {
  try {
    await run();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
