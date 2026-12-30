// The MCP server, run as a client would run it: JSON-RPC messages on stdin, answers on stdout.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const REPO = path.join(__dirname, "..");
const SERVER = path.join(REPO, "mcp", "server.js");
const DIR = path.join("mcp-projects", "_tests_" + process.pid + "_" + Math.random().toString(36).slice(2, 8));
const FILE = path.join(DIR, "hud.json");

test.after(() => { fs.rmSync(path.join(REPO, DIR), { recursive: true, force: true }); });

// One session: initialize, then the messages. Returns the answer of each message, in order.
function session(messages) {
  const lines = [{ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" }]
    .concat(messages.map((m, i) => Object.assign({ jsonrpc: "2.0", id: i + 1 }, m)));
  const r = spawnSync(process.execPath, [SERVER], { cwd: REPO, input: lines.map((l) => JSON.stringify(l)).join("\n") + "\n", encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const byId = {};
  r.stdout.split("\n").filter(Boolean).forEach((l) => { const m = JSON.parse(l); byId[m.id] = m; });
  const answers = messages.map((_, i) => byId[i + 1]);
  answers.init = byId[0];
  return answers;
}
const call = (name, args) => ({ method: "tools/call", params: { name, arguments: args } });
// The parsed text of a tool answer ({ error } when the tool refused).
function out(res) {
  assert.ok(res, "no answer");
  const text = res.result.content[0].text;
  if (res.result.isError) return { error: text };
  try { return JSON.parse(text); } catch (e) { return text; }
}
const create = (extra = {}) => session([call("project_create", Object.assign({ file: FILE, overwrite: true }, extra))]);

test("protocol: initialize, tools, resources and prompts are listed", () => {
  const a = session([{ method: "tools/list" }, { method: "resources/list" }, { method: "prompts/list" }, { method: "ping" }, { method: "nope/nope" }]);
  assert.equal(a.init.result.serverInfo.name, "bloxd-ui-editor");
  assert.ok(a.init.result.capabilities.tools);
  assert.equal(a.init.result.protocolVersion, "2025-06-18");
  const tools = a[0].result.tools;
  assert.ok(tools.length >= 30);
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length, "tool names are unique");
  tools.forEach((t) => assert.equal(t.inputSchema.type, "object", t.name));
  assert.equal(a[1].result.resources.length, 5);
  assert.deepEqual(a[2].result.prompts.map((p) => p.name).sort(), ["build_interface", "review_project"]);
  assert.deepEqual(a[3].result, {});
  assert.equal(a[4].error.code, -32601);
});

test("a full build: create, add a menu and elements in one batch, validate, generate", () => {
  const a = session([
    call("project_create", { file: FILE, overwrite: true, name: "HUD" }),
    call("batch_apply", { file: FILE, operations: [
      { op: "menu_create", args: { title: "Settings" } },
      { op: "element_add", args: { type: "Text", props: { text: "Hello", widgetId: "hello" } } },
      { op: "element_add", args: { type: "Button", props: { label: "Go", widgetId: "goBtn", onClick: "hello.textColor = \"red\";" } } },
    ] }),
    call("project_summary", { file: FILE }),
    call("project_tree", { file: FILE }),
    call("project_validate", { file: FILE }),
    call("code_generate", { file: FILE, includeScript: true }),
  ]);
  assert.equal(out(a[0]).name, "HUD");
  assert.equal(out(a[1]).results.length, 3);
  const summary = out(a[2]);
  assert.equal(summary.menus.length, 2);
  assert.equal(summary.menus[1].title, "Settings");
  assert.deepEqual(summary.widgetIds.sort(), ["goBtn", "hello"]);
  const tree = out(a[3]);
  assert.match(tree, /Text "Hello" \[.*\] \(widgetId=hello\)/);
  assert.match(tree, /Button "Go" .*\(widgetId=goBtn\)/);
  // Text added at menu level goes into the menu's last window, as in the editor
  assert.match(tree, /Window "My interface"[\s\S]*Text "Hello"/);
  assert.equal(out(a[4]).valid, true);
  const script = out(a[5]).script;
  assert.match(script, /import \{ uiLib \} from "\.\/ui\.js";/);
  assert.match(script, /const hello = data\.__w\.hello;/);
  assert.match(script, /liveColor\(data\.__w\.hello\.textColor/);
});

test("placement: windows only in menus, elements never directly in a Button", () => {
  create();
  const menu = out(session([call("menu_list", { file: FILE })])[0]).menus[0];
  const win = menu.windows[0].id;
  const a = session([
    call("element_add", { file: FILE, type: "Button", props: { label: "B" } }),
    call("element_add", { file: FILE, type: "Window", parentId: win }),
    call("element_add", { file: FILE, type: "Menu" }),
    call("element_add", { file: FILE, type: "Nope" }),
    call("element_add", { file: FILE, type: "Text", parentId: "missing" }),
  ]);
  const button = out(a[0]);
  assert.equal(typeof button.id, "string");
  assert.match(out(a[1]).error, /goes in a Menu/);
  assert.match(out(a[2]).error, /menu_create/);
  assert.match(out(a[3]).error, /Unknown element type/);
  assert.match(out(a[4]).error, /No element with id "missing"/);
  // a Text inside the Button is refused: a Button holds no children
  const b = session([call("element_add", { file: FILE, type: "Text", parentId: button.id })]);
  assert.match(out(b[0]).error, /cannot hold other elements/);
});

test("refusals: unknown properties, bad paths, last menu, confirm", () => {
  create();
  const menu = out(session([call("menu_list", { file: FILE })])[0]).menus[0];
  const a = session([
    call("element_add", { file: FILE, type: "Text", props: { bogus: 1 } }),
    call("element_add", { file: "../outside.json", type: "Text" }),
    call("project_read", { file: ".git/x.json" }),
    call("project_read", { file: "x.txt" }),
    call("menu_delete", { file: FILE, menuId: "unknown" }),
    call("project_delete", { file: FILE }),
    call("element_update", { file: FILE, id: "missing", props: { text: "x" } }),
    call("menu_delete", { file: FILE, menuId: menu.id }),
  ]);
  assert.match(out(a[0]).error, /not a property of Text/);
  assert.match(out(a[1]).error, /outside the repository/);
  assert.match(out(a[2]).error, /\.git folder/);
  assert.match(out(a[3]).error, /must end with \.json/);
  assert.match(out(a[4]).error, /No element with id/);
  assert.match(out(a[5]).error, /confirm/);
  assert.match(out(a[6]).error, /No element with id "missing"/);
  assert.match(out(a[7]).error, /at least one menu/);
});

test("argument checks happen before anything runs", () => {
  const a = session([
    call("project_read", {}),
    call("project_read", { file: 3 }),
    call("project_read", { file: FILE, extra: true }),
    call("element_describe", { type: "Button", language: "de" }),
  ]);
  assert.match(out(a[0]).error, /Missing required argument: file/);
  assert.match(out(a[1]).error, /must be of type string/);
  assert.match(out(a[2]).error, /Unknown argument: extra/);
  assert.match(out(a[3]).error, /must be one of: en, fr/);
});

test("batch_apply saves nothing when one operation fails", () => {
  create();
  const before = fs.readFileSync(path.join(REPO, FILE), "utf8");
  const a = session([call("batch_apply", { file: FILE, operations: [
    { op: "menu_create", args: { title: "Temp" } },
    { op: "element_add", args: { type: "Button", parentId: "does-not-exist" } },
  ] })]);
  assert.match(out(a[0]).error, /Operation 1 .*nothing was saved/);
  assert.equal(fs.readFileSync(path.join(REPO, FILE), "utf8"), before);
});

test("element edits: update, window geometry, move, duplicate, find, delete", () => {
  create();
  const first = out(session([call("element_add", { file: FILE, type: "Text", props: { text: "A" } })])[0]);
  const second = out(session([call("element_add", { file: FILE, type: "Text", props: { text: "B" } })])[0]);
  const a = session([
    call("element_update", { file: FILE, id: first.id, props: { textColor: "#ff0000", text: "Alpha" } }),
    call("element_get", { file: FILE, id: first.id }),
    call("element_set_window", { file: FILE, id: first.parentId, x: 0.5, width: 3 }),
    call("element_move", { file: FILE, id: second.id, targetId: first.id, position: "before" }),
    call("element_duplicate", { file: FILE, id: first.id }),
    call("element_find", { file: FILE, text: "alpha" }),
    call("element_delete", { file: FILE, id: first.id }),
    call("element_find", { file: FILE, type: "Text" }),
  ]);
  const upd = out(a[0]);
  assert.deepEqual(upd.issues, []);
  assert.equal(out(a[1]).node.props.textColor, "#ff0000");
  assert.equal(out(a[1]).node.props.text, "Alpha");
  const win = out(a[2]);
  assert.deepEqual(win.position, [0.5, 0]);
  assert.deepEqual(win.size, [3, 1.8]);
  assert.equal(out(a[3]).position, "before");
  assert.ok(out(a[4]).id);
  assert.equal(out(a[5]).length, 2, "the element and its duplicate");
  assert.equal(out(a[6]).deleted, first.id);
  assert.ok(out(a[7]).some((x) => x.id === second.id));
});

test("widget ids: invalid, reserved and duplicate names are reported", () => {
  create();
  const a = session([
    call("batch_apply", { file: FILE, operations: [
      { op: "element_add", args: { type: "Text", props: { text: "x", widgetId: "data" } } },
      { op: "element_add", args: { type: "Text", props: { text: "y", widgetId: "same" } } },
      { op: "element_add", args: { type: "Text", props: { text: "z", widgetId: "same" } } },
    ] }),
    call("widget_ids", { file: FILE }),
    call("project_validate", { file: FILE }),
    call("code_warnings", { file: FILE }),
  ]);
  const ids = out(a[1]);
  assert.deepEqual(ids.widgetIds, ["same", "same"]);
  assert.equal(ids.invalid.length, 1);
  assert.match(ids.invalid[0], /^data/);
  const v = out(a[2]);
  assert.equal(v.valid, false);
  assert.ok(v.items.some((i) => i.key === "widgetId"));
  assert.match(out(a[3]).warnings.join(" "), /data/);
});

test("element_describe lists every property with its kind and the code properties", () => {
  const a = session([call("element_describe", { type: "Button" }), call("element_describe", { type: "ArrowButton" })]);
  const d = out(a[0]);
  const keys = d.props.map((p) => p.key);
  assert.ok(keys.includes("label") && keys.includes("onClick") && keys.includes("widgetId") && keys.includes("bgColor"));
  assert.deepEqual(d.codeProperties, ["onClick"]);
  assert.equal(d.props.find((p) => p.key === "bgColor").kind, "hexopt");
  assert.deepEqual(out(a[1]).props.find((p) => p.key === "direction").values, ["up", "down", "left", "right"]);
});

test("element_types filters by category and words", () => {
  const a = session([call("element_types", { category: "buttons" }), call("element_types", { search: "slider" })]);
  const buttons = out(a[0]);
  assert.ok(buttons.length >= 5 && buttons.every((t) => t.category === "buttons"));
  assert.ok(out(a[1]).some((t) => t.type === "SliderFloat"));
});

test("French: labels and the default menu title follow the language", () => {
  const a = session([call("element_types", { category: "buttons", language: "fr" }), call("project_create", { file: FILE, overwrite: true, language: "fr" }), call("project_read", { file: FILE, language: "fr" })]);
  assert.ok(out(a[0]).some((t) => t.label === "Bouton"));
  assert.equal(out(a[2]).root.children[0].props.title, "Menu principal");
  create();
  assert.equal(out(session([call("project_read", { file: FILE })])[0]).root.children[0].props.title, "Main menu");
});

test("export and project list", () => {
  create();
  const a = session([
    call("project_export", { file: FILE, out: path.join(DIR, "index.js"), format: "js" }),
    call("project_export", { file: FILE, out: path.join(DIR, "copy.json"), format: "json" }),
    call("project_list", { directory: DIR }),
  ]);
  assert.equal(out(a[0]).format, "js");
  assert.ok(fs.existsSync(path.join(REPO, DIR, "copy.json")));
  const files = out(a[2]).files.map((f) => f.file);
  assert.ok(files.includes(FILE.split(path.sep).join("/")));
});

test("resources and prompts", () => {
  const a = session([
    { method: "resources/read", params: { uri: "bloxd-ui://reference/elements" } },
    { method: "resources/read", params: { uri: "bloxd-ui://nope" } },
    { method: "prompts/get", params: { name: "build_interface", arguments: { file: FILE, description: "A HUD" } } },
    { method: "prompts/get", params: { name: "build_interface", arguments: {} } },
  ]);
  assert.match(a[0].result.contents[0].text, /### Button/);
  assert.equal(a[1].error.code, -32002);
  assert.match(a[2].result.messages[0].content.text, /A HUD/);
  assert.match(a[3].error.message, /Missing prompt argument/);
});
