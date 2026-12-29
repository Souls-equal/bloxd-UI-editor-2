const test = require("node:test");
const assert = require("node:assert/strict");
const { W, P } = require("./helpers");

function tree() {
  const win = W.createNode("Window");
  const sec = W.createNode("Section");
  const txt = W.createNode("Text");
  sec.children.push(txt);
  win.children.push(sec, W.createNode("Button"));
  return { type: "Root", children: [win] };
}

test("normalize accepts v1 project (no version, no flags) and upgrades it", () => {
  const legacy = { name: "Old", root: { type: "Root", children: [{ id: "a", type: "Window", props: { title: "T" }, children: [{ id: "b", type: "Text", props: { text: "x" } }] }] } };
  const p = P.normalize(legacy);
  assert.equal(p.version, 3);
  assert.equal(p.name, "Old");
  assert.equal(p.gui.style.fontMode, "sans");
  // The top-level window became a menu of its own, with the same id.
  assert.equal(p.root.children[0].type, "Menu");
  assert.equal(p.root.children[0].id, "a");
  assert.equal(p.root.children[0].children[0].children.length, 1);
  assert.equal(p.root.children[0].children[0].children[0].children, undefined);
  // The window has its own id, different from its menu's.
  assert.notEqual(p.root.children[0].children[0].id, "a");
});

test("normalize rejects garbage", () => {
  assert.throws(() => P.normalize({}), /invalide/);
  assert.throws(() => P.normalize(null), /invalide/);
});

test("moveNode before/after/inside and cycle refusal", () => {
  const r = tree();
  const win = r.children[0];
  const btn = win.children[1];
  const sec = win.children[0];
  const txt = sec.children[0];
  assert.equal(P.moveNode(r, btn.id, sec.id, "before"), true);
  assert.deepEqual(win.children.map((c) => c.type), ["Button", "Section"]);
  assert.equal(P.moveNode(r, sec.id, txt.id, "inside"), false, "text is not a container");
  assert.equal(P.moveNode(r, win.id, sec.id, "inside"), false, "cannot drop a parent inside its child");
  assert.equal(P.moveNode(r, sec.id, sec.id, "after"), false);
  assert.equal(P.moveNode(r, btn.id, sec.id, "inside"), true);
  assert.deepEqual(sec.children.map((c) => c.type), ["Text", "Button"]);
});

test("cloneWithNewIds gives fresh ids to whole subtree", () => {
  const r = tree();
  const copy = P.cloneWithNewIds(r.children[0]);
  const ids = new Set();
  P.walk(r, (n) => ids.add(n.id));
  P.walk(copy, (n) => { assert.equal(ids.has(n.id), false); });
});

test("wrapInContainer groups a node", () => {
  const r = tree();
  const txt = r.children[0].children[0].children[0];
  const g = W.createNode("Group");
  assert.equal(P.wrapInContainer(r, txt.id, g), true);
  assert.equal(r.children[0].children[0].children[0].type, "Group");
  assert.equal(g.children[0].id, txt.id);
});

test("validation: invalid vector, bad enum, reversed range, bad code", () => {
  const sl = W.createNode("SliderFloat");
  sl.props.min = 5; sl.props.max = 1;
  let issues = P.validateNode(sl);
  assert.ok(issues.some((i) => i.key === "max" && i.level === "error"));

  const win = W.createNode("Window");
  win.props.options.size = [0, 2];
  issues = P.validateNode(win);
  assert.ok(issues.some((i) => i.key === "options.size" && i.level === "error"));

  const btn = W.createNode("Button");
  btn.props.onClick = "if (";
  issues = P.validateNode(btn);
  assert.ok(issues.some((i) => i.key === "onClick" && i.level === "error"));
  btn.props.onClick = "data.x = 1;";
  assert.equal(P.validateNode(btn).length, 0);

  const sc = W.createNode("StyleColor");
  sc.props.name = "Nope";
  assert.ok(P.validateNode(sc).some((i) => i.key === "name"));
});

test("validation: duplicate widgetId is flagged on both nodes", () => {
  const r = tree();
  const [a, b] = [r.children[0].children[0], r.children[0].children[1]];
  a.props.widgetId = "same"; b.props.widgetId = "same";
  const project = P.normalize({ root: r });
  const map = P.validateProject(project);
  const hits = Object.keys(map).filter((id) => map[id].some((i) => /dupliqué/.test(i.msg)));
  assert.equal(hits.length, 2);
});

test("groupOfProp classifies properties into the six inspector groups", () => {
  const win = W.WIDGETS.Window, btn = W.WIDGETS.Button, sl = W.WIDGETS.SliderFloat;
  const g = (meta, key) => P.groupOfProp(meta, meta.props.find((p) => p.key === key));
  assert.equal(g(win, "widgetId"), "general");
  assert.equal(g(win, "options.pos"), "position");
  assert.equal(g(win, "options.size"), "position");
  assert.equal(g(win, "title"), "text");
  assert.equal(g(win, "options.collapsible"), "behavior");
  assert.equal(g(btn, "onClick"), "behavior");
  assert.equal(g(sl, "min"), "behavior");
  const child = W.WIDGETS.Child;
  assert.equal(g(child, "bg"), "appearance");
  const every = new Set();
  Object.keys(W.WIDGETS).forEach((t) => W.WIDGETS[t].props.forEach((p) => every.add(P.groupOfProp(W.WIDGETS[t], p))));
  assert.ok([...every].every((x) => P.GROUPS.some((gr) => gr.id === x)));
});

test("History: undo/redo and coalescing of same-key edits", () => {
  const h = new P.History(10, 600);
  h.record("s0", null, 0);
  assert.equal(h.undo("s1"), "s0");
  assert.equal(h.redo("s0"), "s1");
  // typing: three quick edits share one undo step
  const h2 = new P.History(10, 600);
  assert.equal(h2.record("a", "type:x", 0), true);
  assert.equal(h2.record("b", "type:x", 100), false);
  assert.equal(h2.record("c", "type:x", 200), false);
  assert.equal(h2.past.length, 1);
  assert.equal(h2.undo("d"), "a");
  assert.equal(h2.canUndo, false);
  // a new edit clears redo
  h2.record("e", null, 300);
  assert.equal(h2.canRedo, false);
  // limit
  const h3 = new P.History(2, 0);
  h3.record("1", null, 0); h3.record("2", null, 1); h3.record("3", null, 2);
  assert.deepEqual(h3.past, ["2", "3"]);
});

test("v1 flat dotted prop keys are migrated to nested props", () => {
  const p = P.normalize({ root: { type: "Root", children: [{ id: "w", type: "Window", props: { title: "A", "options.size": [3, 4] } }] } });
  const win = p.root.children[0].children[0];
  assert.deepEqual(win.props.options.size, [3, 4]);
  assert.equal(win.props["options.size"], undefined);
});

test("new Window gets nested default options", () => {
  const w = W.createNode("Window");
  assert.deepEqual(w.props.options.size, [2.42, 1.8]);
  assert.equal(w.props.options.collapsible, true);
});

test("a project saved with a duplicate id (menu and window sharing one) is repaired on load", () => {
  const p = P.normalize({ root: { type: "Root", children: [
    { id: "m1", type: "Menu", props: { title: "M" }, children: [{ id: "m1", type: "Window", props: { title: "W" }, children: [] }] },
  ] } });
  const ids = [];
  P.walk(p.root, (n) => { if (n !== p.root) ids.push(n.id); });
  assert.equal(new Set(ids).size, ids.length, "all ids are unique");
  assert.equal(p.root.children[0].id, "m1", "the menu keeps its id");
});
