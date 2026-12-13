const { buildSync } = require("esbuild");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { resolve } = require("node:path");

const root = resolve(__dirname, "..");
const components = {
  "popup.html": ["src/ui/popup/PopupMarkup.tsx", "PopupMarkup"],
  "popup-lookup-result": ["src/ui/popup/PopupLookupResult.tsx", "PopupLookupResult"],
  "vocabulary.html": ["src/ui/sidepanel/VocabularyMarkup.tsx", "VocabularyMarkup"],
};
const rendered = new Map();

function renderUiMarkup(page, props) {
  if (!props && rendered.has(page)) return rendered.get(page);
  const [entryPoint, exportName] = components[page] || [];
  if (!entryPoint) throw new Error(`Unknown extension UI page: ${page}`);

  const { outputFiles } = buildSync({
    entryPoints: [resolve(root, entryPoint)],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    external: ["react", "react-dom"],
  });
  const compiled = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(
    require,
    compiled,
    compiled.exports,
  );
  const markup = renderToStaticMarkup(React.createElement(compiled.exports[exportName], props));
  if (!props) rendered.set(page, markup);
  return markup;
}

module.exports = { renderUiMarkup };
