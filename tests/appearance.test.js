// Per-element colours (textColor / bgColor) and the font choice of the preview.
const test = require("node:test");
const assert = require("node:assert/strict");
const { P, C, W } = require("./helpers");

function win(children) {
  return { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] } }, children };
}
function project(children) {
  return P.normalize({ name: "Apparence", root: { type: "Root", children: [win(children)] } });
}

test("a button takes its own background and text colour", () => {
  const script = C.generate(project([
    { id: "b1", type: "Button", props: { label: "Go", onClick: "", bgColor: "#123456", textColor: "#abcdef" } },
  ]));
  assert.ok(script.includes('"#123456"'), "button background");
  assert.ok(script.includes('"#abcdef"'), "button text");
});

test("an element without its own colours keeps the theme", () => {
  const script = C.generate(project([
    { id: "b1", type: "Button", props: { label: "Go", onClick: "", bgColor: "#123456" } },
    { id: "b2", type: "Button", props: { label: "Autre", onClick: "" } },
  ]));
  assert.ok(script.includes('"#123456"'));
  assert.ok(script.includes(`"${P.DEFAULT_THEME.btn}"`), "the other button keeps the theme colour");
});

test("an invalid own colour is ignored (theme colour used)", () => {
  const script = C.generate(project([
    { id: "t1", type: "Text", props: { text: "Bonjour", textColor: "rouge" } },
  ]));
  assert.ok(script.includes(`"${P.DEFAULT_THEME.text}"`));
});

test("text-only and invisible elements declare the right colour options", () => {
  const keys = (t) => W.WIDGETS[t].props.map((p) => p.key);
  assert.ok(keys("Text").includes("textColor"));
  assert.ok(!keys("Text").includes("bgColor"), "plain text has no box");
  assert.ok(keys("Button").includes("bgColor") && keys("Button").includes("textColor"));
  assert.ok(keys("Separator").includes("bgColor"), "a separator line has a colour");
  assert.ok(!keys("Spacing").includes("bgColor"), "spacing is invisible");
  for (const t of Object.keys(W.WIDGETS)) {
    const k = keys(t);
    assert.ok(!k.includes("fontFamily"), t + " has no font option (the font is always the default)");
  }
});

test("a window has a body colour and a separate title bar colour", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] },
    bgColor: "#112233", titleBgColor: "#445566" }, children: [] };
  const script = C.generate(P.normalize({ name: "Fenetre", root: { type: "Root", children: [w] } }));
  assert.ok(script.includes('"#112233"'), "body");
  assert.ok(script.includes('"#445566"'), "title bar");
});

test("the children of a window do not inherit its colour in the script", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] }, bgColor: "#112233" },
    children: [{ id: "b1", type: "Button", props: { label: "Go", onClick: "" } }] };
  const script = C.generate(P.normalize({ name: "Enfant", root: { type: "Root", children: [w] } }));
  assert.ok(script.includes('"#112233"'), "window body");
  assert.ok(script.includes(`"${P.DEFAULT_THEME.btn}"`), "button keeps the theme colour");
});

test("no font option exists on any widget", () => {
  for (const t of Object.keys(W.WIDGETS)) {
    assert.ok(!W.WIDGETS[t].props.some((p) => p.key === "fontFamily"), t);
  }
});

test("a window has a close cross by default, which calls uiLib.close", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] } }, children: [] };
  const script = C.generate(P.normalize({ name: "Croix", root: { type: "Root", children: [w] } }));
  // one call is the chat command "ui" (always there), the other is the cross
  assert.equal(script.split("uiLib.close(playerId)").length - 1, 2, "close cross");
});

test("a window with closable = false has no close cross", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] }, closable: false }, children: [] };
  const script = C.generate(P.normalize({ name: "Sans", root: { type: "Root", children: [w] } }));
  assert.equal(script.split("uiLib.close(playerId)").length - 1, 1, "only the ui command closes");
});

test("a project saved before the option gets the cross (no closable field)", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] } }, children: [] };
  delete w.props.closable;
  const script = C.generate(P.normalize({ name: "Ancien", root: { type: "Root", children: [w] } }));
  assert.equal(script.split("uiLib.close(playerId)").length - 1, 2);
});

test("the close cross option sits in the open Behaviour group, not in Advanced", () => {
  const meta = W.WIDGETS.Window;
  const p = meta.props.find((x) => x.key === "closable");
  assert.ok(p, "option exists");
  assert.equal(P.groupOfProp(meta, p), "behavior");
});

test("opacity 0 removes the window body fill, the title bar keeps its colour", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] },
    bgColor: "#112233", bgAlpha: 0, titleBgColor: "#445566" }, children: [] };
  const script = C.generate(P.normalize({ name: "Transparent", root: { type: "Root", children: [w] } }));
  assert.ok(!script.includes('"#112233"'), "body has no fill");
  assert.ok(script.includes('"#445566"'), "title bar keeps its colour");
});

test("a button at opacity 0 has no fill but stays clickable", () => {
  const script = C.generate(project([
    { id: "b1", type: "Button", props: { label: "Flottant", onClick: "data.x = 1", bgAlpha: 0 } },
  ]));
  assert.ok(script.includes("data.x = 1"), "click kept");
  assert.ok(!script.includes(`"${P.DEFAULT_THEME.btn}"`), "no button fill");
});

test("a partial opacity is flagged: the game draws it opaque", () => {
  const b = { id: "b1", type: "Button", props: { label: "Semi", onClick: "", bgAlpha: 0.5 } };
  const issues = P.validateNode(b);
  assert.ok(issues.some((i) => i.level === "warn" && i.key === "bgAlpha"), "warning on bgAlpha");
});

test("opacity is an appearance option, with its default of 1", () => {
  const meta = W.WIDGETS.Button;
  const p = meta.props.find((x) => x.key === "bgAlpha");
  assert.equal(P.groupOfProp(meta, p), "appearance");
  assert.equal(p.default, 1);
});

test("Visible off: the window is not drawn in the game", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] }, bgColor: "#112233", show: false }, children: [] };
  const script = C.generate(P.normalize({ name: "Cache", root: { type: "Root", children: [w] } }));
  assert.ok(!script.includes('"#112233"'), "no window body");
});

test("Collapsible: a click on the title bar folds the window (state key _c<id>)", () => {
  const w = { id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2], collapsible: true }, children: [] }, children: [
    { id: "b1", type: "Button", props: { label: "Go", onClick: "" } },
  ] };
  const menu = { id: "m1", type: "Menu", props: { title: "M" }, children: [w] };
  const script = C.generate(P.normalize({ name: "Repliable", root: { type: "Root", children: [menu] } }));
  assert.ok(script.includes("data._cw1 = !data._cw1"), "title click toggles");
  assert.ok(script.includes("!data._cw1"), "body hidden when folded");
});

test("Disabled and hint are gone (no effect in the game); Window can be movable and resizable with ImGui", () => {
  const dr = W.WIDGETS.Window.props.find((p) => p.key === "options.draggable");
  const rs = W.WIDGETS.Window.props.find((p) => p.key === "options.resizable");
  assert.ok(dr && dr.imguiOnly && rs && rs.imguiOnly);
  assert.ok(!W.WIDGETS.Disabled.props.some((p) => p.key === "disabled"));
  assert.ok(!W.WIDGETS.InputText.props.some((p) => p.key === "hint"));
  assert.ok(W.WIDGETS.Window.props.some((p) => p.key === "show"));
  assert.ok(W.WIDGETS.Window.props.some((p) => p.key === "options.collapsible"));
});

// Closing one window of a menu hides only that window; the ui closes with the last open one.
test("closing a window hides it, and only the last open window closes the ui", () => {
  const mk = (id, extra = {}) => ({ id, type: "Window", props: { title: id, options: { pos: [0, 0], size: [3, 2] }, ...extra }, children: [] });
  const menu = { id: "m1", type: "Menu", props: { title: "M" }, children: [mk("a"), mk("b")] };
  const script = C.generate(P.normalize({ name: "Deux", root: { type: "Root", children: [menu] } }));
  // Each cross hides its window, and closes the ui only when every shown window is closed.
  assert.ok(script.includes("data._xa = true; if (data._xa && data._xb) uiLib.close(playerId);"), "cross of a");
  assert.ok(script.includes("data._xb = true; if (data._xa && data._xb) uiLib.close(playerId);"), "cross of b");
  assert.ok(script.includes('const WINDOW_KEYS = ["_xa","_xb"];'), "reopening resets the windows");
});

test("a window that cannot be closed keeps the ui open", () => {
  const mk = (id, extra = {}) => ({ id, type: "Window", props: { title: id, options: { pos: [0, 0], size: [3, 2] }, ...extra }, children: [] });
  const menu = { id: "m1", type: "Menu", props: { title: "M" }, children: [mk("a"), mk("c", { closable: false })] };
  const script = C.generate(P.normalize({ name: "Fixe", root: { type: "Root", children: [menu] } }));
  assert.ok(!script.includes("data._xa = true; if"), "no ui close while a fixed window is shown");
});

// Every theme colour that the game uses must reach the generated script, and changing one changes the script.
test("each game colour of the theme reaches the generated script", () => {
  const keys = Object.keys(P.DEFAULT_THEME);
  const theme = {};
  keys.forEach((k, i) => { theme[k] = "#" + (0x100000 + i * 0x0b0b0b).toString(16).padStart(6, "0"); });
  const mk = (id, type, props = {}, children = []) => ({ id, type, props, children });
  const kids = [
    mk("b1", "Button", { label: "OK" }), mk("c1", "Checkbox", { label: "chk", value: true }),
    mk("s1", "SliderInt", { label: "sl", value: 5, min: 0, max: 10 }), mk("i1", "InputText", { label: "in", value: "x" }),
    mk("sep", "Separator"), mk("sec", "Section", { title: "S" }, [mk("t1", "Text", { text: "hi" })]),
    mk("d1", "TextDisabled", { text: "dis" }), mk("sel1", "Selectable", { label: "pick" }),
    mk("lb", "ListBox", { label: "lb", items: ["a", "b"], value: 0 }),
    mk("ch", "Child", { size: [2, 1] }, [mk("cb", "Button", { label: "in" })]),
    mk("dis", "Disabled", {}, [mk("db", "Button", { label: "off" })]),
    mk("pl", "PlotLines", { label: "p", values: [1, 2, 3] }),
  ];
  const win = { id: "w", type: "Window", props: { title: "w", options: { pos: [0, 0], size: [4, 3] } }, children: kids };
  const script = C.generate(P.normalize({ name: "Couleurs", gui: { theme }, root: { type: "Root", children: [{ id: "m", type: "Menu", props: { title: "M" }, children: [win] }] } }))
    .toLowerCase();
  const missing = keys.filter((k) => k !== "border" && !script.includes(theme[k]));
  assert.deepEqual(missing, [], "theme colours missing from the script");
});
