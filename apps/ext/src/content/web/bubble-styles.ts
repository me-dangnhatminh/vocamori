import tokens from '@lingora/ui/tokens.css?inline';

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
  --bubble-on-primary:var(--color-study-on-accent);
  --color-accent:var(--color-study-accent);
  --color-accent-soft:var(--color-study-accent-soft);
  --color-accent-border:var(--color-study-line-strong);
  --color-danger:var(--primitive-danger-dark);
  --color-danger-soft:color-mix(in srgb,var(--primitive-danger-dark) 16%,transparent);
  --color-focus:var(--color-study-accent);
`;

// The tokens and rules live inside the bubble's Shadow DOM.
export const WEB_BUBBLE_STYLES = `${tokens}
:host{
  all:initial;
  color-scheme:light;
  --color-bg-raised:var(--color-study-light-raised);
  --color-bg-subtle:var(--color-study-light-page);
  --color-bg-hover:var(--color-study-light-workspace);
  --color-border-subtle:var(--color-border-default);
  --color-action-primary:var(--color-legacy-blue);
  --bubble-on-primary:var(--primitive-white);
  --color-accent:var(--color-study-light-accent);
  --color-accent-soft:var(--color-study-light-accent-soft);
  --color-accent-border:var(--color-border-strong);
  --font-fallback:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif
}
:host([data-theme="dark"]){${darkBubbleTokens}}
@media(prefers-color-scheme:dark){:host([data-theme="system"]){${darkBubbleTokens}}}
.bubble{position:fixed;display:none;pointer-events:auto;width:min(340px,calc(100vw - 24px));max-height:min(420px,65vh);overflow:auto;padding:14px 16px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:var(--radius-control,14px);box-shadow:var(--shadow-menu,0 12px 32px rgb(0 0 0 / 14%));font:13px/1.45 var(--font-fallback);text-align:left}
.bubble.open{display:block}
.selection-trigger{position:fixed;display:none;place-items:center;pointer-events:auto;width:34px;height:34px;padding:4px;border:1px solid var(--color-border-default);border-radius:10px;background:var(--color-bg-surface);box-shadow:0 3px 12px rgb(0 0 0 / 14%);cursor:pointer;z-index:1}
.selection-trigger.open{display:grid}
.selection-trigger img{display:block;width:25px;height:25px;object-fit:contain}
.bubble.long{box-sizing:border-box;width:min(680px,calc(100vw - 24px));max-height:min(560px,80vh);padding:0;background:var(--color-bg-surface);border-color:var(--color-border-default);border-radius:20px;box-shadow:0 12px 34px rgb(0 0 0 / 14%);font:15px/1.6 var(--font-fallback)}
.long-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:12px;padding:10px 14px;background:var(--color-bg-subtle);border-bottom:1px solid var(--color-border-subtle)}
.long-brand{display:flex;align-items:center;gap:8px;flex:1;padding:0;border:0;background:transparent;color:var(--color-text-secondary);font:600 15px var(--font-fallback);text-align:left;cursor:pointer}
.long-mark{display:block;width:24px;height:24px;object-fit:contain;flex:none}
.long-tools{display:flex;align-items:center;gap:6px}
.long-tool{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--color-text-muted);font-size:16px;cursor:pointer}
.long-tool:hover{background:var(--color-bg-hover)}
.long-tabs{display:flex;gap:6px;padding:8px 20px 0;background:var(--color-bg-subtle);border-bottom:1px solid var(--color-border-subtle)}
.long-tab{border:0;border-bottom:2px solid transparent;background:transparent;color:var(--color-text-muted);padding:6px 10px;font:600 12px var(--font-fallback);cursor:pointer}
.long-tab.active{color:var(--color-accent);border-bottom-color:var(--color-accent)}
.long-content{padding:14px 22px 20px}
.long-source{margin:0 0 10px;color:var(--color-text-secondary);font-size:15px;line-height:1.65;overflow-wrap:anywhere}
.long-translation{margin:0;color:var(--color-text-primary);font-size:16.5px;font-weight:650;line-height:1.65;overflow-wrap:anywhere}
.long-status{margin:0;color:var(--color-text-muted);font-size:13px}
.long-meta-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--color-border-subtle);font-size:11.5px;color:var(--color-text-muted)}
.engine-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:var(--radius-pill);background:var(--color-accent-soft);color:var(--color-accent);font-weight:700;font-size:11px;text-transform:uppercase}
.analysis-box{margin-top:12px;padding:12px;border-radius:12px;background:var(--color-bg-raised);border:1px solid var(--color-border-subtle)}
.analysis-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:12px;font-weight:700;color:var(--color-text-secondary)}
.term-chips{display:flex;flex-wrap:wrap;gap:6px}
.term-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:8px;border:1px solid var(--color-accent-border);background:var(--color-bg-surface);color:var(--color-text-primary);font-size:12px;cursor:pointer}
.term-chip:hover{border-color:var(--color-accent);background:var(--color-accent-soft)}
.hover-tip{position:fixed;display:none;pointer-events:auto;width:min(388px,calc(100vw - 24px));max-height:min(420px,70vh);overflow:auto;padding:20px 24px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:20px;box-shadow:0 12px 32px rgb(0 0 0 / 14%);font:14px/1.45 var(--font-fallback);text-align:left}
.hover-tip.open{display:block}
.hover-header{display:flex;align-items:center;gap:10px}
.hover-word{font-size:23px;font-weight:600;letter-spacing:-.03em;flex:1;overflow-wrap:anywhere}
.hover-actions,.word-state-actions{display:flex;align-items:center;gap:10px}
.known-status,.saved-word-button{position:relative;border:0;background:transparent;color:var(--color-text-muted);font:22px/1 var(--font-fallback);padding:3px;cursor:pointer;border-radius:6px}
.known-status.active{color:var(--color-text-muted);background:var(--color-bg-hover)}
.saved-word-button.active{color:var(--color-danger)}
.known-status:hover,.saved-word-button:hover{background:var(--color-bg-hover)}
.query-count{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:14px;background:var(--color-accent-soft);color:var(--color-action-primary);font-size:12px;font-weight:600}
.lookup-footer{display:flex;align-items:center;justify-content:space-between;margin-top:13px}
.pronunciation{display:flex;align-items:center;gap:8px;color:var(--color-text-muted);font-size:13px;margin:11px 0 20px}
.pronunciation button{border:0;background:none;color:var(--color-text-muted);padding:2px;cursor:pointer;font-size:15px}
.accent-chip{border:0;border-radius:5px;background:var(--color-bg-hover);color:var(--color-text-muted);padding:3px 6px;font:10px var(--font-fallback);cursor:pointer}
.accent-chip.static{cursor:default}
.hover-translation{color:var(--color-text-primary);font-size:16px;margin:0 0 13px}
.hover-sense{display:grid;grid-template-columns:50px 1fr;gap:9px;margin:8px 0}
.hover-pos{display:inline-flex;align-items:center;justify-content:center;align-self:start;padding:3px 7px;border-radius:6px;background:var(--color-accent-soft);color:var(--color-action-primary);font-size:12px;font-weight:700}
.hover-definition{font-size:14px}
.hover-source{color:var(--color-text-muted);font-size:10px;margin-top:13px}
.hover-error{color:var(--color-text-muted);font-size:12px}
.head{display:flex;align-items:center;gap:8px}
.head strong{font-size:17px;overflow-wrap:anywhere;flex:1}
.translate-logo{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;color:var(--color-text-primary);font:600 13px var(--font-fallback);cursor:pointer;padding:4px;white-space:nowrap}
.translate-logo img{width:18px;height:18px;object-fit:contain}
.close{border:0;background:transparent;color:var(--color-text-muted);font-size:18px;cursor:pointer}
.translation{margin:6px 0;color:var(--color-action-primary);font-size:16px}
.phonetic,.part,.source,.error{color:var(--color-text-muted);font-size:11px}
.definition{margin:7px 0 0}
.example{color:var(--color-text-muted);font-size:12px;margin:3px 0 0}
.source{display:block;margin-top:8px}
.actions{display:flex;justify-content:flex-end;margin-top:11px}
.actions button{border:1px solid var(--color-action-primary);background:var(--color-action-primary);color:var(--bubble-on-primary);padding:7px 11px;border-radius:6px;cursor:pointer;font:600 12px var(--font-fallback)}
.actions button:disabled{opacity:.65}
.bubble.word-card{width:min(388px,calc(100vw - 24px));max-height:min(420px,70vh);overflow:auto;padding:20px 24px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:20px;box-shadow:0 12px 32px rgb(0 0 0 / 14%);font:14px/1.45 var(--font-fallback)}
.word-card .close{font-size:20px;padding:0 3px;color:var(--color-text-muted)}
.word-context{margin:12px 0 0;padding-top:10px;border-top:1px solid var(--color-border-subtle);color:var(--color-text-muted);font-size:12px;line-height:1.4}
.word-retry{border:0;background:transparent;color:var(--color-action-primary);font:600 12px var(--font-fallback);cursor:pointer}
.bubble .long-head,.bubble .head,.bubble .hover-header{cursor:grab;touch-action:none;user-select:none}
.bubble .long-head:active,.bubble .head:active,.bubble .hover-header:active{cursor:grabbing}
.bubble button{cursor:pointer}
.long-brand{cursor:grab}
.drag-hint{color:var(--color-text-muted);font:11px Arial,sans-serif;white-space:nowrap}
@media(max-width:480px){.drag-hint{display:none}
.long-head{flex-wrap:wrap;row-gap:6px}
.long-tools{flex-wrap:wrap;max-width:100%;margin-inline-start:auto}
}
.translate-logo{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--color-accent-border);border-radius:10px;background:var(--color-accent-soft);color:var(--color-accent);font:650 12px var(--font-fallback);transition:background .16s,border-color .16s,transform .16s}
.translate-logo:hover{border-color:var(--color-accent-border);background:var(--color-accent-soft)}
.translate-logo:active{transform:scale(.97)}
.translate-logo:focus-visible,.long-tool:focus-visible,.sentence-save:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}
.translate-logo svg,.long-tool svg{display:block;width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.long-tool{width:32px;height:32px}
.long-tool.sentence-save.active{color:var(--color-danger)}
.long-tool.sentence-save.active svg{fill:currentColor}
.long-tool:disabled{opacity:.45;cursor:default}
.selection-trigger{width:36px;height:36px;padding:4px;border-color:var(--color-accent-border);border-radius:11px;background:var(--color-accent-soft);color:var(--color-accent);transition:background .16s,border-color .16s,transform .16s,box-shadow .16s}
.selection-trigger:hover{border-color:var(--color-accent-border);background:var(--color-accent-soft);box-shadow:0 5px 15px rgb(101 64 208 / 22%);transform:translateY(-1px)}
.selection-trigger img{display:block;width:25px;height:25px;object-fit:contain;border-radius:6px}
.long-tool.translate-tool{width:36px;height:36px;padding:5px;border:1px solid var(--color-accent-border);border-radius:10px;background:var(--color-accent-soft);color:var(--color-accent);transition:background .16s,border-color .16s,box-shadow .16s,transform .16s}
.long-tool.translate-tool:hover{border-color:var(--color-accent-border);background:var(--color-accent-soft);box-shadow:0 3px 9px rgb(101 64 208 / 16%);transform:translateY(-1px)}
.long-tool.translate-tool img{display:block;width:24px;height:24px;object-fit:contain;border-radius:6px}
.long-tool.translate-tool:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}
.hover-tip.word-card,.bubble.word-card{box-sizing:border-box;width:min(380px,calc(100vw - 24px));max-height:min(440px,78vh);padding:18px 20px 16px;border:1px solid var(--color-border-default);border-radius:19px;background:var(--color-bg-surface);box-shadow:0 12px 34px rgb(0 0 0 / 16%);font:14px/1.5 var(--font-fallback)}
.word-card .hover-header{min-height:32px;gap:8px;flex-wrap:wrap}
.word-card .hover-word{flex:1 1 100px;min-width:0;color:var(--color-text-primary);font-size:25px;font-weight:650;line-height:1.2;letter-spacing:-.035em}
.word-card .hover-actions{flex:none;gap:4px}
.word-card .word-move-status,.word-card .word-save-status{font-size:12px;color:var(--color-text-muted);overflow-wrap:anywhere}
.word-save-status:empty{display:none}
.word-card .word-save-group{display:inline-flex;align-items:center;max-width:160px;border:1px solid var(--color-accent-border);border-radius:var(--radius-pill);background:var(--color-bg-raised);overflow:hidden}
.word-card .word-save-group .saved-word-button{flex:none;border-radius:0;border-right:1px solid var(--color-accent-border)}
.word-card .word-deck-select{min-width:0;max-width:112px;height:32px;margin:0;padding:0 5px;border:0;background:transparent;color:var(--color-text-primary);font:600 12px var(--font-fallback);text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.word-card .word-save-group :is(.saved-word-button,.word-deck-select):focus-visible{outline:2px solid var(--color-focus);outline-offset:-2px}
.word-card .word-delete-picker,.word-card .word-move-picker{display:grid;gap:5px;margin:10px 0;padding:10px;border:1px solid var(--color-border-default);border-radius:9px}
.word-card .word-delete-picker p,.word-card .word-move-picker p{margin:0 0 3px;font-weight:600}
.word-card .word-delete-picker button,.word-card .word-move-picker button{padding:6px 8px;border:1px solid var(--color-border-default);border-radius:6px;background:transparent;color:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.word-card .known-status,.word-card .saved-word-button,.word-card .close{display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:9px;background:transparent;color:var(--color-text-muted);line-height:1;transition:background .18s,color .18s,transform .18s}
.word-card .known-status:hover,.word-card .saved-word-button:hover,.word-card .close:hover{background:var(--color-bg-hover);color:var(--color-text-secondary)}
.word-card .known-status:active,.word-card .saved-word-button:active,.word-card .close:active{transform:scale(.94)}
.word-card .known-status.active{background:var(--color-accent-soft);color:var(--color-accent)}
.word-card .saved-word-button.active{background:var(--color-danger-soft);color:var(--color-danger)}
.word-card button:focus-visible,.word-card summary:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}
.word-card svg{display:block;width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.word-card .saved-word-button.active svg{fill:currentColor}
.word-card .pronunciation{gap:7px;margin:6px 0 16px;color:var(--color-text-muted);font-size:12px}
.word-card .pronunciation button{display:grid;place-items:center;width:28px;height:28px;padding:0;border-radius:7px;color:var(--color-text-muted)}
.word-card .pronunciation button:hover{background:var(--color-bg-hover);color:var(--color-text-secondary)}
.word-card .pronunciation svg{width:17px;height:17px}
.word-card .accent-chip{padding:2px 5px;background:var(--color-bg-hover);color:var(--color-text-muted);font-size:10px;font-weight:650}
.word-card .translation-row{display:grid;grid-template-columns:36px minmax(0,1fr);align-items:start;gap:10px;margin:0 0 12px}
.word-card .translation-label{display:inline-grid;place-items:center;min-height:24px;padding:0 4px;border-radius:6px;background:var(--color-accent-soft);color:var(--color-accent);font-size:11px;font-weight:700;line-height:1}
.word-card .hover-translation{margin:0;color:var(--color-text-primary);font-size:16px;line-height:1.5;overflow-wrap:anywhere}
.word-card .hover-error{margin:12px 0;color:var(--color-text-muted);font-size:13px}
.word-card .word-details{margin-top:5px;border-top:1px solid var(--color-border-subtle)}
.word-card .word-details summary{position:relative;display:block;padding:11px 22px 10px 0;color:var(--color-text-muted);font-size:12px;font-weight:600;list-style:none;cursor:pointer}
.word-card .word-details summary::-webkit-details-marker{display:none}
.word-card .word-details summary::after{content:'';position:absolute;right:5px;top:15px;width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);transition:transform .18s}
.word-card .word-details[open] summary::after{transform:translateY(3px) rotate(225deg)}
.word-card .hover-sense{grid-template-columns:42px minmax(0,1fr);gap:9px;margin:4px 0 10px}
.word-card .hover-pos{min-height:23px;padding:1px 4px;background:var(--color-accent-soft);color:var(--color-accent);font-size:11px}
.word-card .hover-definition{color:var(--color-text-secondary);font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.word-card .hover-source{display:block;margin:3px 0 0;color:var(--color-text-muted);font-size:10px}
.word-card .word-context{margin:11px 0 0;padding-top:10px;border-top:1px solid var(--color-border-subtle);color:var(--color-text-muted);font-size:11px;line-height:1.5;overflow-wrap:anywhere}
.word-card .lookup-footer{min-height:24px;margin-top:13px;padding-top:11px;border-top:1px solid var(--color-border-subtle)}
.word-card .query-count{min-height:23px;padding:2px 8px;border-radius:12px;background:var(--color-accent-soft);color:var(--color-accent);font-size:11px}
.word-card .word-retry{padding:3px 6px;border-radius:6px;color:var(--color-accent)}
.word-card .word-retry:hover{background:var(--color-accent-soft)}
@media(max-width:380px){.hover-tip.word-card,.bubble.word-card{padding:16px}
.word-card .hover-word{font-size:22px}
}
.word-card .query-count svg{width:13px;height:13px}
.word-card .query-count>span{display:inline-flex;align-items:center}
.word-card .word-detail-button{display:inline-flex;align-items:center;gap:4px;padding:4px 5px;border:0;border-radius:7px;background:transparent;color:var(--color-accent);font:600 12px var(--font-fallback);cursor:pointer}
.word-card .word-detail-button:hover{background:var(--color-accent-soft)}
.word-card .word-detail-button svg{width:14px;height:14px}
.hover-tip.word-card.word-detail-open,.bubble.word-card.word-detail-open{width:min(500px,calc(100vw - 24px));max-height:min(600px,85vh);padding:20px 24px}
.word-card.word-detail-open .hover-header{position:sticky;top:-20px;z-index:1;margin:-20px -24px 0;padding:14px 20px;background:var(--color-bg-surface);border-bottom:1px solid var(--color-border-subtle)}
.word-card.word-detail-open .hover-word{font-size:14px;font-weight:650;letter-spacing:0}
.word-card .word-back{display:grid;place-items:center;flex:none;width:30px;height:30px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--color-text-muted);cursor:pointer}
.word-card .word-back:hover{background:var(--color-bg-hover)}
.word-card.word-detail-open .word-detail-heading{margin:22px 0 4px;color:var(--color-text-primary);font-size:26px;font-weight:650;line-height:1.25;letter-spacing:-.035em}
.word-card.word-detail-open .pronunciation{margin:6px 0 20px}
.word-card.word-detail-open .translation-row{margin-bottom:22px}
.word-card .word-detail-section-title{margin:0 0 14px;padding-top:16px;border-top:1px solid var(--color-border-subtle);color:var(--color-text-secondary);font-size:14px;font-weight:650}
.word-card.word-detail-open .hover-sense{grid-template-columns:42px minmax(0,1fr);gap:10px;margin:0 0 15px}
.word-card.word-detail-open .hover-definition{font-size:14px;line-height:1.6}
.word-card .word-detail-example{margin:-10px 0 16px 52px;color:var(--color-text-muted);font-size:12px;line-height:1.55}
.word-card .word-detail-empty{color:var(--color-text-muted);font-size:13px}
.word-card.word-detail-open .hover-source{margin:4px 0 0}
.word-card.word-detail-open .word-context{margin:18px 0 0;padding-top:15px}
.word-card.word-detail-open .lookup-footer{margin-top:18px}
.word-morphology{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 4px}
.morph-tag{display:inline-flex;align-items:center;padding:2px 8px;border-radius:var(--radius-pill);background:var(--color-accent-soft);color:var(--color-accent);font-size:11px;font-weight:600}
@media(max-width:380px){.hover-tip.word-card.word-detail-open,.bubble.word-card.word-detail-open{padding:16px}
.word-card.word-detail-open .hover-header{top:-16px;margin:-16px -16px 0;padding:12px}
}
`;
