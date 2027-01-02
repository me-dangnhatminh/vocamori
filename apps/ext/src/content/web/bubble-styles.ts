import cardStyles from '@vocamori/learning-ui/card.css?inline';
import passageStyles from './passage.css?inline';
import readingStyles from './reading.css?inline';
import tokens from '@vocamori/ui/tokens.css?inline';

const darkBubbleTokens = `
  color-scheme:dark;
  --color-bg-surface:var(--color-study-surface);
  --color-bg-raised:var(--color-study-raised);
  --color-bg-subtle:var(--color-study-raised);
  --color-bg-hover:var(--color-study-hover);
  --color-text-primary:var(--color-study-text);
  --color-text-secondary:var(--color-study-secondary);
  --color-text-muted:var(--color-study-muted);
  --color-border-default:var(--color-study-line);
  --color-border-subtle:var(--color-study-line);
  --color-action-primary:var(--color-study-accent);
  --color-action-on-primary:var(--color-study-on-accent);
  --color-accent:var(--color-study-accent);
  --color-accent-soft:var(--color-study-accent-soft);
  --color-accent-border:var(--color-study-line-strong);
  --color-danger:var(--primitive-danger-dark);
  --color-danger-soft:color-mix(in srgb,var(--primitive-danger-dark) 16%,transparent);
  --color-focus:var(--color-study-accent);
`;

export const SELECTION_TRIGGER_SIZE = 36;

// The tokens and rules live inside the bubble's Shadow DOM.
export const WEB_BUBBLE_STYLES = `${tokens}
:host{
  all:initial;
  color-scheme:light;
  --color-bg-raised:var(--color-study-light-raised);
  --color-bg-subtle:var(--color-study-light-page);
  --color-bg-hover:var(--color-study-light-workspace);
  --color-border-subtle:var(--color-border-default);
  --color-accent:var(--color-action-primary);
  --color-accent-soft:var(--color-bg-accent-soft);
  --color-accent-border:var(--color-border-strong);
  --font-fallback:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif
}
:host([data-theme="dark"]){${darkBubbleTokens}}
@media(prefers-color-scheme:dark){:host([data-theme="system"]){${darkBubbleTokens}}}
.selection-trigger{position:fixed;display:none;place-items:center;pointer-events:auto;width:${SELECTION_TRIGGER_SIZE}px;height:${SELECTION_TRIGGER_SIZE}px;padding:0;appearance:none;border:0;background:transparent;box-shadow:none;cursor:pointer;z-index:1}
.selection-trigger.open{display:grid}
.selection-trigger img{display:block;width:25px;height:25px;object-fit:contain;border-radius:6px}
${cardStyles}
${readingStyles}
${passageStyles}`;
