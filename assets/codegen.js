/* Bloxd UI Editor — Code generator.
 * Turns the editor's UI tree into a ready-to-paste Bloxd.io game script that
 * uses the ImGuiTree library (h / render). No external deps.
 */
(function () {
  const { WIDGETS, getProp } = window.BUI_WIDGETS;
  const IND = "  ";

  // ---- generic JS literal serializer --------------------------------
  function lit(v, indent) {
    indent = indent || "";
    if (v === null || v === undefined) return "null";
    if (Array.isArray(v)) return "[" + v.map((x) => lit(x)).join(", ") + "]";
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (typeof v === "object") {
      const pad = indent + IND;
      const inner = Object.keys(v)
        .map((k) => `${k}: ${lit(v[k], pad)}`)
        .join(",\n" + pad);
      return inner ? `{\n${pad}${inner}\n${indent}}` : "{}";
    }
    return JSON.stringify(v);
  }

  function sanitizeName(raw) {
    if (!raw) return "";
    let s = String(raw).trim().replace(/[^A-Za-z0-9_]/g, "_");
    if (!s) return "";
    if (/^[0-9]/.test(s)) s = "_" + s;
    return s;
  }

  // ---- collect state bindings --------------------------------------
  function collectState(root) {
    const map = new Map();
    (function walk(n) {
      const meta = WIDGETS[n.type];
      if (n.props && n.props.state) {
        const name = sanitizeName(n.props.state);
        if (name && !map.has(name)) {
          const vk = (meta && meta.valueKey) || "value";
          map.set(name, getProp(n.props, vk));
        }
      }
      if (n.children) n.children.forEach(walk);
    })(root);
    return map;
  }

  // ---- per-widget prop emission ------------------------------------
  function defaultFor(meta, p) {
    const d = getProp(meta.defaultProps, p.key);
    if (d !== undefined) return d;
    if (p.default !== undefined) return p.default;
    return undefined;
  }

  function emitPropLines(node, stateName, pad) {
    const meta = WIDGETS[node.type];
    const props = node.props;
    const top = [];
    const opt = [];
    const pushTop = (k, t) => top.push(`${k}: ${t}`);
    const pushOpt = (k, t) => opt.push(`${k}: ${t}`);

    for (const p of meta.props) {
      if (p.key === "state") continue;
      let v = getProp(props, p.key);

      // state binding: skip the literal value, it is supplied via data[name]
      if (stateName && p.key === meta.valueKey) continue;
      if (v === undefined) continue;
      if (v === "") continue; // omit empty strings (empty labels/ids/tooltips)
      if (p.kind === "page") {
        pushTop("onClick", `() => {\n${pad}${IND}  data.page = ${JSON.stringify(v)};\n${pad}${IND}}`);
        continue;
      }
      if (p.kind === "code" && getProp(props, "goto")) continue;

      const target = p.key.indexOf("options.") === 0 ? pushOpt : pushTop;
      const subKey = p.key.indexOf("options.") === 0 ? p.key.slice(8) : p.key;

      if (p.kind === "code") {
        if (v) {
          const body = String(v).split("\n").join("\n" + pad + IND + "  ");
          target(subKey, `() => {\n${pad}${IND}  ${body}\n${pad}${IND}}`);
        }
        continue;
      }
      // Window position and size equal to the editor default are left out (the library uses its own).
      // Other props are always written, so the script states what the editor shows (window flags,
      // labels, values): Bloxd would otherwise use its own defaults.
      if ((p.key === "options.pos" || p.key === "options.size") && isDefault(meta, p, v)) continue;

      switch (p.kind) {
        case "str":
        case "enum":
          target(subKey, JSON.stringify(v));
          break;
        case "num":
          target(subKey, String(v));
          break;
        case "bool":
          target(subKey, v ? "true" : "false");
          break;
        case "arr":
        case "vec2":
        case "vec3":
        case "vec4":
        case "color3":
        case "color4":
          target(subKey, lit(v));
          break;
        default:
          target(subKey, JSON.stringify(v));
      }
    }

    const lines = top.slice();
    if (opt.length) {
      lines.push(`options: { ${opt.join(", ")} }`);
    }
    if (stateName) {
      lines.push(`onChange: (v) => { data.${stateName} = v; }`);
    }
    return lines;
  }

  function isDefault(meta, p, v) {
    const d = defaultFor(meta, p);
    if (d === undefined) return false;
    return JSON.stringify(d) === JSON.stringify(v);
  }

  // ---- recursive h() call ------------------------------------------
  function emitNode(node, pad) {
    const meta = WIDGETS[node.type];
    const stateName = node.props.state ? sanitizeName(node.props.state) : null;
    const lines = emitPropLines(node, stateName, pad + IND);
    const propsText = lines.length
      ? `{\n${pad}${IND}${lines.join(",\n" + pad + IND)}\n${pad}}`
      : "{}";

    let call = `h(${JSON.stringify(node.type)}, ${propsText}`;
    const visibleKids = (node.children || []).filter((c) => !c.hidden);
    if (meta.container && visibleKids.length) {
      const childLines = visibleKids
        .map((c) => emitNode(c, pad + IND))
        .join(",\n");
      call += `,\n${pad}${IND}${childLines}\n${pad}`;
    }
    call += ")";
    return call;
  }

  function emitBuildTree(root, pad) {
    const kids = (root.children || []).filter((c) => !c.hidden);
    if (kids.length === 0) return `${pad}return h(Fragment, null);`;
    if (kids.length === 1) return `${pad}return ${emitNode(kids[0], pad + IND)};`;
    const childLines = kids.map((c) => emitNode(c, pad + IND)).join(",\n");
    return `${pad}return h(Fragment, null,\n${childLines}\n${pad});`;
  }

  // Several top-level windows become pages; data.page selects the one shown.
  function emitPages(pages, pad) {
    const entries = pages
      .map((c) => `${pad}${IND}${JSON.stringify(c.id)}: () => ${emitNode(c, pad + IND + IND)},`)
      .join("\n");
    return `${pad}const pages = {\n${entries}\n${pad}};\n${pad}return (pages[data.page] || pages[${JSON.stringify(pages[0].id)}])();`;
  }
  // ---- top-level generation ----------------------------------------
  function generate(project) {
    const root = project.root;
    const name = project.name || "Mon interface Bloxd";
    const gui = project.gui || defaultGui();
    const state = collectState(root);

    const pages = (root.children || []).filter((c) => !c.hidden);
    const multi = pages.length > 1;
    const build = multi ? emitPages(pages, "    ") : emitBuildTree(root, "    ");

    const stateEntries = [...state.entries()].map(([k, v]) => `      ${k}: ${lit(v)},`);
    if (multi) stateEntries.unshift(`      page: ${JSON.stringify(pages[0].id)},`);
    const stateLines = stateEntries.join("\n");

    const guiOpts = lit(gui, "    ");

    return `// ============================================================
//  ${name}
//  Généré par Bloxd UI Editor
//  Bibliothèque requise : imguitree.js (et imgui.js) dans le workspace.
//  Colle ce script dans un "Game Script" Bloxd, puis tape /ui en jeu.
// ============================================================

// Remove the mesh entities left by a previous run of this script (labels, boxes).
for (const eId of api.getEntitiesInRect([-1e4, -1e4, -1e4], [1e4, 1e4, 1e4])) {
  if (api.getEntityType(eId) === "Mesh") api.deleteMeshEntity(eId);
}

const ImGui = require("./imgui.js");
const ImGuiTree = require("./imguitree.js");
const { Fragment, h, render } = ImGuiTree;

const guis = {};
const appState = {};

function getGui(playerId) {
  if (!guis[playerId]) {
    guis[playerId] = new ImGui(playerId, ${guiOpts});
    appState[playerId] = {
${stateLines}
    };
  }
  return { ui: guis[playerId], data: appState[playerId] };
}

function buildTree(data) {
${build}
}

tick = (s) => {
  for (const playerId of api.getPlayerIds()) {
    const { ui, data } = getGui(playerId);
    if (!ui.isOpen) continue;
    ui.pinPlayer();
    render(ui, buildTree(data));
  }
};

onPlayerLeave = (playerId) => {
  guis[playerId] && guis[playerId].destroy();
  delete guis[playerId];
  delete appState[playerId];
};

playerCommand = (playerId, command) => {
  if (command.trim() === "ui") {
    getGui(playerId).ui.toggle();
    return true;
  }
};

onPlayerClick = (playerId, wasAltClick, x, y, z, block, targetEId) => {
  guis[playerId] && guis[playerId].handleClick(targetEId, wasAltClick);
};

onPlayerClickUp = (playerId) => {
  guis[playerId] && guis[playerId].handleClickUp();
};

onPlayerChat = (playerId, message) => {
  if (guis[playerId] && guis[playerId].submitText(message)) return false;
};
`;
  }

  function defaultGui() {
    return {
      style: { fontMode: "sans", textScale: 1.2, borderSize: 1 },
      showCursor: true,
      canvasDist: 3.4,
      fov: 80,
      hideHud: true,
      maxBoxes: 160,
      cursorOriginMode: "camera",
    };
  }

  window.BUI_CODEGEN = { generate, collectState, sanitizeName, lit, emitPages };
})();
