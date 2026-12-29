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
    if (k.includes("textColor")) assert.ok(k.includes("fontFamily"), t + " shows text, so it has a font option");
  }
});
