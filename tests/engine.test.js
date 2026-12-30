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

// World Code loads the ImGui files as ES modules (like ui.js): named exports, no require.
test("the ImGui files are ES modules and the generated script imports them by name", () => {
  const root = path.join(__dirname, "..");
  const imgui = fs.readFileSync(path.join(root, "lib", "imgui.js"), "utf8");
  const tree = fs.readFileSync(path.join(root, "lib", "imguitree.js"), "utf8");
  assert.match(imgui, /^export \{ ImGui \};\s*$/m);
  assert.match(tree, /^export \{ ImGuiTree \};\s*$/m);
  assert.ok(!/module\.exports/.test(imgui + tree));
  const project = P.normalize({ root: { children: [] }, gui: { engine: "imgui" } });
  const script = C.generate(project);
  assert.ok(script.includes('import { ImGui } from "./imgui.js";'));
  assert.ok(script.includes('import { ImGuiTree } from "./imguitree.js";'));
  assert.ok(!script.includes("require("));
});

test("the first menu of a new project opens with /ui", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "assets", "app.js"), "utf8");
  assert.ok(src.includes('first.props.command = "ui"'));
});
