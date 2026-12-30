// Which button code can run in the preview: simple JavaScript, `data` and Widget Ids run;
// code that calls the Bloxd API (uiLib, api, playerId...) is detected and skipped.
const test = require("node:test");
const assert = require("node:assert/strict");
const { P, W } = require("./helpers");

const CASES = [
  ['hello.textColor = "red";', ["hello"], false],
  ["data.counter++\nbar.fraction = data.counter/100", ["bar"], false],
  ["data.x = Math.max(0, Math.min(1, data.x + 1));", [], false],
  ["const a = 2; data.y = a * 3;", [], false],
  ["[1,2].forEach((v) => { data.z = v; });", [], false],
  ["data.p = { a: 1, b: 2 }.a;", [], false],
  ["data.s = `total ${data.count + 1}`;", [], false],
  ["// uiLib.close(playerId)\ndata.k = 1;", [], false],
  ['data.q = "uiLib.close(playerId)";', [], false],
  ["try { data.a = 1 } catch (err) { data.b = err }", [], false],
  ["const f = function (q) { return q * 2 }; data.r = f(3);", [], false],
  ["const n = 5; data.m = n;", [], false],
  ["uiLib.close(playerId);", [], true],
  ["data._x = true; if (data._x) uiLib.close(playerId);", [], true],
  ['api.broadcastMessage("hi");', [], true],
  ["data.n = 1; world.getTime();", [], true],
  ["data.t = `${api.getTime()}`;", [], true],
  ['hello.text = "a" + unknownThing;', ["hello"], true],
  ["data.v = 1e3 + x.y;", [], true],
];

for (const [code, ids, expected] of CASES) {
  test(`usesBloxdApi(${JSON.stringify(code)}) is ${expected}`, () => {
    assert.equal(P.usesBloxdApi(code, ids), expected);
  });
}

test("empty code does not use the API", () => {
  assert.equal(P.usesBloxdApi("", []), false);
  assert.equal(P.usesBloxdApi("   ", []), false);
});

test("validateNode warns on API code in a button action, not on simple code", () => {
  const issuesFor = (code) => {
    const n = W.createNode("Button");
    n.props.onClick = code; // the button's "Action (code)" property
    return P.validateNode(n, []).filter((i) => i.key === "onClick");
  };
  assert.equal(issuesFor("data.a = 1;").length, 0);
  assert.equal(issuesFor("uiLib.close(playerId);").length, 1);
});

test("a ProgressBar with a Widget Id reads bar.fraction in the generated script", () => {
  const { C } = require("./helpers");
  const project = P.normalize({ name: "bar", root: { type: "Root", children: [] } });
  const win = W.createNode("Window");
  const bar = W.createNode("ProgressBar");
  bar.props.widgetId = "bar";
  win.children.push(bar);
  project.root.children.push(win);
  const out = C.generate(project);
  assert.match(out, /liveNum\(data\.__w\.bar\.fraction, data\.\w+\)/);
  assert.match(out, /function liveNum\(/);
  assert.match(out, /__w: \{ bar: \{\} \}/);
});

test("the preview's window cross receives clicks (pointer-events not none)", () => {
  const fs = require("fs");
  const path = require("path");
  const css = fs.readFileSync(path.join(__dirname, "..", "assets", "styles.css"), "utf8");
  const rule = css.match(/#screen \.bui-win-close \{[^}]*\}/);
  assert.ok(rule, "rule for .bui-win-close");
  assert.doesNotMatch(rule[0], /pointer-events:\s*none/);
});

test("a ProgressBar's fillColor colours the fill; empty keeps the theme colour", () => {
  const { C } = require("./helpers");
  const make = (fillColor) => {
    const project = P.normalize({ name: "bar", root: { type: "Root", children: [] } });
    const win = W.createNode("Window");
    const bar = W.createNode("ProgressBar");
    if (fillColor !== undefined) bar.props.fillColor = fillColor;
    win.children.push(bar);
    project.root.children.push(win);
    return C.generate(project);
  };
  const fillOf = (out) => out.split("ui.box({").slice(1).map((b) => b.split("});")[0]).find((b) => /Math\.round\(/.test(b));
  assert.match(fillOf(make("#00ff00")), /color: "#00ff00"/);
  assert.match(fillOf(make()), /color: "#[0-9a-f]{6}"/);
  assert.doesNotMatch(fillOf(make("")), /color: "#00ff00"/);
});

test("a ProgressBar's own background colours the track, not the fill", () => {
  const { C } = require("./helpers");
  const project = P.normalize({ name: "bar", root: { type: "Root", children: [] } });
  const win = W.createNode("Window");
  const bar = W.createNode("ProgressBar");
  bar.props.bgColor = "#ffffff";
  win.children.push(bar);
  project.root.children.push(win);
  const out = C.generate(project);
  const boxes = out.split("ui.box({").slice(1).map((b) => b.split("});")[0]);
  const fill = boxes.find((b) => /Math\.round\(/.test(b));
  assert.ok(fill, "fill box");
  assert.match(fill, /color: "#[0-9a-f]{6}"/);
  assert.doesNotMatch(fill, /#ffffff/);
  const track = boxes.find((b) => /width: 220,/.test(b) && /#ffffff/.test(b));
  assert.ok(track, "track is white");
});

test("the properties panel body can shrink and scroll (Advanced stays reachable)", () => {
  const fs = require("fs");
  const path = require("path");
  const css = fs.readFileSync(path.join(__dirname, "..", "assets", "styles.css"), "utf8");
  const rule = css.match(/#inspBody \{ flex[^}]*\}/);
  assert.ok(rule, "rule for #inspBody");
  assert.match(rule[0], /min-height:\s*0/);
  assert.match(rule[0], /overflow:\s*auto/);
  // The body must catch the pointer (wheel scroll) and the section titles must be clickable.
  assert.match(css, /#inspBody \{ pointer-events: auto; \}/);
  assert.match(css, /#inspector :is\([^)]*summary[^)]*\)[^{]*\{ pointer-events: auto; \}/);
});

test("menu names in the dropdown have no number; a right click opens the menu's properties", () => {
  const fs = require("fs");
  const path = require("path");
  const app = fs.readFileSync(path.join(__dirname, "..", "assets", "app.js"), "utf8");
  assert.doesNotMatch(app, /\(cur \+ 1\) \+ " "/);
  assert.doesNotMatch(app, /\(i \+ 1\) \+ " " \+ displayName/);
  assert.match(app, /function openMenuProps\(menu\)/);
  assert.match(app, /oncontextmenu = \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); openMenuProps\(c\)/);
});

function menuScript(menus) {
  const { C } = require("./helpers");
  const root = menus.map((m) => m);
  return C.generate(P.normalize({ name: "m", root: { type: "Root", children: root } }));
}
function menuNode(title, props) {
  const m = W.createNode("Menu");
  m.props.title = title;
  m.props.command = "";
  Object.assign(m.props, props || {});
  const win = W.createNode("Window");
  m.children.push(win);
  return m;
}

test("the first menu opens with /ui by default; a menu can get its own command", () => {
  const a = menuNode("Accueil");
  a.props.command = "ui";
  const b = menuNode("Options", { command: "options" });
  const out = menuScript([a, b]);
  assert.match(out, /command\.trim\(\) === "ui"/);
  assert.match(out, /command\.trim\(\) === "options"/);
});

test("opening code defines callbacks that run before the generated ones (playerCommand can stop them)", () => {
  const a = menuNode("Accueil", { command: "ui" });
  const b = menuNode("Options", { command: "", openCode: 'if (command === "shop") { openMenu(playerId); return true; }' });
  const out = menuScript([a, b]);
  assert.match(out, /const __menu0 = \(function \(openMenu\) \{/);
  assert.match(out, /if \(command === "shop"\) \{ openMenu\(playerId\); return true; \}/);
  assert.match(out, /playerCommand = \(\.\.\.args\) => \{\n  if \(__runMenus\("playerCommand", args\)\) return true;/);
  assert.match(out, /const __prev_playerCommand = typeof playerCommand === "function" \? playerCommand : undefined;/);
});

test("a menu's onPlayerJoin is merged with the generated one (not replacing it)", () => {
  const b = menuNode("Options", { command: "", openCode: 'onPlayerJoin = (id) => { api.setClientOption(id, "customButtons", []); };' });
  const out = menuScript([b]);
  assert.match(out, /let onPlayerJoin;/);
  assert.match(out, /return \{ onPlayerJoin, __setPlayer: \(p\) => \{ playerId = p; \} \};/);
  assert.match(out, /const __prev_onPlayerJoin = typeof onPlayerJoin === "function" \? onPlayerJoin : undefined;/);
  assert.match(out, /onPlayerJoin = \(\.\.\.args\) => \{/);
  assert.match(out, /uiLib\.onPlayerJoin\(playerId\)/);
});

test("a command used by two menus is kept for the first one only, with a warning", () => {
  const { C } = require("./helpers");
  const a = menuNode("A", { command: "ui" });
  const b = menuNode("B", { command: "ui" });
  const out = menuScript([a, b]);
  assert.equal(out.split('command.trim() === "ui"').length - 1, 1);
  assert.match(out, /déjà utilisée/);
  void C;
});

// Runs the generated script (import line replaced by a fake uiLib) and checks the menu's buttons.
test("runtime: a menu's onPlayerPressedButton(player, id) opens the menu with playerId = player; onPlayerJoin keeps the generated behaviour", () => {
  const vm = require("node:vm");
  const { C } = require("./helpers");
  const menu = menuNode("Options", {
    command: "",
    openCode: [
      'onPlayerPressedButton = (player, id) => {',
      '  if (id === "ui") openMenu(playerId);',
      '};',
      'onPlayerJoin = (id) => {',
      '  api.setClientOption(id, "customButtons", [{ id: "ui", icon: "Book", keycode: "KeyE", description: "Open UI test" }]);',
      '};',
    ].join("\n"),
  });
  const src = C.generate(P.normalize({ name: "run", root: { type: "Root", children: [menu] } }))
    .replace(/^import \{ uiLib \} from .*$/m, "")
    .replace(/^uiLib\.setup\(.*$/m, "");
  const calls = { open: [], close: 0, joined: [], options: [] };
  const uiLib = {
    open: (p, page) => calls.open.push([p, page]),
    close: () => { calls.close++; },
    isOpen: () => false,
    page: () => {},
    onPlayerJoin: (p) => calls.joined.push(p),
    onPlayerLeave() {}, onPlayerClick() {}, onPlayerClickUp() {}, onPlayerChat() { return false; }, tick() {},
  };
  const api = { setClientOption: (id, key, value) => calls.options.push([id, key, value]) };
  const ctx = vm.createContext({ uiLib, api, console });
  vm.runInContext(src, ctx);
  // A press of the custom button (id "ui") by player "P1".
  ctx.onPlayerPressedButton("P1", "ui");
  assert.deepEqual(calls.open.map((c) => c[0]), ["P1"], "menu opened for the player");
  assert.ok(calls.open[0][1].startsWith("menu_"));
  // Another button does nothing.
  ctx.onPlayerPressedButton("P1", "other");
  assert.equal(calls.open.length, 1);
  // Joining: the custom button is set, and uiLib still gets the join (generated behaviour kept).
  ctx.onPlayerJoin("P2");
  assert.equal(calls.options.length, 1);
  assert.equal(calls.options[0][0], "P2");
  assert.deepEqual(calls.joined, ["P2"]);
});
