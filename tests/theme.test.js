// Project colour theme (gui.theme): defaults, validation, and use by the generated script.
const test = require("node:test");
const assert = require("node:assert/strict");
const { P, C } = require("./helpers");

function project(extra) {
  return P.normalize(Object.assign({
    name: "Thème",
    root: { type: "Root", children: [{ id: "w1", type: "Window", props: { title: "A", options: { pos: [0, 0], size: [3, 2] } }, children: [] }] },
  }, extra));
}

test("a project without a theme gets the default colours", () => {
  const p = project({});
  assert.deepEqual(p.gui.theme, P.DEFAULT_THEME);
});

test("invalid colours fall back to the default, valid ones are kept", () => {
  const p = project({ gui: { theme: { win: "#FF0000", title: "red", text: "#12345", btn: 5 } } });
  assert.equal(p.gui.theme.win, "#ff0000");
  assert.equal(p.gui.theme.title, P.DEFAULT_THEME.title);
  assert.equal(p.gui.theme.text, P.DEFAULT_THEME.text);
  assert.equal(p.gui.theme.btn, P.DEFAULT_THEME.btn);
});

test("the generated script uses the theme colours", () => {
  const custom = project({ gui: { theme: { win: "#ff0000" } } });
  const script = C.generate(custom);
  assert.ok(script.includes('"#ff0000"'), "custom window colour is in the script");
  assert.ok(!script.includes('"#0f1731"'), "default window colour is replaced");
  const def = C.generate(project({}));
  assert.ok(def.includes('"#0f1731"'), "default colour is used without a theme");
});
