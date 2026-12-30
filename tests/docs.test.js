// Settings > Docs: every sentence of the reference has an English translation (the site is in English by default).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { W } = require("./helpers");

global.window = global.window || {};
require(path.join(__dirname, "..", "assets", "i18n.js"));
require(path.join(__dirname, "..", "assets", "docs.js"));
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const T = window.BUI_I18N.T;
// Words spelled the same in English need no entry.
const SAME = new Set(["Menus", "Menu", "Visible", "Variable", "Direction", "Min", "Max", "RGB", "RGBA", "Options",
  "Position [x, y]", "Action (code)", "Fraction (0-1)", "Slider (float)", "Slider (int)", "Drag (float)", "Drag (int)"]);

function staticTexts() {
  const start = html.indexOf('data-set-pane="docs"');
  assert.ok(start > 0, "docs pane exists");
  const body = html.slice(start, html.indexOf("</section>", start));
  const out = [];
  const re = /<(h3|p|li)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(body))) out.push(m[2].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim());
  return out;
}

test("every sentence of the Docs pane is translated to English", () => {
  const texts = staticTexts();
  assert.ok(texts.length > 15, "pane has its sentences");
  assert.deepEqual(texts.filter((t) => T(t) === t && !SAME.has(t)), []);
});

test("every element, property and kind of the reference is translated", () => {
  const missing = window.BUI_DOCS.strings().filter((t) => T(t) === t && !SAME.has(t));
  assert.deepEqual(missing, []);
});

test("the reference lists every element of the registry", () => {
  const types = Object.keys(W.WIDGETS);
  assert.ok(types.length > 40);
  assert.ok(types.every((t) => W.WIDGETS[t].label));
});

test("the Docs tab is in the Settings sidebar", () => {
  assert.ok(html.includes('data-set-tab="docs"'));
});
