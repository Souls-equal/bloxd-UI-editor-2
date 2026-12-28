const test = require("node:test");
const assert = require("node:assert/strict");
const { W, P, C } = require("./helpers");

function sample() {
  const win = W.createNode("Window");
  win.props.title = "Test";
  const sl = W.createNode("SliderFloat");
  sl.props.label = "Vitesse"; sl.props.state = "vitesse";
  const hidden = W.createNode("Text");
  hidden.props.text = "CACHE"; hidden.hidden = true;
  const shown = W.createNode("Text");
  shown.props.text = "VISIBLE";
  win.children.push(sl, hidden, shown);
  return P.normalize({ name: "T", root: { type: "Root", children: [win] } });
}

test("generated script loads both imgui.js and imguitree.js, with Fragment", () => {
  const code = C.generate(sample());
  assert.match(code, /const ImGui = require\("\.\/imgui\.js"\);/);
  assert.match(code, /const \{ Fragment, h, render \} = ImGuiTree;/);
});

test("hidden nodes are not emitted, visible ones are", () => {
  const code = C.generate(sample());
  assert.ok(!code.includes("CACHE"));
  assert.ok(code.includes("VISIBLE"));
});

test("state binding emits onChange and data initialisation", () => {
  const code = C.generate(sample());
  assert.match(code, /vitesse: 0\.5/);
  assert.match(code, /onChange: \(v\) => \{ data\.vitesse = v; \}/);
});

test("generated script parses as JavaScript body", () => {
  const code = C.generate(sample());
  assert.doesNotThrow(() => new Function("api", code));
});

test("window pos is emitted as options.pos when it differs from default", () => {
  const p = sample();
  p.root.children[0].props.options.pos = [0.5, -0.25];
  const code = C.generate(p);
  assert.match(code, /pos: \[0\.5, -0\.25\]/);
  const p2 = sample();
  assert.doesNotMatch(C.generate(p2), /pos: \[/);
});

test("window flags draggable/resizable/collapsible are always written explicitly", () => {
  const code = C.generate(sample());
  assert.match(code, /draggable: true/);
  assert.match(code, /resizable: true/);
  assert.match(code, /collapsible: true/);
});

test("generated script actually runs: tick renders, state binding updates data", () => {
  const vm = require("vm");
  const rendered = [];
  let players = ["p1"];
  const ctx = {
    api: { getPlayerIds: () => players, getEntitiesInRect: () => [] },
    require: (m) => {
      if (/imgui\.js$/.test(m)) {
        return class {
          constructor(id, opts) { this.id = id; this.opts = opts; this.isOpen = true; }
          pinPlayer() {} toggle() {} destroy() {}
        };
      }
      return {
        Fragment: "Fragment",
        h: (type, props, ...children) => ({ type, props, children }),
        render: (ui, tree) => rendered.push({ ui, tree }),
      };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(C.generate(sample()), ctx);

  ctx.tick(0.05);
  assert.equal(rendered.length, 1, "tick renders once per open GUI");
  const win = rendered[0].tree;
  assert.equal(win.type, "Window");
  const slider = win.children.find((c) => c.type === "SliderFloat");
  assert.ok(slider, "slider is part of the tree");
  assert.equal(typeof slider.props.onChange, "function");

  slider.props.onChange(0.75);
  assert.equal(ctx.getGui("p1").data.vitesse, 0.75, "onChange writes to data.<state>");

  players = [];
  ctx.onPlayerLeave("p1");
  ctx.tick(0.05);
  assert.equal(rendered.length, 1, "player left: no more rendering");
});
