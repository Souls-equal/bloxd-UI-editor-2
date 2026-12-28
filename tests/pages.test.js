const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { W, P, C } = require("./helpers");

// Two top-level windows = two menus. The Button on menu 1 opens menu 2.
function twoMenus() {
  const m1 = W.createNode("Window");
  m1.props.title = "Menu 1";
  const go = W.createNode("Button");
  go.props.label = "Aller";
  go.props.goto = "";
  const m2 = W.createNode("Window");
  m2.props.title = "Menu 2";
  const t = W.createNode("Text");
  t.props.text = "Page deux";
  m2.children.push(t);
  m1.children.push(go);
  return P.normalize({ name: "Pages", root: { type: "Root", children: [m1, m2] } });
}

function run(project, players) {
  const rendered = [];
  const ctx = {
    api: { getPlayerIds: () => players, getEntitiesInRect: () => [] },
    require: (m) => {
      if (/imgui\.js$/.test(m)) {
        return class {
          constructor(id) { this.id = id; this.isOpen = true; }
          pinPlayer() {} toggle() {} destroy() {}
        };
      }
      return {
        Fragment: "Fragment",
        h: (type, props, ...children) => ({ type, props, children }),
        render: (ui, tree) => rendered.push(tree),
      };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(C.generate(project), ctx);
  return { ctx, rendered };
}

function findButton(tree, label) {
  if (!tree || typeof tree !== "object") return null;
  if (tree.type === "Button" && tree.props.label === label) return tree;
  for (const c of tree.children || []) {
    const f = findButton(c, label);
    if (f) return f;
  }
  return null;
}

test("several top-level windows become pages selected by data.page", () => {
  const project = twoMenus();
  const code = C.generate(project);
  assert.match(code, /const pages = \{/);
  assert.ok(code.includes(JSON.stringify(project.root.children[0].id)));
  assert.match(code, /page: "/);
});

test("a single window keeps the plain buildTree output (no pages)", () => {
  const w = W.createNode("Window");
  const project = P.normalize({ root: { type: "Root", children: [w] } });
  assert.ok(!C.generate(project).includes("const pages"));
});

test("goto button emits data.page and no page-only code is lost", () => {
  const project = twoMenus();
  const m1 = project.root.children[0];
  const btn = m1.children[0];
  btn.props.goto = project.root.children[1].id;
  const code = C.generate(project);
  assert.ok(code.includes(`data.page = ${JSON.stringify(project.root.children[1].id)};`));
});

test("running the script: clicking the goto button shows menu 2, state kept", () => {
  const project = twoMenus();
  const m1 = project.root.children[0];
  const m2 = project.root.children[1];
  m1.children[0].props.goto = m2.id;
  const { ctx, rendered } = run(project, ["p1"]);

  ctx.tick(0.05);
  assert.equal(rendered[0].props.title, "Menu 1", "first menu shown first");

  const { data } = ctx.getGui("p1");
  // Simulate the runtime click: the onClick closure sets data.page.
  findButton(rendered[0], "Aller").props.onClick();
  assert.equal(data.page, m2.id);

  ctx.tick(0.05);
  assert.equal(rendered[1].props.title, "Menu 2", "second menu rendered after navigation");
  assert.equal(ctx.getGui("p1").data.page, m2.id, "navigation state persists between ticks");
});

test("v2 project files keep loading unchanged (nested props, root children)", () => {
  const v2 = {
    version: 2,
    name: "Ancien",
    gui: { style: { fontMode: "sans" } },
    root: {
      type: "Root",
      children: [{
        id: "window-old", type: "Window",
        props: { title: "Ancien menu", options: { size: [2.42, 1.8], pos: [0, 0] } },
        children: [{ id: "text-old", type: "Text", props: { text: "Bonjour" } }],
      }],
    },
  };
  const p = P.normalize(v2);
  assert.equal(p.root.children[0].props.title, "Ancien menu");
  assert.deepEqual(p.root.children[0].props.options.size, [2.42, 1.8]);
  assert.ok(C.generate(p).includes("Ancien menu"));
});
