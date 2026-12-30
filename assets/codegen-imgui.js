/* Bloxd UI Editor — ImGui code generator.
 * Turns the editor's widget tree into a Bloxd World Code entry file (index.js) that uses the ImGui library
 * (imgui.js and imguitree.js, next to it). Each Menu is one page: its Windows and elements become ImGuiTree
 * nodes, laid out by ImGui in the order of the editor. Values are kept in `data` (per player), as with uiLib.
 * Exposes window.BUI_CODEGEN_IMGUI (generate, warnings).
 */
(function () {
  const { WIDGETS, getProp } = window.BUI_WIDGETS;
  const { sanitizeName, liveId } = window.BUI_UILIB_LAYOUT;
  const { indentBody, emitMenuCode, LIVE_HELPERS } = window.BUI_CODEGEN_SHARED;
  const tr = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);
  const IND = "  ";
  const lit = (v) => JSON.stringify(v);
  const HEX = /^#[0-9a-fA-F]{6}$/;

  // Names the generated script uses itself: a Widget Id cannot take one of them.
  const RESERVED = new Set(("ImGui ImGuiTree h render guis currentMenu MENUS GUI_OPTIONS appState dataOf resetWindows " +
    "WINDOW_KEYS openMenu closeWindow ui setup liveColor liveText liveNum NAMED_COLORS Fragment").split(" "));
  const reservedId = (id) => RESERVED.has(id) || /^menu\d+$/.test(id);

  // Editor style names of StyleColor / StyleVar -> ImGui style keys.
  const COLOR_NAMES = { Text: "text", TextDisabled: "textDisabled", WindowBg: "windowBg", Border: "windowBorder",
    Button: "button", ButtonHovered: "buttonHover", ButtonActive: "buttonActive", FrameBg: "frameBg",
    SliderGrab: "sliderGrab", Header: "header", CheckMark: "textCheck" };
  const VAR_NAMES = { FramePadding: "framePadding", ItemSpacing: "itemSpacing", FrameRounding: "rounding", WindowRounding: "rounding" };

  // Style colours of the ImGui library, from the project theme (gui.theme): the palette and the colour settings apply.
  function themeStyle(gui) {
    const t = gui.theme || {};
    return {
      windowBg: t.win, childBg: t.panel, popupBg: t.panel, titleBg: t.title, titleBgHover: t.btnHover,
      button: t.btn, buttonHover: t.btnHover, buttonActive: t.btnHover,
      header: t.sel, headerHover: t.btnHover, headerActive: t.btn,
      tab: t.title, tabHover: t.btnHover, tabActive: t.sel, menuBarBg: t.title,
      frameBg: t.field, frameBgHover: t.field, frameBgActive: t.sel,
      separator: t.sep, plotBg: t.track, plotLine: t.dim, plotHist: t.fill,
      sliderGrab: t.fill, sliderGrabActive: t.btnHover, text: t.text, textDisabled: t.dim,
    };
  }

  // Which ImGui colours each element's bgColor / textColor changes (see styleWraps).
  const BUTTON_KEYS = ["button", "buttonHover", "buttonActive"];
  const FRAME_KEYS = ["frameBg", "frameBgHover", "frameBgActive"];
  const HEADER_KEYS = ["header", "headerHover", "headerActive"];
  const BUTTONS = new Set(["Button", "SmallButton", "ArrowButton", "ImageButton"]);
  const BOX_KEYS = {
    Window: ["windowBg"], Child: ["childBg"], Section: HEADER_KEYS, Tree: HEADER_KEYS, Tab: ["tab", "tabHover", "tabActive"],
    Selectable: HEADER_KEYS, MenuBar: ["menuBarBg"], Separator: ["separator"], SeparatorText: ["separator"],
    PlotLines: ["plotBg"], PlotHistogram: ["plotBg"],
    Button: BUTTON_KEYS, SmallButton: BUTTON_KEYS, ArrowButton: BUTTON_KEYS, ImageButton: BUTTON_KEYS,
    Checkbox: FRAME_KEYS, RadioButton: FRAME_KEYS, SliderFloat: FRAME_KEYS, SliderInt: FRAME_KEYS,
    DragFloat: FRAME_KEYS, DragInt: FRAME_KEYS, InputText: FRAME_KEYS, InputInt: FRAME_KEYS, InputFloat: FRAME_KEYS,
    Combo: FRAME_KEYS, ListBox: FRAME_KEYS, ColorEdit3: FRAME_KEYS, ColorEdit4: FRAME_KEYS, ColorPicker4: FRAME_KEYS,
  };

  // Elements whose value lives in `data` (state): the prop that carries the value, and how it starts.
  const STATE = {
    Checkbox: { key: "checked" }, RadioButton: { key: "selected", radio: true }, Selectable: { key: "selected" },
    SliderFloat: { key: "value" }, SliderInt: { key: "value" }, DragFloat: { key: "value" }, DragInt: { key: "value" },
    InputText: { key: "value" }, InputInt: { key: "value" }, InputFloat: { key: "value" },
    ColorEdit3: { key: "value" }, ColorEdit4: { key: "value" }, ColorPicker4: { key: "value" },
    Combo: { key: "value" }, ListBox: { key: "value" },
  };
  // Props the element writes itself (not copied as they are).
  const SKIP = new Set(["state", "widgetId", "show", "closable", "textColor", "bgColor", "bgAlpha", "titleBgColor",
    "fillColor", "onClick", "goto", "openCode", "command"]);

  // ---- helpers -----------------------------------------------------
  function visible(n) { return (n.children || []).filter((c) => !c.hidden); }
  function valOf(n, key) {
    const v = getProp(n.props || {}, key);
    if (v !== undefined) return v;
    const meta = WIDGETS[n.type];
    return meta ? getProp(meta.defaultProps || {}, key) : undefined;
  }
  // The chat command that opens a menu (without the slash). A project saved before the option: the first menu has /ui.
  function menuCommand(menu, index) {
    const p = menu.props || {};
    const c = p.command !== undefined ? String(p.command) : (index === 0 ? "ui" : "");
    return c.trim().replace(/^\//, "").trim();
  }
  function hexOf(v) { return typeof v === "string" && HEX.test(v) ? v.toLowerCase() : ""; }
  function windowKey(n) { return "_x" + sanitizeName(n.id); }
  function stateKey(n) { return n.props && n.props.state ? sanitizeName(n.props.state) : "_w" + sanitizeName(n.id); }

  // A Widget Id of an element (letters, digits, _; not a reserved name), or null.
  function idOf(n) {
    const id = liveId(n);
    return id && !reservedId(id) ? id : null;
  }
  function refOf(n) {
    const id = idOf(n);
    return id ? "data.__w." + id : null;
  }

  // Object literal from { key: expression }, nested for dotted keys (options.size -> options: { size }).
  function objectOf(flat) {
    const tree = {};
    for (const [k, v] of Object.entries(flat)) {
      const parts = k.split(".");
      let o = tree;
      parts.slice(0, -1).forEach((p) => { if (typeof o[p] !== "object") o[p] = {}; o = o[p]; });
      o[parts[parts.length - 1]] = v;
    }
    const render = (o) => "{ " + Object.entries(o)
      .map(([k, v]) => `${k}: ${typeof v === "string" ? v : render(v)}`).join(", ") + " }";
    return render(tree);
  }

  // Literal of a prop value, by its kind (null when the kind is written elsewhere).
  function literalOf(p, v) {
    switch (p.kind) {
      case "str": case "enum": return lit(String(v));
      case "num": return lit(Number(v));
      case "bool": return lit(!!v);
      case "vec2": case "vec3": case "vec4": case "arr": case "color3": case "color4":
        return Array.isArray(v) ? lit(v) : null;
      default: return null;
    }
  }

  // Colour wrappers of an element: a StyleColor node per ImGui colour it changes. The colour is the design
  // value, or the live value (Widget Id) when the code of the widget changes it.
  function styleWraps(n, ctx, ref) {
    const out = [];
    const add = (prop, keys) => {
      const design = hexOf(valOf(n, prop));
      if (!design && !ref) return;
      const base = design || ctx.style[keys[0]];
      const expr = ref ? `liveColor(${ref}.${prop}, ${lit(base)})` : lit(base);
      keys.forEach((k) => out.push([k, expr]));
    };
    if (WIDGETS[n.type] && WIDGETS[n.type].props.some((p) => p.key === "textColor") && !BUTTONS.has(n.type)) add("textColor", ["text"]);
    if (BOX_KEYS[n.type] && n.type !== "ProgressBar") add("bgColor", BOX_KEYS[n.type]);
    if (n.type === "Window") add("titleBgColor", ["titleBg", "titleBgHover"]);
    return out;
  }

  // ---- emission ----------------------------------------------------
  // Value of a state element: `data[key]` read at each redraw, written by onChange.
  function bindState(n, ctx, st, props) {
    const key = stateKey(n);
    const dk = `data[${lit(key)}]`;
    if (!ctx.state.has(key)) {
      let init;
      if (st.radio) init = valOf(n, "selected") ? valOf(n, "option") : "";
      else if (n.type === "Checkbox" || n.type === "Selectable") init = !!valOf(n, st.key);
      else if (n.type === "InputText") init = String(valOf(n, "value") ?? "");
      else if (/^Color/.test(n.type)) init = (valOf(n, "value") || []).slice();
      else if (n.type === "Combo" || n.type === "ListBox") init = Number.isInteger(valOf(n, "value")) ? valOf(n, "value") : 0;
      else init = Number(valOf(n, "value")) || 0;
      ctx.state.set(key, init);
    }
    if (st.radio) props.selected = `${dk} === ${lit(valOf(n, "option"))}`;
    else props[st.key] = dk;
    props.onChange = `(v) => { ${dk} = v; }`;
  }

  function emitNode(n, ctx) {
    const meta = WIDGETS[n.type];
    if (!meta || valOf(n, "show") === false && n.type === "Window" && !refOf(n)) return "";
    const ref = refOf(n);
    const props = {};

    // Generic props: copied with their values (the ones the element writes itself are handled below).
    const st = STATE[n.type];
    for (const p of meta.props) {
      if (SKIP.has(p.key)) continue;
      if (st && p.key === st.key) continue;
      if (n.type === "RadioButton" && p.key === "option") continue;
      const v = valOf(n, p.key);
      if (v === undefined) continue;
      const expr = literalOf(p, v);
      if (expr !== null) props[p.key] = expr;
    }
    if (st) bindState(n, ctx, st, props);
    if (ref && meta.props.some((p) => p.key === "text")) props.text = `liveText(${ref}.text, ${lit(String(valOf(n, "text") ?? ""))})`;

    // Windows: their own options, the close cross, and the key that hides a closed one.
    if (n.type === "Window") {
      if (ctx.autoPos && ctx.autoPos.has(n.id)) props["options.pos"] = lit(ctx.autoPos.get(n.id));
      const key = windowKey(n);
      props.closable = lit(valOf(n, "closable") !== false);
      props.windowId = lit(sanitizeName(n.id));
      // A window hidden by design, shown by its Widget Id: closing it sets visible back to false.
      const byCode = Boolean(ref) && valOf(n, "show") === false;
      props.onClose = byCode ? `() => closeWindow(playerId, ${lit(key)}, ${idOf(n)})` : `() => closeWindow(playerId, ${lit(key)})`;
    }

    // Click: a page to open (goto) replaces the click code; otherwise the code runs on click.
    if (meta.props.some((p) => p.key === "onClick")) {
      const go = valOf(n, "goto");
      const code = String(valOf(n, "onClick") || "").trim();
      if (go) props.onClick = `() => { openMenu(playerId, ${lit(String(go))}); }`;
      else if (code) props.onClick = `() => {\n${indentBody(code, IND + IND)}\n${IND}}`;
    }
    if (n.type === "ProgressBar") {
      const fill = hexOf(valOf(n, "fillColor"));
      if (fill) props.color = lit(fill);
      const bg = hexOf(valOf(n, "bgColor"));
      if (bg) props.bgColor = lit(bg);
    }
    if (n.type === "Disabled") props.disabled = "true";
    if (ctx.tips.has(n)) props.tooltip = lit(ctx.tips.get(n));
    if (n.type === "StyleColor") {
      const name = COLOR_NAMES[valOf(n, "name")];
      if (!name) { ctx.warn(n, tr("couleur de style non reconnue (ignorée)")); return emitChildren(n, ctx, "Group", {}); }
      props.name = lit(name);
    }
    if (n.type === "StyleVar") {
      const name = VAR_NAMES[valOf(n, "name")];
      if (!name) { ctx.warn(n, tr("variable de style non prise en charge (ignorée)")); return emitChildren(n, ctx, "Group", {}); }
      const v = Number(valOf(n, "value"));
      props.name = lit(name);
      props.value = lit(name === "framePadding" || name === "itemSpacing" ? [v, v] : v);
    }
    if (n.type === "MenuBar") props.menus = lit(valOf(n, "menus") || []);

    // Warnings: what ImGui cannot show.
    if (BUTTONS.has(n.type) && hexOf(valOf(n, "textColor"))) ctx.warn(n, tr("couleur du texte non prise en charge sur les boutons (ImGui)"));
    if (valOf(n, "bgAlpha") !== undefined && Number(valOf(n, "bgAlpha")) < 1 && (hexOf(valOf(n, "bgColor")) || ref)) {
      ctx.warn(n, tr("transparence partielle non prise en charge (ImGui)"));
    }

    let call = emitChildren(n, ctx, n.type, props);
    // Colour wrappers: each one changes an ImGui colour while the element is drawn.
    styleWraps(n, ctx, ref).reverse().forEach(([k, expr]) => {
      call = `h("StyleColor", { name: ${lit(k)}, value: ${expr} }, [${call}])`;
    });
    // Conditions: a window closed with its cross, a widget hidden by its code (Widget Id visible).
    const conds = [];
    // A window hidden by design shows only when its code sets visible = true (Widget Id).
    if (ref) conds.push(n.type === "Window" && valOf(n, "show") === false ? `${ref}.visible === true` : `${ref}.visible !== false`);
    // A window shown by its code is open while its visible is true (closing it sets visible false).
    if (n.type === "Window" && !(ref && valOf(n, "show") === false)) conds.push(`data[${lit(windowKey(n))}] !== true`);
    return conds.length ? `(${conds.join(" && ")}) && ${call}` : call;
  }

  // h(type, props, [children]) for an element, its children emitted in order.
  function emitChildren(n, ctx, type, props) {
    const kept = [];
    for (const c of visible(n)) {
      if (c.type !== "Tooltip") { kept.push(c); continue; }
      const text = String(valOf(c, "text") ?? "").trim();
      const prev = kept[kept.length - 1];
      if (text && prev && prev.type === "Button") ctx.tips.set(prev, text);
      else ctx.warn(c, tr("à placer juste après un bouton (ImGui n'affiche l'infobulle que pour le dernier élément survolé) (ignorée)"));
    }
    const kids = kept.map((c) => emitNode(c, ctx)).filter(Boolean);
    const args = [lit(type)];
    args.push(Object.keys(props).length ? objectOf(props) : "{}");
    if (kids.length || (WIDGETS[n.type] && WIDGETS[n.type].container)) args.push("[" + kids.join(", ") + "]");
    return `h(${args.join(", ")})`;
  }

  // Positions of the windows with no explicit position (options.pos): rows of up to 3 windows, centred on the
  // screen, so they do not stack on top of each other. An explicit position always wins.
  function autoLayout(wins) {
    const GAP = 0.3;
    const PER_ROW = 3;
    const auto = new Map();
    const sizes = wins
      .filter((w) => getProp(w.props || {}, "options.pos") === undefined)
      .map((w) => {
        const s = valOf(w, "options.size");
        const ok = (v, d) => (typeof v === "number" && v > 0 ? v : d);
        return { id: w.id, w: ok(Array.isArray(s) ? Number(s[0]) : NaN, 2.42), h: ok(Array.isArray(s) ? Number(s[1]) : NaN, 1.8) };
      });
    const rows = [];
    for (let i = 0; i < sizes.length; i += PER_ROW) rows.push(sizes.slice(i, i + PER_ROW));
    const rowH = rows.map((r) => Math.max(...r.map((s) => s.h)));
    const total = rowH.reduce((a, b) => a + b, 0) + GAP * (rows.length - 1);
    let y = total / 2;
    rows.forEach((r, k) => {
      const width = r.reduce((a, s) => a + s.w, 0) + GAP * (r.length - 1);
      let x = -width / 2;
      r.forEach((s) => {
        const round = (v) => Math.round(v * 1000) / 1000;
        auto.set(s.id, [round(x + s.w / 2), round(y - s.h / 2)]);
        x += s.w + GAP;
      });
      y -= rowH[k] + GAP;
    });
    return auto;
  }

  // The windows and elements of one menu, as an array of nodes (a loose element goes to an "Interface" window).
  function emitMenu(menu, ctx) {
    const kids = visible(menu);
    const wins = kids.filter((c) => c.type === "Window" && (valOf(c, "show") !== false || refOf(c)));
    const loose = kids.filter((c) => c.type !== "Window");
    const looseWin = loose.length || !wins.length
      ? { id: "interface-" + menu.id, type: "Window", props: { title: tr("Interface") }, children: loose } : null;
    const all = [].concat(looseWin ? [looseWin] : [], wins);
    const shown = all.filter((w) => valOf(w, "show") !== false || refOf(w));
    ctx.autoPos = autoLayout(shown);
    const items = shown.map((w) => emitNode(w, ctx)).filter(Boolean);
    const closable = shown.filter((w) => valOf(w, "closable") !== false).map(windowKey);
    // The ui closes with its last window: the windows shown by default (a hidden one shows on demand).
    const open = shown.filter((w) => valOf(w, "show") !== false);
    const hidden = shown.filter((w) => valOf(w, "show") === false && refOf(w)).map((w) => idOf(w));
    return { items: `[${items.join(",\n    ")}]`, windows: open.map(windowKey), closable, hidden };
  }

  function collectIds(root, warnings) {
    const ids = [];
    (function walk(n) {
      const raw = n && n.props && n.props.widgetId;
      if (typeof raw === "string" && raw.trim() !== "") {
        const id = liveId(n);
        if (!id) warnings.push(tr("ID widget « ") + raw + tr(" » : lettres, chiffres et _ seulement, pas de mot réservé (ignoré)"));
        else if (reservedId(id)) warnings.push(tr("ID widget « ") + raw + tr(" » : nom réservé par le script (ignoré)"));
        else if (!ids.includes(id)) ids.push(id);
      }
      (n.children || []).forEach(walk);
    })(root);
    return ids;
  }

  // The script of a project, with its warnings.
  function build(project) {
    const gui = project.gui || {};
    const root = project.root || { children: [] };
    const warnings = [];
    const name = project.name || tr("Mon interface Bloxd");
    const menus = visible(root).map((m) => (m.type === "Menu" ? m
      : { id: m.id, type: "Menu", props: { title: "" }, children: [m] }));
    const style = themeStyle(gui);
    const state = new Map();
    const ctx = {
      state, style, tips: new Map(),
      warn(n, msg) {
        const label = (WIDGETS[n.type] && WIDGETS[n.type].label) || n.type;
        const s = label + " : " + msg;
        if (!warnings.includes(s)) warnings.push(s);
      },
    };

    // Chat commands: letters, digits, _ and -, each used by one menu only.
    const commands = [];
    const used = {};
    menus.forEach((m, i) => {
      const c = menuCommand(m, i);
      if (!c) return;
      if (!/^[A-Za-z0-9_-]+$/.test(c)) warnings.push(tr("commande « ") + c + tr(" » : lettres, chiffres, _ et - seulement (ignorée)"));
      else if (used[c]) warnings.push(tr("commande « ") + c + tr(" » déjà utilisée par un autre menu (ignorée pour « ") + (m.props && m.props.title || "") + tr(" »)"));
      else { used[c] = true; commands.push({ id: String(m.id), command: c }); }
    });

    const ids = collectIds(root, warnings);
    const pages = menus.map((m) => ({ id: String(m.id), title: String((m.props && m.props.title) || ""),
      openCode: String((m.props && m.props.openCode) || "") }));
    const laid = menus.map((m, k) => {
      const e = emitMenu(m, ctx);
      return { id: String(m.id), fn: `menu${k}`, items: e.items, windows: e.windows, closable: e.closable, hidden: e.hidden };
    });
    const closable = [];
    laid.forEach((l) => l.closable.forEach((k) => { if (!closable.includes(k)) closable.push(k); }));

    const initState = Object.fromEntries(state);
    // Only what the project uses is written: Widget Id helpers, window closing, menu switching.
    const hasWindows = closable.length > 0;
    const needReset = hasWindows || ids.length > 0;
    const indent = (text, pad) => text.split("\n").join("\n" + pad);
    // A JS object literal: identifier keys without quotes, values as JSON.
    const objLit = (v, pad = "") => {
      if (v === null || typeof v !== "object" || Array.isArray(v)) return JSON.stringify(v);
      const keys = Object.keys(v);
      if (!keys.length) return "{}";
      return "{\n" + keys.map((k) => `${pad}  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${objLit(v[k], pad + "  ")},`).join("\n") + `\n${pad}}`;
    };
    const stateLines = [
      ...Object.keys(initState).map((k) => `${lit(k)}: ${lit(initState[k] === undefined ? null : initState[k])},`),
      ...closable.map((k) => `${lit(k)}: false,`),
      `__menu: ${lit(pages.length ? pages[0].id : "")},`,
      ...(ids.length ? [`__w: { ${ids.map((id) => `${id}: {}`).join(", ")} },`] : []),
    ].map((l) => "      " + l).join("\n");
    const guiOptions = {
      style: Object.assign({}, gui.style || {}, style),
      showCursor: gui.showCursor !== false,
      canvasDist: gui.canvasDist ?? 3.4,
      fov: gui.fov ?? 80,
      hideHud: gui.hideHud !== false,
      maxBoxes: gui.maxBoxes ?? 160,
      cursorOriginMode: gui.cursorOriginMode || "camera",
      quality: Number.isInteger(gui.quality) && gui.quality >= 1 && gui.quality <= 10 ? gui.quality : 3,
    };
    const notes = warnings.map((w) => `//  - ${w}`).join("\n");

    const menuFns = laid.map((l) => `function ${l.fn}(data, playerId) {\n` +
      ids.map((id) => `${IND}const ${id} = data.__w.${id};\n`).join("") +
      `${IND}const state = data;\n` +
      `${IND}return ${l.items};\n}`).join("\n\n");
    const menuTable = laid.map((l) => `  ${lit(l.id)}: { build: ${l.fn}, windows: ${lit(l.windows)}, hidden: ${lit(l.hidden)} },`).join("\n");
    const commandCode = commands.length ? `playerCommand = (playerId, command) => {\n` +
      commands.map((c) => `  if (command.trim() === ${lit(c.command)}) {\n` +
        `    if (ui.isOpen(playerId)) ui.close(playerId);\n    else openMenu(playerId, ${lit(c.id)});\n    return true;\n  }`).join("\n") +
      `\n};` : `playerCommand = () => undefined;`;

    const helpers = ids.length ? `${LIVE_HELPERS}\n\n` : "";
    const resetCode = needReset ? `// Windows closed with their cross come back when the interface opens again.
const WINDOW_KEYS = ${lit(closable)};
function resetWindows(playerId) {
  const data = ui.state(playerId);
  for (const k of WINDOW_KEYS) data[k] = false;
  // Changes made by the widgets' code go back to the design values.
  for (const id in data.__w) for (const p in data.__w[id]) delete data.__w[id][p];
}

` : "";
    const openCode = `function openMenu(playerId, menuId) {
  if (!MENUS[menuId]) return;
${needReset ? "  if (!ui.isOpen(playerId)) resetWindows(playerId);\n" : ""}  ui.state(playerId).__menu = menuId;
  ui.open(playerId);
}
`;
    const closeCode = hasWindows ? `// A window closed with its cross is hidden; the ui closes when the last open window is closed.
// A window shown by its code (Widget Id visible) is hidden again by closing it: its code can show it again.
function closeWindow(playerId, key, win) {
  const data = ui.state(playerId);
  if (win) win.visible = false;
  else data[key] = true;
  const menu = MENUS[data.__menu];
  if (!menu) return;
  const left = menu.windows.some((k) => data[k] !== true) || menu.hidden.some((id) => data.__w[id].visible === true);
  if (!left) ui.close(playerId);
}
` : "";

    const script = `// ============================================================
//  ${name}
//  Generated by Bloxd UI Editor (ImGui)
//  Required files: imgui.js, imguitree.js next to this file (World Code, several files).
//  Paste this script into index.js, then type /ui in game.
${notes ? "//\n//  " + tr("Non pris en charge par ImGui :") + "\n" + notes + "\n" : ""}// ============================================================

const ImGuiTree = require("./imguitree.js");
const { h, setup } = ImGuiTree;

${helpers}${resetCode}// A menu = one page: its windows and its elements.
${menuFns}

const MENUS = {
${menuTable}
};

const ui = setup({
  gui(playerId) {
    return ${indent(objLit(guiOptions), "    ")};
  },

  state(playerId) {
    return {
${stateLines}
    };
  },

  app(data, playerId) {
    const menu = MENUS[data.__menu];
    return menu ? menu.build(data, playerId) : [];
  },
});

// The ImGui instance of a player (menu code can use g.isOpen and g.close()).
function guiOf(playerId) {
  return ui.gui(playerId);
}

${openCode}${closeCode}
${commandCode}

${emitMenuCode(pages, (pid, id) => `openMenu(${pid}, ${id})`)}
`;
    return { script, warnings };
  }

  // The setup({ gui, state, app }) of the generated script, run in the editor for the preview: the script is run
  // with a stand-in for imguitree.js (h builds the same tree, setup keeps the options and returns a stand-in ui).
  // Returns { options, warnings } or { error }.
  function previewSetup(project) {
    const { script, warnings } = build(project);
    let options = null;
    const flat = (list, out = []) => {
      for (const c of list) {
        if (Array.isArray(c)) flat(c, out);
        else if (c !== null && c !== undefined && c !== false && c !== true) out.push(c);
      }
      return out;
    };
    const h = (type, props, ...children) => {
      if (props == null || typeof props !== "object" || Array.isArray(props)) { children.unshift(props); props = {}; }
      return { type, props, children: flat(children) };
    };
    let ui = null;
    const stub = {
      h,
      render() {},
      setup(opts) {
        options = opts;
        ui = {
          state: (playerId) => (options.__data || (options.__data = options.state(playerId))),
          isOpen: () => false,
          open() {},
          close() { if (options.__onClose) options.__onClose(); },
        };
        return ui;
      },
    };
    const env = {};
    const scope = new Proxy(env, {
      has: () => true,
      get: (t, k) => (k in env ? env[k] : globalThis[k]),
      set: (t, k, v) => { env[k] = v; return true; },
    });
    env.require = (name) => {
      if (name === "./imguitree.js") return stub;
      throw new Error("Aperçu : module non disponible : " + name);
    };
    try {
      new Function("__scope", "with (__scope) {\n" + script + "\n}")(scope);
    } catch (e) {
      return { error: String(e && e.message || e) };
    }
    if (!options) return { error: "setup() not called" };
    return { options, warnings };
  }

  window.BUI_CODEGEN_IMGUI = {
    generate: (project) => build(project).script,
    warnings: (project) => build(project).warnings,
    previewSetup,
  };
})();
