import { spawn } from 'node:child_process';
import gulp from 'gulp';

type Done = (error?: Error) => void;

function bunTask(name: string, ...args: string[]) {
  const task = (done: Done) => {
    const child = spawn('bun', args, { cwd: import.meta.dirname, stdio: 'inherit' });
    child.once('error', done);
    child.once('exit', (code, signal) => {
      if (code === 0) done();
      else done(new Error(`bun ${args.join(' ')} exited with ${signal ?? `code ${code}`}`));
    });
  };
  return Object.assign(task, { displayName: name });
}

const checkDocs = bunTask('checkDocs', 'run', 'check:docs');
const checkVercel = bunTask('checkVercel', 'run', 'check:vercel');
const typecheck = bunTask('typecheck', 'run', 'typecheck');
const buildExtension = bunTask('buildExtension', 'run', 'build:ext');
const testDocs = bunTask('testDocs', 'test', '--timeout', '15000', 'scripts/docs/tests');
const testDeployment = bunTask('testDeployment', 'test', 'infra/vercel');
const testWorkspace = bunTask('testWorkspace', 'run', '--filter', '@vocamori/*', 'test');
const runBrowserPhase2a = bunTask('runBrowserPhase2a', 'scripts/testing/browser/test-phase-2a-browser.ts');

export const check = gulp.series(checkDocs, checkVercel, typecheck);
export const test = gulp.series(testDocs, testDeployment, buildExtension, testWorkspace);
const testBrowserPhase2a = gulp.series(buildExtension, runBrowserPhase2a);
export { testBrowserPhase2a as 'test:browser:phase2a' };
