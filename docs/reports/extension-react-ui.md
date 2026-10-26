# React UI for the extension popup and Side Panel

Spec: [`extension-react-ui.md`](../specs/extension-react-ui.md)

## Result

Implemented on 2026-10-26. The popup and vocabulary Side Panel now render from JSX components under `apps/extension/src/ui/react/`. Their existing controllers still initialize after React mounts, preserving current selectors, storage, messages, and Chrome API behavior. Removed the two raw HTML templates and updated UI checks to render the React components.

## Verification

- `pnpm --filter @lingora/extension typecheck` — passed.
- `pnpm build:ext` — passed; WXT produced both popup and vocabulary pages with React chunks.
- `node tests/highlight-style.test.cjs` — passed against rendered React markup.
- `node tests/extension.test.cjs` — 21 of 23 checks passed, including the UI selector checks. The two packaging checks could not spawn `python3` from the Node test process (`spawnSync python3 EPERM`) in this environment.

Chrome visual and interaction checks were not run. The migration keeps the existing controller and CSS; browser behavior beyond the build and source checks remains unverified.
