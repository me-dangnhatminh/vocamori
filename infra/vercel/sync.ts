import { readFile } from 'node:fs/promises';

const settingTypes = {
  framework: 'string',
  rootDirectory: 'string',
  sourceFilesOutsideRootDirectory: 'boolean',
  enableAffectedProjectsDeployments: 'boolean',
  autoExposeSystemEnvs: 'boolean',
};

type Settings = Record<string, unknown>;
type ProjectConfig = {
  teamId: string;
  projectId: string;
  git: Record<string, string>;
  settings: Settings;
};
type VercelProject = Settings & {
  id: string;
  accountId: string;
  link?: { type: string; org: string; repo: string; productionBranch?: string };
};

function validate({ teamId, projectId, git, settings }: ProjectConfig) {
  if (
    typeof teamId !== 'string' ||
    !/^team_[A-Za-z0-9]+$/.test(teamId) ||
    typeof projectId !== 'string' ||
    !/^prj_[A-Za-z0-9]+$/.test(projectId)
  ) {
    throw new Error('Set the teamId and projectId of the existing Vercel project in project.json.');
  }
  for (const key of ['owner', 'repo', 'productionBranch']) {
    if (typeof git?.[key] !== 'string' || !git[key].trim()) throw new Error(`Invalid git.${key}.`);
  }
  if (!settings || Object.keys(settings).length !== Object.keys(settingTypes).length) {
    throw new Error('Set only the project settings supported by this script.');
  }
  for (const [key, type] of Object.entries(settingTypes)) {
    if (typeof settings[key] !== type || settings[key] === '') throw new Error(`Invalid settings.${key}.`);
  }
}

function compare(current: Settings, settings: Settings) {
  return Object.fromEntries(Object.entries(settings).filter(([key, value]) => current[key] !== value));
}

function verifyTarget(current: VercelProject, { teamId, projectId, git }: ProjectConfig) {
  const link = current.link;
  if (
    current.id !== projectId ||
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
  if (rest.length || !['--plan', '--apply', '--validate'].includes(mode)) {
    throw new Error('Usage: bun infra/vercel/sync.ts [--plan | --apply | --validate]');
  }
  const desired: ProjectConfig = JSON.parse(await readFile(new URL('project.json', import.meta.url), 'utf8'));
  validate(desired);
  if (mode === '--validate') {
    console.log('Vercel project configuration is valid.');
    return;
  }

  const token = process.env.VERCEL_TOKEN;
  if (!token) throw new Error('Set VERCEL_TOKEN in the environment to access the Vercel project.');
  const url = new URL(`https://api.vercel.com/v9/projects/${desired.projectId}`);
  url.searchParams.set('teamId', desired.teamId);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const request = async (method: 'GET' | 'PATCH', body?: Settings): Promise<VercelProject> => {
    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Vercel ${method} project failed (HTTP ${response.status}).`);
    return response.json();
  };

  const current = await request('GET');
  verifyTarget(current, desired);
  const patch = compare(current, desired.settings);
  if (Object.keys(patch).length === 0) {
    console.log('Vercel project settings match project.json.');
    return;
  }
  for (const [key, value] of Object.entries(patch)) {
    console.log(`${key}: ${JSON.stringify(current[key]) ?? '(unset)'} → ${JSON.stringify(value)}`);
  }
  if (mode !== '--apply') return;

  await request('PATCH', patch);
  const applied = await request('GET');
  verifyTarget(applied, desired);
  if (Object.keys(compare(applied, desired.settings)).length !== 0) {
    throw new Error('Vercel returned different settings after the update. Run a plan to see what remains.');
  }
  console.log('Vercel project settings applied and verified.');
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
