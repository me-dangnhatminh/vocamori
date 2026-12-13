import tokens from "@lingora/ui/tokens.css?inline";

export const YOUTUBE_OVERLAY_STYLES = `${tokens}
:host{all:initial;color-scheme:dark;--font-fallback:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Arial,sans-serif;position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;padding:8px 8px var(--lingora-bottom-clearance,8px);box-sizing:border-box;pointer-events:none;overflow:visible}
.caption{box-sizing:border-box;flex:0 1 auto;width:max-content;max-width:min(100%,980px);max-height:var(--lingora-caption-max-height,30%);overflow-y:auto;overflow-wrap:anywhere;white-space:normal;font:600 19px/1.4 var(--font-fallback);text-align:center;color:var(--primitive-white);text-shadow:0 1px 3px #000,0 2px 7px #000;padding:8px 16px;background:#101014e8;border:1px solid #ffffff1f;border-radius:12px;backdrop-filter:blur(10px);box-shadow:0 10px 28px #0006;margin:0 auto}
.original{pointer-events:auto;overflow-wrap:anywhere}
.original.hidden-line{display:none}
.word{display:inline;border:0;padding:1px 2px;border-radius:4px;background:none;color:inherit;font:inherit;text-shadow:inherit;cursor:pointer;transition:background .15s,color .15s}
.word:hover,.word:focus-visible{background:#ffffff24;color:#ffd580;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;outline:none}
.translation{font-size:16px;font-weight:500;color:#ffeac2;margin-top:4px;transition:filter .2s,opacity .2s;pointer-events:auto;white-space:pre-line;overflow-wrap:anywhere}
.translation.blurred{filter:blur(5px);opacity:.78;cursor:pointer}
.translation.blurred:hover{filter:none;opacity:1}
.translation.hidden-line{display:none}
.off{display:none}
.hud{box-sizing:border-box;display:flex;flex:0 0 auto;flex-wrap:nowrap;align-items:center;justify-content:flex-start;gap:5px;width:max-content;max-width:100%;overflow-x:auto;overflow-y:hidden;white-space:nowrap;scrollbar-width:none;margin-top:0;pointer-events:auto;opacity:.92;transition:opacity .18s}
.hud::-webkit-scrollbar{display:none}
.hud:hover{opacity:1}
.hud.off{display:none}
.hud-btn{flex:0 0 auto;border:1px solid var(--color-study-line);border-radius:var(--radius-pill);background:color-mix(in srgb,var(--color-study-raised) 92%,transparent);color:var(--color-study-text);padding:3px 9px;font:var(--font-weight-semibold) 11px/var(--line-height-tight) var(--font-fallback);cursor:pointer;transition:background var(--motion-fast),border-color var(--motion-fast),color var(--motion-fast)}
.hud-btn:hover{background:var(--color-study-hover);border-color:var(--color-study-line-strong)}
.hud-btn.active{background:var(--color-study-accent);border-color:var(--color-study-accent);color:var(--color-study-on-accent)}
.drawer{position:absolute;left:50%;bottom:var(--lingora-drawer-bottom,100%);transform:translateX(-50%);box-sizing:border-box;width:min(540px,calc(100% - 16px));max-height:var(--lingora-drawer-max-height,220px);overflow-y:auto;padding:12px 14px;background:color-mix(in srgb,var(--color-study-surface) 96%,transparent);border:1px solid var(--color-study-line);border-radius:15px;box-shadow:var(--shadow-dialog);pointer-events:auto;text-align:left;font:13px/1.45 var(--font-fallback);color:var(--color-study-text)}
.drawer.off{display:none}
.drawer-head{display:flex;align-items:center;justify-content:space-between;padding-bottom:6px;margin-bottom:8px;border-bottom:1px solid var(--color-study-line);font-weight:700;font-size:12px;color:var(--color-study-secondary)}
.cue-row{padding:6px 8px;border-radius:8px;cursor:pointer;transition:background .15s}
.cue-orig{font-weight:600;color:#fff}
.cue-trans{font-size:12px;color:#ffdca8;margin-top:2px}
.practice-input-row{display:flex;gap:6px;margin:8px 0}
.practice-input{flex:1;min-width:0;height:32px;padding:0 10px;border:1px solid var(--color-study-line-strong);border-radius:8px;background:var(--color-study-raised);color:var(--color-study-text);font:12.5px var(--font-fallback)}
.diff-wrap{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.diff-chip{padding:2px 7px;border-radius:6px;font-size:12px;font-weight:600}
.diff-correct{background:#14532d;color:#bbf7d0}
.diff-close{background:#78350f;color:#fde68a}
.diff-wrong,.diff-missing,.diff-extra{background:#7f1d1d;color:#fecaca}
button.cue-row{display:block;width:100%;border:0;background:transparent;color:inherit;text-align:left;font:inherit}
button.cue-row:hover{background:var(--color-study-hover)}
.cue-row span{display:block}
.practice-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.practice-actions button{min-height:30px}
.practice-actions button:disabled{cursor:default;opacity:.6}
.practice-input:focus-visible,button.cue-row:focus-visible,.hud-btn:focus-visible{outline:2px solid var(--color-study-accent);outline-offset:-2px}
.hud-btn.active:focus-visible{outline-color:var(--color-study-on-accent)}
@media(max-width:700px){
  .caption{font-size:15px;padding:6px 12px}
  .translation{font-size:13px}
  .hud-btn{padding:2px 7px;font-size:10px}
}
`;
