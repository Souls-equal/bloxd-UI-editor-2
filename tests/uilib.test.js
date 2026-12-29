// Generated script = real uiLib 1.2.1 + the generated index.js, run as ES modules.
// The page drawing functions are captured, then driven with a fake `ui` that records
// the primitives they draw (ui.box / ui.text / ui.input), and clicks are simulated.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { W, P, C } = require("./helpers");

const LIB = path.join(__dirname, "..", "lib", "uiLib-1.2.1.js");
const CALLBACKS = ["tick", "playerCommand", "onPlayerJoin", "onPlayerLeave", "onPlayerClick", "onPlayerClickUp", "onPlayerChat"];

// ---- project builders -------------------------------------------
function win(title, children, pos, size) {
  const w = W.createNode("Window");
  w.props.title = title;
  if (pos) W.setProp(w.props, "options.pos", pos);
  if (size) W.setProp(w.props, "options.size", size);
  w.children.push(...children);
  return w;
}
function node(type, props, children) {
  const n = W.createNode(type);
  Object.assign(n.props, props || {});
  if (children) n.children.push(...children);
  return n;
}
function project(children) {
  return P.normalize({ name: "Test", root: { type: "Root", children } });
}

// ---- running the generated script --------------------------------
async function load(proj) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uilib-test-"));
  fs.copyFileSync(LIB, path.join(dir, "ui.js"));
  fs.writeFileSync(path.join(dir, "index.js"), C.generate(proj));
  for (const k of CALLBACKS) globalThis[k] = undefined;
  const lib = await import(pathToFileURL(path.join(dir, "ui.js")).href);
  const pages = {};
  const orig = lib.uiLib.page;
  lib.uiLib.page = (name, fn, opts) => { pages[name] = fn; return orig(name, fn, opts); };
  await import(pathToFileURL(path.join(dir, "index.js")).href);
  lib.uiLib.page = orig;
  return { pages, dir };
}

// Fake ui: records what a page draws.
function draw(pages, pageId, player) {
  const calls = [];
  const ui = {
    box: (o) => calls.push(Object.assign({ t: "box" }, o)),
    text: (s, o) => calls.push(Object.assign({ t: "text", text: s }, o)),
    input: (o) => calls.push(Object.assign({ t: "input" }, o)),
    clip: () => {},
  };
  pages[pageId](ui, player || "p1");
  return calls;
}
const texts = (calls) => calls.filter((c) => c.t === "text").map((c) => c.text);
const boxes = (calls) => calls.filter((c) => c.t === "box");

// The box that contains the centre of a text: where the user clicks to hit that label.
function clickText(calls, label) {
  const t = calls.find((c) => c.t === "text" && c.text === label);
  assert.ok(t, `no text "${label}" drawn`);
  const hit = boxes(calls).filter((b) => b.onClick && Math.abs(b.x + b.width / 2 - t.x) < 2 && Math.abs(b.y + b.height / 2 - t.y) < 2);
  assert.ok(hit.length >= 1, `no clickable box under "${label}"`);
  hit[hit.length - 1].onClick();
}

test("the script imports uiLib and uses no ImGui any more", () => {
  const code = C.generate(project([win("A", [node("Text", { text: "Bonjour" })])]));
  assert.match(code, /import \{ uiLib \} from "\.\/ui\.js";/);
  assert.match(code, /uiLib\.setup\(\{ quality: 3 \}\);/);
  assert.doesNotMatch(code, /imgui|ImGui/i);
  for (const cb of ["tick", "onPlayerClick", "onPlayerChat", "playerCommand"]) assert.match(code, new RegExp(cb + " = "));
});

test("the generated module loads and draws a window with its text, centred on screen", async () => {
  const home = win("Accueil", [node("Text", { text: "Bonjour Bloxd" })], [0, 0], [2.42, 1.8]);
  const { pages } = await load(project([home]));
  const calls = draw(pages, Object.keys(pages)[0]);
  assert.ok(texts(calls).includes("Accueil"), "title drawn");
  assert.ok(texts(calls).includes("Bonjour Bloxd"), "text drawn");
  const frame = boxes(calls)[0];
  assert.equal(Math.round(frame.x + frame.width / 2), 800);
  assert.equal(Math.round(frame.y + frame.height / 2), 500);
});

test("a Button with goto opens the target menu when clicked", async () => {
  const target = win("Deux", [node("Text", { text: "Page deux" })]);
  const first = win("Un", [node("Button", { label: "Aller", goto: target.id })]);
  const { pages } = await load(project([first, target]));
  const calls = draw(pages, first.id);
  const btn = boxes(calls).find((b) => b.opens === target.id);
  assert.ok(btn, "button box has opens = target page");
  assert.ok(texts(calls).includes("Aller"));
});

test("a Button action runs on click and changes what is drawn", async () => {
  const b = node("Button", { label: "Compter", onClick: "data.n = (data.n || 0) + 1;" });
  const w = win("Compteur", [b, node("InputInt", { label: "n", value: 0, state: "n" })]);
  const { pages } = await load(project([w]));
  const calls = draw(pages, w.id);
  clickText(calls, "Compter");
  assert.ok(texts(draw(pages, w.id)).includes("1"));
});

test("a checkbox toggles its state on click and shows the mark", async () => {
  const cb = node("Checkbox", { label: "Activé", checked: false, state: "actif" });
  const w = win("Options", [cb]);
  const { pages } = await load(project([w]));
  assert.ok(!texts(draw(pages, w.id)).includes("✓"));
  // The check box is the 24 px square; its label sits beside it, not under the pointer.
  boxes(draw(pages, w.id)).find((b) => b.onClick && b.width === 24).onClick();
  assert.ok(texts(draw(pages, w.id)).includes("✓"));
});

test("slider − and + move the value and stop at min and max", async () => {
  const s = node("SliderFloat", { label: "Vitesse", value: 0.5, min: 0, max: 1, step: 0.25, state: "vitesse" });
  const w = win("Réglages", [s]);
  const { pages } = await load(project([w]));
  const value = () => texts(draw(pages, w.id)).find((t) => /^\d/.test(t));
  assert.equal(value(), "0.5");
  // "+" is the only text of its kind: click it three times, it stops at max.
  for (let i = 0; i < 3; i++) clickText(draw(pages, w.id), "+");
  assert.equal(value(), "1.0");
  for (let i = 0; i < 10; i++) clickText(draw(pages, w.id), "−");
  assert.equal(value(), "0.0");
});

test("a text input receives what the player types", async () => {
  const inp = node("InputText", { label: "Pseudo", value: "", state: "pseudo" });
  const w = win("Profil", [inp, node("Text", { text: "x" })]);
  const { pages } = await load(project([w]));
  const calls = draw(pages, w.id);
  const field = calls.find((c) => c.t === "input");
  assert.ok(field, "ui.input drawn");
  field.onText("Arena");
  assert.ok(texts(draw(pages, w.id)).includes("Arena"));
});

test("a window grows to hold its content: every box stays inside it, nothing scrolls", async () => {
  const kids = [];
  for (let i = 0; i < 12; i++) kids.push(node("Button", { label: "Bouton " + i }));
  const w = win("Long", kids, [0, 0], [2.42, 0.6]);
  const { pages } = await load(project([w]));
  const bs = boxes(draw(pages, w.id));
  const frame = bs[0];
  assert.ok(frame.height > 0.6 * 200, "frame taller than the declared size");
  for (const b of bs.slice(1)) {
    assert.ok(b.y >= frame.y - 0.5 && b.y + b.height <= frame.y + frame.height + 0.5, "box inside frame vertically");
    assert.ok(b.x >= frame.x - 0.5 && b.x + b.width <= frame.x + frame.width + 0.5, "box inside frame horizontally");
  }
});

test("a child panel with a fixed size grows to hold its texts", async () => {
  const panel = node("Child", { size: [0, 0.2] }, [node("Text", { text: "L1" }), node("Text", { text: "L2" }), node("Text", { text: "L3" }), node("Text", { text: "L4" })]);
  const w = win("P", [panel]);
  const { pages } = await load(project([w]));
  const calls = draw(pages, w.id);
  const bg = boxes(calls).find((b, i) => i > 1 && !b.onClick);
  const last = calls.filter((c) => c.t === "text" && c.text === "L4")[0];
  assert.ok(bg && last.y <= bg.y + bg.height, "last line inside the panel");
});

test("tabs draw only the selected tab's content", async () => {
  const tabs = node("TabBar", {}, [
    node("Tab", { label: "Un" }, [node("Text", { text: "Contenu A" })]),
    node("Tab", { label: "Deux" }, [node("Text", { text: "Contenu B" })]),
  ]);
  const w = win("Onglets", [tabs]);
  const { pages } = await load(project([w]));
  let t = texts(draw(pages, w.id));
  assert.ok(t.includes("Contenu A") && !t.includes("Contenu B"));
  clickText(draw(pages, w.id), "Deux");
  t = texts(draw(pages, w.id));
  assert.ok(t.includes("Contenu B") && !t.includes("Contenu A"));
});

test("several top-level windows become pages, the first one opens with /ui", async () => {
  const a = win("A", [node("Text", { text: "a" })]);
  const b = win("B", [node("Text", { text: "b" })]);
  const { pages } = await load(project([a, b]));
  assert.deepEqual(Object.keys(pages), [a.id, b.id]);
  const code = C.generate(project([a, b]));
  assert.ok(code.includes(`uiLib.open(playerId, ${JSON.stringify(a.id)})`));
});

test("several windows of one menu are drawn on the same page", async () => {
  const a = win("A", [node("Text", { text: "a" })], [-1, 0], [2, 1]);
  const b = win("B", [node("Text", { text: "b" })], [1, 0], [2, 1]);
  const menu = P.normalize({ name: "M", root: { type: "Root", children: [] } });
  menu.root.children.push(W.createNode("Menu"));
  menu.root.children[0].children.push(a, b);
  menu.root.children[0].props.title = "Menu";
  const { pages } = await load(menu);
  assert.deepEqual(Object.keys(pages), [menu.root.children[0].id]);
  const texts_ = texts(draw(pages, menu.root.children[0].id));
  assert.ok(texts_.includes("a") && texts_.includes("b"), "both windows are drawn");
});

test("widgets uiLib cannot show are listed in the script header", () => {
  const code = C.generate(project([win("W", [node("StyleColor", {}, [node("Text", { text: "t" })]), node("Tooltip", { text: "x" })])]));
  assert.match(code, /Non pris en charge par uiLib/);
  assert.match(code, /Couleur de style/);
});

test("every editor widget draws without error", async () => {
  const types = Object.keys(W.WIDGETS).filter((t) => t !== "Window" && t !== "Menu" && t !== "Root");
  const kids = types.map((t) => {
    const n = W.createNode(t);
    if (W.WIDGETS[t].container) n.children.push(node("Text", { text: "in " + t }));
    return n;
  });
  const w = win("Tout", kids, [0, 0], [2.42, 1.8]);
  const { pages } = await load(project([w]));
  const calls = draw(pages, w.id);
  assert.ok(calls.length > types.length, "something is drawn for each widget");
});

test("a long text wraps inside its window; the window stays on screen", async () => {
  const long = "Test ".repeat(200);
  const w = win("Long texte", [node("Text", { text: long })], [0, 0], [2.42, 1.8]);
  const { pages } = await load(project([w]));
  const calls = draw(pages, w.id);
  const frame = boxes(calls)[0];
  assert.equal(frame.width, 484, "window keeps its declared width");
  assert.ok(frame.x >= 0 && frame.x + frame.width <= 1600, "window inside the screen");
  assert.ok(frame.y >= 0 && frame.y + frame.height <= 1000, "window inside the screen (height)");
  const lines = calls.filter((c) => c.t === "text" && c.text.includes("Test"));
  assert.ok(lines.length > 1, "text split into several lines");
  for (const l of lines) {
    assert.ok(l.text.length * 22 * 0.6 <= frame.width - 24 + 0.5, "each line fits in the window");
    assert.ok(l.x >= frame.x && l.x <= frame.x + frame.width, "line starts inside the window");
  }
});
