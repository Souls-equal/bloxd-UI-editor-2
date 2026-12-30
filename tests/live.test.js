// Widget Id: the code of a widget changes another widget (hello.textColor = "red"). The generated
// script is run against a stand-in for uiLib: a click changes the values read at the next redraw.
const test = require("node:test");
const assert = require("node:assert/strict");
const { P, C } = require("./helpers");

function runScript(script) {
  const pages = {};
  const uiLib = {
    setup() {}, page(id, fn) { pages[id] = fn; }, open() {}, close() {}, isOpen() { return false; },
    tick() {}, onPlayerJoin() {}, onPlayerLeave() {}, onPlayerClick() {}, onPlayerClickUp() {}, onPlayerChat() { return false; },
  };
  const body = script.replace(/^import \{ uiLib \} from "\.\/ui\.js";$/m, "");
  // eslint-disable-next-line no-new-func
  new Function("uiLib", body)(uiLib);
  return pages;
}
function draw(pageFn) {
  const items = [];
  const ui = { box: (o) => items.push({ kind: "box", ...o }), text: (t, o) => items.push({ kind: "text", text: t, ...o }), input: (o) => items.push({ kind: "input", ...o }) };
  pageFn(ui, "p1");
  return items;
}
// closable/collapsible off: the only actions in the window are the widget's own button
const win = (onClick = 'hello.textColor = "red";\nhello.text = "changed";') => ({ id: "w1", type: "Window",
  props: { title: "Main", widgetId: "panel1", closable: false, options: { pos: [0, 0], size: [4, 3], collapsible: false } }, children: [
  { id: "t1", type: "Text", props: { text: "Hello", widgetId: "hello" } },
  { id: "b1", type: "Button", props: { label: "Go", widgetId: "goBtn", onClick } },
] });
const scriptOf = (children) => C.generate(P.normalize({ name: "Live", root: { type: "Root", children: [{ id: "m", type: "Menu", props: { title: "M" }, children: children }] } }));

test("a Widget Id is declared in the page and its values start empty", () => {
  const s = scriptOf([win()]);
  assert.ok(s.includes("const hello = data.__w.hello;"));
  assert.ok(s.includes("__w: { panel1: {}, hello: {}, goBtn: {} }"));
});

test("a click in a widget's code changes the next redraw (colour and text)", () => {
  const pages = runScript(scriptOf([win()]));
  const first = draw(pages.M || Object.values(pages)[0]);
  assert.equal(first.find((i) => i.kind === "text" && i.text === "Hello").color, "#e6eefc");
  // run the actions of the clickable widgets
  first.filter((i) => typeof i.onClick === "function").forEach((i) => i.onClick());
  const second = draw(Object.values(pages)[0]);
  const hello = second.find((i) => i.kind === "text" && i.text === "changed");
  assert.equal(hello.color, "#ff0000");
});

test("a widget's code can hide another widget (its window) at the next redraw", () => {
  const pages = runScript(scriptOf([win('panel1.visible = false;')]));
  const pageFn = Object.values(pages)[0];
  draw(pageFn).filter((i) => typeof i.onClick === "function").forEach((i) => i.onClick());
  assert.equal(draw(pageFn).length, 0);
});

test("names and #rrggbb colours are read; anything else keeps the design colour", () => {
  const s = scriptOf([win()]);
  const pages = runScript(s);
  const pageFn = Object.values(pages)[0];
  const colourOf = (v) => {
    const pages2 = runScript(scriptOf([win(`hello.textColor = ${JSON.stringify(v)};`)]));
    const f = Object.values(pages2)[0];
    draw(f).filter((i) => typeof i.onClick === "function").forEach((i) => i.onClick());
    return draw(f).find((i) => i.kind === "text" && i.text === "Hello").color;
  };
  assert.equal(colourOf("Blue"), "#0000ff");
  assert.equal(colourOf("#12ab34"), "#12ab34");
  assert.equal(colourOf("notacolour"), "#e6eefc");
  assert.equal(colourOf(""), "#e6eefc");
  assert.ok(pageFn);
});

test("an unusable Widget Id is ignored and reported", () => {
  const bad = { id: "b", type: "Button", props: { label: "x", widgetId: "data", onClick: "" } };
  const s = scriptOf([win(), { id: "m2", type: "Window", props: { title: "B", options: { pos: [0, 0], size: [2, 2] } }, children: [bad] }]);
  assert.ok(s.includes("pas de mot réservé") || s.includes("reserved word"), "warning");
  assert.ok(!s.includes("const data = data.__w.data"));
});
