// The interface engine: uiLib by default, ImGui only when the project says so; the choice is in Settings > General.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { P, C } = require("./helpers");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("a project without an engine is a uiLib project", () => {
  const project = P.normalize({ root: { children: [] } });
  assert.equal(project.gui.engine, "uilib");
  assert.equal(C.engineOf(project), "uilib");
});

test("only engine \"imgui\" selects the ImGui generator", () => {
  const project = P.normalize({ root: { children: [] }, gui: { engine: "imgui" } });
  assert.equal(C.engineOf(project), "imgui");
  assert.deepEqual(C.libraryFiles(project).map((f) => f.name), ["imgui.js", "imguitree.js"]);
});

test("Settings > General offers both engines", () => {
  assert.ok(html.includes('id="engineSeg"'));
  assert.ok(html.includes('data-engine="uilib"'));
  assert.ok(html.includes('data-engine="imgui"'));
});
