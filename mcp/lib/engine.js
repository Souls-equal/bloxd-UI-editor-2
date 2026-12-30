"use strict";
// Loads the editor's own modules (assets/*.js) into an isolated context, without a browser.
// The MCP tools therefore use exactly the same registry, project rules, layout and code generator
// as the editor. Nothing here touches the DOM.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const REPO = path.resolve(__dirname, "..", "..");
const ASSETS = path.join(REPO, "assets");
// Order matters: each file attaches itself to the shared window object.
const MODULES = ["i18n.js", "widgets.js", "project.js", "uilib-layout.js", "codegen-shared.js", "codegen.js", "codegen-imgui.js"];

const engines = new Map();

function createEngine(lang) {
  const language = lang === "fr" ? "fr" : "en";
  const store = { bui_lang_v2: language };
  const sandbox = {
    console: {
      log: (...a) => process.stderr.write(a.join(" ") + "\n"),
      warn: (...a) => process.stderr.write(a.join(" ") + "\n"),
      error: (...a) => process.stderr.write(a.join(" ") + "\n"),
    },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const f of MODULES) {
    vm.runInContext(fs.readFileSync(path.join(ASSETS, f), "utf8"), sandbox, { filename: f });
  }
  return {
    language,
    W: sandbox.BUI_WIDGETS,      // registry: WIDGETS, CATEGORIES, DESCRIPTIONS, getProp, setProp, createNode
    P: sandbox.BUI_PROJECT,      // project rules: normalize, walk, findNode, moveNode, validateNode...
    L: sandbox.BUI_UILIB_LAYOUT, // layoutProject, liveId, collectLiveIds
    C: sandbox.BUI_CODEGEN,      // generate, warnings, libraryFiles, engineOf, NAMED_COLORS
    I18N: sandbox.BUI_I18N,
    T: (s) => sandbox.BUI_I18N.T(s),
  };
}

// Engines are cached per language: the French and English texts come from the same code.
function engine(lang) {
  const key = lang === "fr" ? "fr" : "en";
  if (!engines.has(key)) engines.set(key, createEngine(key));
  return engines.get(key);
}

module.exports = { engine, REPO, ASSETS };
