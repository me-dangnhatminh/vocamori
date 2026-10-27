const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderUiMarkup } = require("./render-ui-markup.cjs");

test("side panel keeps content and navigation in the two grid columns", () => {
  const markup = renderUiMarkup("vocabulary.html");
  const shell = markup.slice(markup.indexOf('<div class="panel-shell">'));

  assert.ok(shell.startsWith('<div class="panel-shell"><main class="panel-content">'), "main must occupy the first grid column");
  assert.ok(/<\/main><aside class="side-rail top-nav"[^>]*><button type="button" class="rail-close"/.test(shell), "close button must stay inside the rail in the second column");
  assert.ok(shell.endsWith("</aside></div>"), "rail must be the final shell child");
});
