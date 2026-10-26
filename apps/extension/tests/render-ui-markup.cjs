const { buildSync } = require("esbuild");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { resolve } = require("node:path");

const root = resolve(__dirname, "..");
const components = {
  "popup.html": ["src/ui/react/PopupMarkup.tsx", "PopupMarkup"],
  "vocabulary.html": ["src/ui/react/VocabularyMarkup.tsx", "VocabularyMarkup"],
};
const rendered = new Map();

function renderUiMarkup(page) {
  if (rendered.has(page)) return rendered.get(page);
  const [entryPoint, exportName] = components[page] || [];
  if (!entryPoint) throw new Error(`Unknown extension UI page: ${page}`);

  const { outputFiles } = buildSync({
    entryPoints: [resolve(root, entryPoint)],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
  });
  const compiled = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(
    require,
    compiled,
    compiled.exports,
  );
  const markup = renderToStaticMarkup(React.createElement(compiled.exports[exportName]));
  rendered.set(page, markup);
  return markup;
}

module.exports = { renderUiMarkup };
