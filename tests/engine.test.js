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

// The ImGui files are CommonJS (module.exports), loaded with require like in the reference example.
test("the ImGui files export with module.exports and the generated script requires them", () => {
  const root = path.join(__dirname, "..");
  const imgui = fs.readFileSync(path.join(root, "lib", "imgui.js"), "utf8");
  const tree = fs.readFileSync(path.join(root, "lib", "imguitree.js"), "utf8");
  assert.match(imgui, /^module\.exports = ImGui;\s*$/m);
  assert.match(tree, /^module\.exports = ImGuiTree;\s*$/m);
  const project = P.normalize({ root: { children: [] }, gui: { engine: "imgui" } });
  const script = C.generate(project);
  assert.ok(script.includes('require("./imguitree.js")'));
  assert.ok(script.includes("setup({"));
  assert.ok(script.includes("  gui(playerId) {"));
  assert.ok(script.includes("  state(playerId) {"));
  assert.ok(script.includes("  app(data, playerId) {"));
});

test("the first menu of a new project opens with /ui", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "assets", "app.js"), "utf8");
  assert.ok(src.includes('first.props.command = "ui"'));
});

test("ImGui windows without an explicit position are laid out side by side, not on top of each other", () => {
  const win = (id) => ({ id, type: "Window", props: { title: id }, children: [{ id: "t" + id, type: "Text", props: { text: id } }] });
  const project = P.normalize({ root: { children: [{ id: "m1", type: "Menu", props: { title: "Main", command: "ui" },
    children: [win("a"), win("b"), win("c")] }] }, gui: { engine: "imgui" } });
  const script = C.generate(project);
  const xs = [...script.matchAll(/options: \{ pos: \[(-?[\d.]+),/g)].map((m) => Number(m[1]));
  assert.equal(xs.length, 3);
  assert.equal(new Set(xs).size, 3);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2]);
});

test("the ImGui script defines guiOf, which menu code may use (g.isOpen, g.close)", () => {
  const project = P.normalize({ root: { children: [{ id: "m1", type: "Menu", props: { title: "Main", command: "ui" },
    children: [{ id: "w1", type: "Window", props: { title: "A" }, children: [] }] }] }, gui: { engine: "imgui" } });
  const script = C.generate(project);
  assert.match(script, /function guiOf\(playerId\) \{\n\s*return ui\.gui\(playerId\);/);
});

test("ImGui: a window hidden by design but with a Widget Id is generated and shows when its code sets visible", () => {
  const project = P.normalize({ root: { children: [{ id: "m1", type: "Menu", props: { title: "Main", command: "ui" },
    children: [
      { id: "w1", type: "Window", props: { title: "A" }, children: [{ id: "b1", type: "Button", props: { label: "Go", onClick: "int.visible = true" } }] },
      { id: "w2", type: "Window", props: { title: "Hidden", show: false, widgetId: "int" }, children: [{ id: "t2", type: "Text", props: { text: "x" } }] },
    ] }] }, gui: { engine: "imgui" } });
  const script = C.generate(project);
  assert.ok(script.includes('(data.__w.int.visible === true'));
  assert.ok(script.includes("int.visible = true"));
});

test("ImGui: a Tooltip is attached to the button before it, as the tooltip prop", () => {
  const project = P.normalize({ root: { children: [{ id: "m1", type: "Menu", props: { title: "Main", command: "ui" },
    children: [{ id: "w1", type: "Window", props: { title: "A" }, children: [
      { id: "b1", type: "Button", props: { label: "Go" } },
      { id: "tt", type: "Tooltip", props: { text: "Tip here" } },
    ] }] }] }, gui: { engine: "imgui" } });
  const script = C.generate(project);
  assert.ok(script.includes('tooltip: "Tip here"'));
  assert.ok(!script.includes('h("Tooltip"'));
});

test("ImGui setup restores the players whose ui was open when the code was reloaded", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "lib", "imguitree.js"), "utf8");
  assert.match(src, /bloxd\.getPlayerIds\(\)\) ImGui\.restoreIfNeeded\(playerId\)/);
});

// A window hidden by design and shown by its Widget Id: closing it sets visible back to false, so the code can show it again.
test("ImGui: a window shown by code comes back after its cross, and movable/resizable are written", () => {
  const mk = (id, extra = {}, children = []) => ({ id, type: "Window", props: { title: id, options: { pos: [0, 0], size: [3, 2] }, ...extra }, children });
  const menu = { id: "m1", type: "Menu", props: { title: "M" }, children: [
    mk("main", {}, [{ id: "b1", type: "Button", props: { label: "Show", onClick: "int.visible = true" } }]),
    mk("int", { show: false, widgetId: "int" }, [{ id: "t", type: "Text", props: { text: "x" } }]),
  ] };
  const script = C.generate(P.normalize({ name: "T", root: { type: "Root", children: [menu] }, gui: { engine: "imgui" } }));
  assert.ok(script.includes("if (win) win.visible = false;"), "closing a code-shown window sets visible to false");
  assert.ok(script.includes("onClose: () => closeWindow(playerId, \"_xint\", int)"));
  assert.ok(script.includes("(data.__w.int.visible === true) && h(\"StyleColor\""), "hidden window shows only while visible is true");
  assert.ok(!/data\["_xint"\] !== true/.test(script), "no closed flag blocks the code-shown window");
  assert.ok(script.includes("draggable: true, resizable: true"));
});

// Window priority (ImGui): the higher priority stays above; equal priorities stack by the last click.
test("ImGui windows: a higher priority stays above, equal ones stack by the last click", () => {
  const ImGui = require("../lib/imgui.js");
  const g = new ImGui("p1", {});
  g.isOpen = true;
  // Two frames: a priority read from the other window takes effect from the next frame (the game redraws every tick).
  const frame = (wins) => {
    let out = {};
    for (let i = 0; i < 2; i++) {
      out = {};
      for (const [n, p] of wins) { g.beginWindow(n, { size: [2, 1], pos: [0, 0], priority: p }); out[n] = g._winZ; g.endWindow(); }
    }
    return out;
  };
  frame([["A", 0], ["B", 0]]);
  g.states.A.order = g._zc++;
  let z = frame([["A", 0], ["B", 0]]);
  assert.ok(z.A > z.B, "the window clicked last comes to the front at equal priority");
  z = frame([["A", 0], ["B", 5]]);
  assert.ok(z.B > z.A, "priority 5 stays above priority 0");
  g.states.A.order = g._zc++;
  z = frame([["A", 0], ["B", 5]]);
  assert.ok(z.B > z.A, "a click on A does not bring it above a higher priority");
});

test("ImGui windows: the priority option is written in the generated script", () => {
  const mk = (id, extra = {}) => ({ id, type: "Window", props: { title: id, options: { pos: [0, 0], size: [3, 2] }, ...extra }, children: [] });
  const menu = { id: "m1", type: "Menu", props: { title: "M" }, children: [mk("a", { options: { pos: [0, 0], size: [3, 2], priority: 3 } })] };
  const script = C.generate(P.normalize({ name: "T", root: { type: "Root", children: [menu] }, gui: { engine: "imgui" } }));
  assert.ok(script.includes("priority: 3"));
});
