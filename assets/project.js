/* Bloxd UI Editor — Project model (pure logic, no DOM).
 * Tree utilities, backward-compatible migration, validation and undo/redo.
 * Exposes window.BUI_PROJECT (and module.exports when loaded by Node tests).
 */
(function (root) {
  "use strict";
  const T = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);

  const SCHEMA_VERSION = 3;
  const W = root.BUI_WIDGETS;
  const WIDGETS = W.WIDGETS;
  const getProp = W.getProp;
  const uid = W.uid;

  // ---- defaults & migration -------------------------------------
  // Colours of the interface (gui.theme). They drive both the generated uiLib script
  // and the preview. A project without a theme gets these values.
  const DEFAULT_THEME = {
    win: "#0f1731", title: "#1b274a", text: "#e6eefc", dim: "#8b94a7",
    btn: "#1e69e3", btnHover: "#2f7cf0", sel: "#1e69e3", field: "#001240",
    fill: "#3481e4", track: "#1f232c", sep: "#4a5160", off: "#3a3f4c", panel: "#232a37",
  };
  const HEX = /^#[0-9a-fA-F]{6}$/;
  // Keeps only valid "#rrggbb" values for known keys; anything else falls back to the default.
  function cleanTheme(raw) {
    const out = Object.assign({}, DEFAULT_THEME);
    if (raw && typeof raw === "object") {
      Object.keys(DEFAULT_THEME).forEach((k) => {
        if (typeof raw[k] === "string" && HEX.test(raw[k])) out[k] = raw[k].toLowerCase();
      });
    }
    return out;
  }

  function defaultGui() {
    return {
      engine: "uilib",
      style: { fontMode: "sans", textScale: 1.2, borderSize: 1 },
      showCursor: true, canvasDist: 3.4, fov: 80, hideHud: true,
      maxBoxes: 160, cursorOriginMode: "camera",
      theme: Object.assign({}, DEFAULT_THEME),
    };
  }

  function isContainer(node) {
    return !!(node && WIDGETS[node.type] && WIDGETS[node.type].container);
  }

  // Top level: Menu nodes, each holding its Windows. Older projects had top-level Windows (one menu
  // each) and loose elements (grouped in an "Interface" menu).
  function makeMenu(title, children, id) {
    const m = W.createNode("Menu");
    m.props.title = title;
    m.children = children;
    if (id) m.id = id;
    return m;
  }
  function toMenus(children) {
    if (children.every((c) => c.type === "Menu")) return children;
    const out = [];
    let loose = null;
    children.forEach((c) => {
      if (c.type === "Menu") { out.push(c); return; }
      // The menu keeps the window id (links that open this menu, goto, stay valid); the window
      // gets a new one, since two nodes cannot share an id.
      if (c.type === "Window") {
        const menuId = c.id;
        c.id = uid("window");
        out.push(makeMenu(String((c.props && c.props.title) || "Menu"), [c], menuId));
        return;
      }
      if (!loose) { loose = makeMenu(T("Interface"), []); out.push(loose); }
      loose.children.push(c);
    });
    return out;
  }

  // Accepts any project produced by earlier versions (v1 had no version,
  // hidden/locked flags, or a complete gui block) and returns a v2 project.
  function normalize(input) {
    if (!input || typeof input !== "object" || !input.root || !Array.isArray(input.root.children)) {
      throw new Error(T("Fichier projet invalide"));
    }
    const gui = Object.assign(defaultGui(), input.gui || {});
    gui.style = Object.assign(defaultGui().style, (input.gui && input.gui.style) || {});
    gui.theme = cleanTheme(input.gui && input.gui.theme);
    const project = {
      version: SCHEMA_VERSION,
      name: typeof input.name === "string" && input.name ? input.name : (window.BUI_I18N ? window.BUI_I18N.T("Mon interface Bloxd") : "Mon interface Bloxd"),
      gui,
      root: { type: "Root", children: [] },
    };
    const fix = (n) => {
      const meta = WIDGETS[n.type];
      const out = {
        id: n.id || uid((n.type || "n").toLowerCase()),
        type: n.type,
        props: {},
      };
      // v1 files stored "options.size" as a flat key; store it nested now.
      Object.keys((n.props && typeof n.props === "object") ? n.props : {}).forEach((k) => {
        W.setProp(out.props, k, n.props[k]);
      });
      if (n.name) out.name = String(n.name);
      if (n.hidden) out.hidden = true;
      if (n.locked) out.locked = true;
      if (meta && meta.container) {
        out.children = Array.isArray(n.children) ? n.children.map(fix) : [];
      }
      return out;
    };
    project.root.children = toMenus(input.root.children.map(fix));
    // Every node needs its own id. Projects saved with a duplicate (a migrated menu and its
    // window shared one id, so selecting the window selected the menu) are repaired here.
    const seen = new Set();
    walk(project.root, (n) => {
      if (n === project.root) return;
      if (seen.has(n.id)) n.id = uid(String(n.type || "n").toLowerCase());
      seen.add(n.id);
    });
    return project;
  }

  // ---- tree utilities --------------------------------------------
  function walk(node, fn, parent, index) {
    fn(node, parent, index);
    (node.children || []).forEach((c, i) => walk(c, fn, node, i));
  }

  function findNode(rootNode, id) {
    let found = null;
    if (id == null) return null;
    walk(rootNode, (n) => { if (!found && n.id === id) found = n; });
    return found;
  }

  function findParent(rootNode, id) {
    let res = null;
    walk(rootNode, (n, parent, index) => {
      if (!res && parent && n.id === id) res = { parent, index };
    });
    return res;
  }

  function isDescendant(rootNode, ancestorId, id) {
    const a = findNode(rootNode, ancestorId);
    if (!a) return false;
    return !!findNode(a, id) && id !== ancestorId;
  }

  function cloneWithNewIds(node) {
    const copy = JSON.parse(JSON.stringify(node));
    (function re(n) {
      n.id = uid((n.type || "n").toLowerCase());
      (n.children || []).forEach(re);
    })(copy);
    return copy;
  }

  // where: "before" | "after" | "inside"
  // Returns true on success. Refuses cycles and invalid inside-drops.
  function moveNode(rootNode, id, targetId, where) {
    if (id === targetId) return false;
    const loc = findParent(rootNode, id);
    if (!loc) return false;
    if (isDescendant(rootNode, id, targetId)) return false;
    const target = findNode(rootNode, targetId);
    if (!target) return false;
    if (where === "inside" && !isContainer(target)) return false;

    const [moving] = loc.parent.children.splice(loc.index, 1);
    if (where === "inside") {
      target.children = target.children || [];
      target.children.push(moving);
    } else {
      const t = findParent(rootNode, targetId);
      const idx = t.index + (where === "after" ? 1 : 0);
      t.parent.children.splice(idx, 0, moving);
    }
    return true;
  }

  function removeNode(rootNode, id) {
    const loc = findParent(rootNode, id);
    if (!loc) return null;
    return loc.parent.children.splice(loc.index, 1)[0];
  }

  // Wraps a node in a new container of the given type (grouping).
  function wrapInContainer(rootNode, id, containerNode) {
    const loc = findParent(rootNode, id);
    if (!loc) return false;
    const [node] = loc.parent.children.splice(loc.index, 1);
    containerNode.children = [node];
    loc.parent.children.splice(loc.index, 0, containerNode);
    return true;
  }

  // ---- naming helpers --------------------------------------------
  function sanitizeName(raw) {
    if (!raw) return "";
    let s = String(raw).trim().replace(/[^A-Za-z0-9_]/g, "_");
    if (!s) return "";
    if (/^[0-9]/.test(s)) s = "_" + s;
    return s;
  }

  // ---- property grouping (inspector categories) ------------------
  const GROUPS = [
    { id: "general",    label: "Général" },
    { id: "position",   label: "Position" },
    { id: "appearance", label: "Apparence" },
    { id: "text",       label: "Texte" },
    { id: "behavior",   label: "Comportement" },
    { id: "advanced",   label: "Avancé" },
  ];

  const BEHAVIOR_KEYS = new Set(["state", "open", "defaultOpen", "checked", "show",
    "min", "max", "step", "speed", "value", "selected", "option", "direction", "icon",
    "options.collapsible", "closable"]);
  const TEXT_KEYS = new Set(["label", "text", "title", "tooltip", "placeholder", "menus", "items", "values", "name"]);

  function groupOfProp(meta, p) {
    const sub = p.key.indexOf("options.") === 0 ? p.key.slice(8) : p.key;
    if (p.key === "widgetId") return "general";
    if (p.kind === "color3" || p.kind === "color4" || p.kind === "hexopt" || p.key === "bgAlpha" || sub === "bg" || sub === "noBorder" || p.key === "options.noBorder") return "appearance";
    if (p.kind === "code" || /^on[A-Z]/.test(sub)) return "behavior";
    if (/^(size|pos|width|height|gap|dimensions|indent|amount)$/i.test(sub)) return "position";
    if (p.key === "options.size" || p.key === "options.pos") return "position";
    if (p.key === "value" && meta && meta.valueKey === "value") return "behavior";
    if (TEXT_KEYS.has(sub) && p.key !== "name") return "text";
    if (p.key === "name") return "text";
    if (BEHAVIOR_KEYS.has(p.key) || BEHAVIOR_KEYS.has(sub)) return "behavior";
    return "advanced";
  }

  // ---- code that runs in the preview -----------------------------------
  // Names the code of a button may use in the preview: JavaScript itself and `data`. The Widget Ids of
  // the project are allowed too (the preview declares them, as the generated script does). Any other
  // name is the Bloxd API (uiLib, api, playerId, world...): that code cannot run outside the game.
  const JS_NAMES = new Set(("Math JSON Number String Boolean Array Object Date parseInt parseFloat isNaN isFinite " +
    "NaN Infinity undefined data true false null this if else for while do return break continue const let var " +
    "function new typeof instanceof in of switch case default try catch finally throw delete void class extends " +
    "super yield async await").split(" "));
  // Every Widget Id of a tree (valid or not), for usesBloxdApi.
  function widgetIdsOf(rootNode) {
    const ids = [];
    walk(rootNode, (n) => { const id = n.props && n.props.widgetId; if (typeof id === "string" && id.trim()) ids.push(id.trim()); });
    return ids;
  }
  // True when a piece of code uses a name that is not JavaScript, `data`, or a Widget Id.
  function usesBloxdApi(code, widgetIds) {
    if (!code || !String(code).trim()) return false;
    // Comments and text are not code; the ${...} parts of a template literal are.
    let src = String(code)
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/`((?:[^`\\]|\\.)*)`/g, (m, body) => " " + (body.match(/\$\{[^}]*\}/g) || []).map((s) => s.slice(2, -1)).join(" ; ") + " ")
      .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
    const declared = new Set(widgetIds || []);
    const addParams = (list) => String(list).split(",").forEach((p) => { const n = p.split("=")[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(n)) declared.add(n); });
    // Names the code declares itself: variables, functions, parameters, catch variables.
    // Each form is scanned on its own, so that one declaration does not hide the next one.
    const passes = [
      [/\b(?:const|let|var)\s+([^;]+)/g, (m) => m[1].split(",").forEach((piece) => { const n = piece.match(/^\s*([A-Za-z_$][\w$]*)\s*(=|$)/); if (n) declared.add(n[1]); })],
      [/\bfunction\s*[\w$]*\s*\(([^)]*)\)/g, (m) => addParams(m[1])],
      [/\(([^()]*)\)\s*=>/g, (m) => addParams(m[1])],
      [/\b([A-Za-z_$][\w$]*)\s*=>/g, (m) => declared.add(m[1])],
      [/\bcatch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)/g, (m) => declared.add(m[1])],
    ];
    passes.forEach(([re, take]) => { let m; while ((m = re.exec(src))) take(m); });
    const names = /[A-Za-z_$][\w$]*/g;
    let m;
    while ((m = names.exec(src))) {
      const name = m[0];
      const before = src.slice(0, m.index);
      if (/[\w$]$/.test(before)) continue;                              // inside a number such as 1e3
      if (/\.\s*$/.test(before) && !/\.\.\.\s*$/.test(before)) continue; // a property: obj.name
      if (JS_NAMES.has(name) || declared.has(name)) continue;
      if (/^\s*:/.test(src.slice(m.index + name.length)) && /[{,]\s*$/.test(before)) continue; // an object key
      return true;
    }
    return false;
  }

  // ---- validation -------------------------------------------------
  // Returns [{ level: "error"|"warn", key, msg }]. widgetIds: the Widget Ids of the project (see widgetIdsOf).
  function validateNode(node, widgetIds) {
    const issues = [];
    const meta = WIDGETS[node.type];
    if (!meta) return [{ level: "error", key: null, msg: T("Type de widget inconnu : ") + node.type }];
    const err = (key, msg) => issues.push({ level: "error", key, msg });
    const warn = (key, msg) => issues.push({ level: "warn", key, msg });
    const isNum = (v) => typeof v === "number" && isFinite(v);
    const alpha = getProp(node.props, "bgAlpha");
    if (typeof alpha === "number" && alpha > 0 && alpha < 1) {
      warn("bgAlpha", T("Transparence partielle : le jeu affiche la couleur opaque (uiLib ne gère que 0 ou 1)."));
    }

    for (const p of meta.props) {
      const v = getProp(node.props, p.key);
      if (v === undefined || v === null) continue;
      switch (p.kind) {
        case "num":
          if (!isNum(v)) err(p.key, T(p.label) + T(" : nombre attendu"));
          break;
        case "vec2": case "vec3": case "vec4": case "color3": case "color4": {
          const len = { vec2: 2, vec3: 3, vec4: 4, color3: 3, color4: 4 }[p.kind];
          if (!Array.isArray(v) || v.length !== len || !v.every(isNum)) {
            err(p.key, T(p.label) + " : " + len + T(" nombres attendus"));
          } else if (p.kind.indexOf("color") === 0 && v.slice(0, 3).some((c) => c < 0 || c > 255)) {
            warn(p.key, T(p.label) + T(" : valeurs RGB entre 0 et 255"));
          } else if (p.key === "options.size" && (v[0] <= 0 || v[1] <= 0)) {
            err(p.key, T("Taille : largeur et hauteur doivent être > 0"));
          }
          break;
        }
        case "code":
          if (typeof v === "string" && v.trim()) {
            try { new Function("data", v); } catch (e) { err(p.key, T("Code JavaScript invalide : ") + e.message); }
            if (usesBloxdApi(v, widgetIds)) warn(p.key, T("Ce code utilise l'API Bloxd : il ne s'exécute pas dans l'aperçu."));
          }
          break;
        case "enum":
          if (p.options && p.options.length && !p.options.some((o) => o.value === v)) {
            err(p.key, T(p.label) + " : " + T("valeur « ") + v + T(" » inconnue"));
          }
          break;
        case "str":
          if (p.key === "state" && v && sanitizeName(v) !== String(v).trim()) {
            warn(p.key, T("Nom de variable corrigé en « ") + sanitizeName(v) + T(" » dans le code"));
          }
          break;
      }
    }
    const pr = node.props;
    if (isNum(pr.min) && isNum(pr.max) && pr.min > pr.max) {
      err("max", T("Max doit être ≥ Min"));
    }
    if (node.type === "Window" && !node.props.options) {
      warn("options.size", T("Options de fenêtre manquantes"));
    }
    return issues;
  }

  // Map of nodeId -> issues, plus duplicate widgetId detection.
  function validateProject(project) {
    const map = {};
    const ids = {};
    walk(project.root, (n) => {
      if (n === project.root) return;
      const issues = validateNode(n, widgetIdsOf(project.root));
      const wid = n.props && n.props.widgetId;
      if (wid) (ids[wid] = ids[wid] || []).push(n.id);
      if (issues.length) map[n.id] = issues;
    });
    Object.keys(ids).forEach((wid) => {
      if (ids[wid].length > 1) {
        ids[wid].forEach((nid) => {
          (map[nid] = map[nid] || []).push({ level: "warn", key: "widgetId", msg: T("ID « ") + wid + T(" » dupliqué") });
        });
      }
    });
    return map;
  }

  function countIssues(map) {
    let e = 0, w = 0;
    Object.keys(map).forEach((k) => map[k].forEach((i) => (i.level === "error" ? e++ : w++)));
    return { errors: e, warnings: w };
  }

  // ---- undo / redo ------------------------------------------------
  // Snapshots are JSON strings of the whole project (small enough for 100 steps).
  // Consecutive changes with the same coalesce key (e.g. typing) merge into one step.
  class History {
    constructor(limit, coalesceMs) {
      this.limit = limit || 100;
      this.coalesceMs = coalesceMs == null ? 600 : coalesceMs;
      this.past = [];
      this.future = [];
      this._lastKey = null;
      this._lastTime = 0;
    }
    record(beforeSnapshot, key, now) {
      const t = now == null ? Date.now() : now;
      if (key && key === this._lastKey && t - this._lastTime < this.coalesceMs && this.past.length) {
        this._lastTime = t;
        return false;
      }
      this.past.push(beforeSnapshot);
      if (this.past.length > this.limit) this.past.shift();
      this.future = [];
      this._lastKey = key || null;
      this._lastTime = t;
      return true;
    }
    undo(currentSnapshot) {
      if (!this.past.length) return null;
      this.future.push(currentSnapshot);
      this._lastKey = null;
      return this.past.pop();
    }
    redo(currentSnapshot) {
      if (!this.future.length) return null;
      this.past.push(currentSnapshot);
      this._lastKey = null;
      return this.future.pop();
    }
    clear() { this.past = []; this.future = []; this._lastKey = null; }
    get canUndo() { return this.past.length > 0; }
    get canRedo() { return this.future.length > 0; }
  }

  const api = {
    SCHEMA_VERSION, GROUPS, defaultGui, normalize, makeMenu, toMenus, DEFAULT_THEME, cleanTheme, walk, findNode, findParent,
    isDescendant, cloneWithNewIds, moveNode, removeNode, wrapInContainer,
    isContainer, sanitizeName, groupOfProp, validateNode, validateProject, usesBloxdApi, widgetIdsOf,
    countIssues, History,
  };
  root.BUI_PROJECT = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
