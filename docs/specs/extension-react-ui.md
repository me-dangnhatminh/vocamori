# React markup for extension popup and Side Panel

## Goal

Replace the popup and vocabulary Side Panel HTML string templates with JSX rendered by the existing WXT React entrypoints. This is a rendering migration that preserves current behavior and UI contracts.

## Compatibility requirements

- React renders both surfaces through JSX; entrypoints do not import raw HTML or use `dangerouslySetInnerHTML`.
- Keep the existing labels, content, visual classes, element IDs, `data-*` attributes, accessibility attributes, and form defaults so the current controllers and styles continue to work.
- Keep Chrome API calls, storage keys, message types, API contracts, manifest permissions, and output page names unchanged.
- The existing popup and vocabulary controllers continue to initialize after their JSX has mounted. Their imperative DOM updates remain contained within the mounted surface during this migration.
- Keep React dependencies inside `apps/extension`; do not change workspace package boundaries.

## Acceptance criteria

- Both JSX surfaces compile through extension typecheck and WXT build.
- No extension entrypoint imports `*-markup.html?raw` or renders with `dangerouslySetInnerHTML`.
- Existing UI selector and behavior checks target the rendered React markup and continue to cover the current IDs and settings contracts.
- Popup and Side Panel retain the current entrypoint paths, CSS, manifest, and packaging assets.
