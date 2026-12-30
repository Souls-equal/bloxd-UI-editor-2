// Settings > Docs: every sentence of the pane has an English translation (the site is in English by default).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

global.window = global.window || {};
require(path.join(__dirname, "..", "assets", "i18n.js"));
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

function docsTexts() {
  const start = html.indexOf('data-set-pane="docs"');
  assert.ok(start > 0, "docs pane exists");
  const end = html.indexOf("</section>", start);
  const body = html.slice(start, end);
  const out = [];
  const re = /<(h3|p|li)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(body))) out.push(m[2].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim());
  return out;
}

test("every sentence of the Docs pane is translated to English", () => {
  const T = window.BUI_I18N.T;
  const texts = docsTexts();
  assert.ok(texts.length > 20, "pane has its sentences");
  // "Menus" is the same word in English.
  const missing = texts.filter((t) => T(t) === t && t !== "Menus");
  assert.deepEqual(missing, []);
});

test("the Docs tab is in the Settings sidebar", () => {
  assert.ok(html.includes('data-set-tab="docs"'));
});
