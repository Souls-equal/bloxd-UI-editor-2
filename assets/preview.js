/* Bloxd UI Editor — Live preview.
 * Renders a DOM approximation of the ImGui tree so the author can see layout
 * and interact with widgets. Maintains a live `data` state and per-node live
 * values so sliders/inputs respond in real time (mirrors the in-game behaviour).
 */
(function () {
  const { WIDGETS, getProp } = window.BUI_WIDGETS;
  const T = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);
  const { sanitizeName, NAMED_COLORS } = window.BUI_CODEGEN;
  const { usesBloxdApi } = window.BUI_PROJECT;

  let data = {};
  let live = {}; // per-node id live values for non-state widgets
  let closedWins = new Set(); // windows closed with their cross in the preview (cleared by reset)
  let current = null; // { mount, root, opts } of the last render, used by rerender()
  let liveIdList = []; // Widget Ids of the project: data.__w.<id> holds the values changed by the widgets' code

  function reset(root) {
    data = {};
    live = {};
    imState = null;
    closedWins = new Set();
    seedMissing(root);
    seedWidgets(liveIdList);
  }

  // Empty value objects for the Widget Ids, as in the generated script (dataOf().__w).
  function seedWidgets(ids) {
    if (!data.__w) data.__w = {};
    (ids || []).forEach((id) => { if (!(id in data.__w)) data.__w[id] = {}; });
  }
  // The values changed by the code of the widget with this Widget Id, or null.
  function liveOf(node) {
    const id = node && node.props && node.props.widgetId;
    return id && data.__w && id in data.__w ? data.__w[id] : null;
  }
  // A colour from the code of a widget: a name (red, blue...) or #rrggbb; anything else is null (design colour).
  function liveColour(v) {
    if (v === undefined || v === null) return null;
    const s = String(v).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, s)) return NAMED_COLORS[s];
    return /^#[0-9a-f]{6}$/.test(s) ? s : null;
  }
  // The text shown: the text set by the code of the widget, else the design text.
  function shownText(node, fallback) {
    const ov = liveOf(node);
    return ov && ov.text !== undefined && ov.text !== null ? String(ov.text) : fallback;
  }

  function seedMissing(root) {
    (function seed(n) {
      const meta = WIDGETS[n.type];
      if (n.props && n.props.state) {
        const name = sanitizeName(n.props.state);
        if (name && !(name in data)) {
          const vk = (meta && meta.valueKey) || "value";
          data[name] = clone(getProp(n.props, vk));
        }
      }
      if (n.children) n.children.forEach(seed);
    })(root);
  }

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function val(node, key, fallback) {
    const meta = WIDGETS[node.type];
    if (node.props.state && meta.valueKey === key) {
      return data[sanitizeName(node.props.state)];
    }
    if (node.id in live) return live[node.id];
    const v = getProp(node.props, key);
    return v === undefined ? fallback : v;
  }

  function setVal(node, key, v) {
    const meta = WIDGETS[node.type];
    if (node.props.state && meta.valueKey === key) {
      data[sanitizeName(node.props.state)] = v;
    } else {
      live[node.id] = v;
    }
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    // Default texts (exact match with the dictionary) follow the language; typed texts are unchanged.
    if (text !== undefined) e.textContent = typeof text === "string" ? T(text) : text;
    return e;
  }

  function runCode(code) {
    if (!code) return;
    // Code that needs the Bloxd API (uiLib, api, playerId...) cannot run here: it is skipped as a whole,
    // so that no part of it runs half-way. Simple code (JavaScript, data, widget ids) runs.
    if (usesBloxdApi(code, liveIdList)) {
      console.warn(window.BUI_I18N ? window.BUI_I18N.T("Aperçu — code non exécuté : il utilise l'API Bloxd") : "Aperçu — code non exécuté : il utilise l'API Bloxd");
      return;
    }
    // Same names as the generated script: each Widget Id is a constant bound to its values.
    const decl = liveIdList.map((id) => "const " + id + " = data.__w." + id + ";").join("\n");
    try {
      new Function("data", decl + "\n" + code)(data);
    } catch (e) {
      console.warn(window.BUI_I18N ? window.BUI_I18N.T("Aperçu — action ignorée :") : "Aperçu — action ignorée :", e);
    }
  }

  // ---- per-widget renderers ---------------------------------------
  function renderNode(node, mount, parentId) {
    const meta = WIDGETS[node.type];
    if (!meta || node.hidden) return;
    // A widget hidden by the code of the widgets (visible = false) is not drawn, with its children.
    const ov = liveOf(node);
    if (ov && ov.visible === false) return;
    const before = mount.childElementCount;
    renderNodeInner(node, mount, parentId);
    // Every element this node produced at this level (a label and its control, a wrapper...)
    // is selectable. Elements already tagged by a child keep the child's id.
    for (let i = before; i < mount.childElementCount; i++) {
      const c = mount.children[i];
      if (!c.hasAttribute("data-node-id")) c.setAttribute("data-node-id", node.id);
    }
    // The element's own colours are set as CSS variables on its element (see applyOwnStyle).
    for (let i = before; i < mount.childElementCount; i++) {
      applyOwnStyle(node, mount.children[i]);
    }
  }

  // Own colours in the preview. Each element declares every theme variable it reads: its own colour when set,
  // else the theme colour. So a window's colour never reaches the buttons inside it, as in the generated script.
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const BG_VARS = ["--t-win", "--t-title", "--t-btn", "--t-field", "--t-sel", "--t-fill", "--t-panel"];
  // Main box role of each widget type -> its theme variable (roles without a variable are not drawn).
  const BG_VAR_OF = { Window: "--t-win", Child: "--t-panel", Section: "--t-title", Tree: "--t-title", Tab: "--t-title",
    MenuBar: "--t-title", Button: "--t-btn", SmallButton: "--t-btn", ArrowButton: "--t-btn", ImageButton: "--t-btn",
    Selectable: "--t-sel", Checkbox: "--t-field", RadioButton: "--t-field", InputText: "--t-field", InputInt: "--t-field",
    InputFloat: "--t-field", Combo: "--t-field", ListBox: "--t-field", ColorEdit3: "--t-field", ColorEdit4: "--t-field",
    ColorPicker4: "--t-field", SliderFloat: "--t-field", SliderInt: "--t-field", DragFloat: "--t-field", DragInt: "--t-field" };
  // "#rrggbb" + alpha -> rgba(); anything else is returned unchanged.
  function withAlpha(c, a) {
    if (!HEX.test(c)) return c;
    const n = parseInt(c.slice(1), 16);
    return "rgba(" + (n >> 16 & 255) + ", " + (n >> 8 & 255) + ", " + (n & 255) + ", " + a + ")";
  }
  function themeValue(v) {
    return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  }
  function applyOwnStyle(node, c) {
    if (!c || !c.style || !c.setAttribute) return;
    const props = node.props || {};
    const ov = liveOf(node) || {};
    // The colour set by the widget's code wins over the design colour (invalid values keep the design colour).
    const own = (k) => liveColour(ov[k]) || (typeof props[k] === "string" && HEX.test(props[k]) ? props[k] : "");
    const text = own("textColor");
    const bg = own("bgColor");
    const mainVar = BG_VAR_OF[node.type];
    const a = Math.max(0, Math.min(1, Number(props.bgAlpha === undefined ? 1 : props.bgAlpha)));
    c.style.setProperty("--t-text", text || themeValue("--t-text"));
    BG_VARS.forEach((v) => {
      let val = v === mainVar && bg ? bg : themeValue(v);
      if (v === mainVar && a < 1) val = a === 0 ? "transparent" : withAlpha(val, a);
      c.style.setProperty(v, val);
    });
  }

  // ---- sizes ---------------------------------------------------------
  // Every size is a uiLib pixel (the 1600 x 1000 canvas of uiLib-layout.js) scaled to the screen: the preview
  // then has the same geometry as the in-game layout. K() is the screen pixels per uiLib pixel.
  const L = { U: 200, GAP: 8, PAD: 12, TITLE: 40, FIELD_H: 34, LINE: 30, FIELD_W: 220, BTN_MIN: 120,
    LABEL_GAP: 10, BOX: 24, STEP_W: 34, STEP_GAP: 6, BAR_H: 18, ROW_H: 30, SEP_H: 2, PLOT_H: 60 };
  function K() { return currentOpts && currentOpts.unit ? currentOpts.unit / L.U : 1; }
  function px(n) { return n * K() + "px"; }

  function renderNodeInner(node, mount, parentId) {
    switch (node.type) {
      case "Window": return renderWindow(node, mount, currentOpts);
      case "Child": case "Panel": return renderChild(node, mount);
      case "Group": return renderGroup(node, mount);
      case "Row": case "SameLine": return renderRow(node, mount);
      case "Indent": return renderIndent(node, mount);
      case "Disabled": return renderDisabled(node, mount);
      case "ItemWidth": return renderItemWidth(node, mount);
      case "StyleColor": return renderStyleColor(node, mount);
      case "StyleVar": return renderPassthrough(node, mount);
      case "Tree": return renderTree(node, mount);
      case "Section": case "CollapsingHeader": return renderSection(node, mount);
      case "TabBar": return renderTabBar(node, mount);
      case "Tab": return renderPassthrough(node, mount);
      case "MenuBar": return renderMenuBar(node, mount);

      case "Text": return void mount.appendChild(el("div", "bui-txt", shownText(node, String(getProp(node.props, "text") ?? ""))));
      case "TextColored": {
        const d = el("div", "bui-txt", shownText(node, String(getProp(node.props, "text") ?? "")));
        const ovColour = liveColour((liveOf(node) || {}).textColor);
        d.style.color = ovColour || rgb(getProp(node.props, "color") || [255, 200, 80]);
        mount.appendChild(d);
        break;
      }
      case "TextDisabled": mount.appendChild(el("div", "bui-txt bui-dim", shownText(node, String(getProp(node.props, "text") ?? "")))); break;
      case "TextWrapped": mount.appendChild(el("div", "bui-txt bui-wrap", shownText(node, String(getProp(node.props, "text") ?? "")))); break;
      case "BulletText": {
        const d = el("div", "bui-txt", "• " + shownText(node, String(getProp(node.props, "text") ?? "")));
        mount.appendChild(d);
        break;
      }
      case "Bullet": mount.appendChild(el("div", "bui-bullet-row")); break;
      case "Tooltip": {
        // Design mode only: the game does not draw tooltips, so their children show in a dashed frame here.
        if (!designMode()) break;
        const t = el("div", "bui-tip-design");
        (node.children || []).forEach((ch) => renderNode(ch, t, node.id));
        mount.appendChild(t);
        break;
      }

      case "Separator": mount.appendChild(el("div", "bui-sep")); break;
      case "SeparatorText": {
        const d = el("div", "bui-sep-txt");
        d.appendChild(el("span", null, String(getProp(node.props, "label") ?? "")));
        mount.appendChild(d);
        break;
      }
      case "Spacing": {
        const d = el("div", "bui-spacing");
        d.style.height = px((getProp(node.props, "amount") ?? 0.035) * L.U);
        mount.appendChild(d);
        break;
      }
      case "NewLine": mount.appendChild(el("div", "bui-newline")); break;
      case "Dummy": {
        const s = getProp(node.props, "size") || [0.2, 0.2];
        const d = el("div", "bui-dummy");
        d.style.width = px(s[0] * L.U);
        d.style.height = px(s[1] * L.U);
        mount.appendChild(d);
        break;
      }

      case "Button": case "SmallButton": case "ArrowButton":
      case "InvisibleButton": case "ImageButton": case "ColorButton":
        return renderButton(node, mount);

      case "Checkbox": return renderCheckbox(node, mount);
      case "RadioButton": return renderRadio(node, mount, parentId);
      case "ProgressBar": return renderProgress(node, mount);
      case "SliderFloat": case "SliderInt": case "DragFloat": case "DragInt": return renderSlider(node, mount);
      case "InputText": case "InputInt": case "InputFloat": return renderInput(node, mount);
      case "ColorEdit3": case "ColorEdit4": case "ColorPicker4": return renderColor(node, mount);
      case "Combo": case "Select": return renderCombo(node, mount);
      case "ListBox": return renderListBox(node, mount);
      case "Selectable": return renderSelectable(node, mount);
      case "PlotLines": case "PlotHistogram": return renderPlot(node, mount);
    }
  }

  function labelOf(node) { return T(shownText(node, String(getProp(node.props, "label") ?? ""))); }

  // A control and its label written to its right, as in the game (see sideLabel in uilib-layout.js).
  function frame(node, mount, control) {
    const wrap = el("div", "bui-frow");
    wrap.appendChild(control);
    const lbl = labelOf(node);
    if (lbl) wrap.appendChild(el("span", "bui-side", lbl));
    mount.appendChild(wrap);
    return wrap;
  }

  // ---- containers --------------------------------------------------
  function renderWindow(node, mount, opts) {
    // A window closed in the preview stays closed until the preview is left (reset).
    if (closedWins.has(node.id)) return;
    const w = el("div", "bui-window");
    const size = getProp(node.props, "options.size") || [2.42, 1.8];
    const pos = getProp(node.props, "options.pos") || [0, 0];
    const u = (opts && opts.unit) || 0;
    if (u) {
      // Bloxd positions windows around the screen centre, y pointing up.
      w.style.position = "absolute";
      // Minimum sizes: a window grows to hold its content, it never scrolls.
      w.style.minWidth = size[0] * u + "px";
      w.style.left = "calc(50% + " + pos[0] * u + "px)";
      w.style.top = "calc(50% - " + pos[1] * u + "px)";
      w.style.transform = "translate(-50%, -50%)";
      w.style.minHeight = size[1] * u + "px";
    }
    const titleBar = el("div", "bui-win-title", shownText(node, String(getProp(node.props, "title") ?? labelOf(node) ?? T("Fenêtre"))));
    // The title bar has its own colour (titleBgColor); empty = the theme title colour.
    const tb = getProp(node.props, "titleBgColor");
    if (typeof tb === "string" && HEX.test(tb)) titleBar.style.background = tb;
    if (getProp(node.props, "closable") !== false) {
      // Same cross as in the game (it closes the window there; here it only shows it).
      const cross = el("span", "bui-win-close", "×");
      titleBar.appendChild(cross);
      // In the preview the cross hides this window (as in the game). When no window is left, the
      // preview is left (the app's callback); otherwise the screen is drawn again without it.
      cross.addEventListener("click", (e) => {
        if (designMode()) return;
        e.stopPropagation();
        closedWins.add(node.id);
        const left = (current && current.root.children || []).some((c) => c.type === "Window" && !c.hidden
          && getProp(c.props, "show") !== false && !closedWins.has(c.id));
        if (!left && currentOpts.onAllClosed) currentOpts.onAllClosed();
        else if (currentOpts.onWindowClosed) currentOpts.onWindowClosed(); // the app redraws its whole screen
        else rerender();
      });
    }
    w.appendChild(titleBar);
    const body = el("div", "bui-win-body");
    if (u) body.style.flex = "1 1 auto";
    (node.children || []).forEach((c) => renderNode(c, body, node.id));
    w.appendChild(body);
    // Visible off: hidden in the preview, dimmed in the editor (it stays selectable there).
    if (getProp(node.props, "show") === false) w.classList.add("is-hidden");
    // Collapsible: in the preview, a click on the title bar folds the window to its title bar.
    if (getProp(node.props, "options.collapsible") !== false) {
      titleBar.style.cursor = "pointer";
      titleBar.addEventListener("click", () => {
        if (!document.getElementById("stage").classList.contains("is-preview")) return;
        const folded = body.style.display !== "none";
        // Like the game, the title bar stays where it is: the window hangs from its top edge
        // (measured now), so folding or unfolding only moves what is below the title bar.
        if (u && w.offsetParent) {
          const top = w.getBoundingClientRect().top - w.offsetParent.getBoundingClientRect().top;
          w.style.top = top + "px";
          w.style.transform = "translate(-50%, 0)";
        }
        body.style.display = folded ? "none" : "";
        w.style.minHeight = folded ? "0" : (u ? size[1] * u + "px" : "");
      });
    }
    mount.appendChild(w);
  }

  function renderChild(node, mount) {
    const c = el("div", "bui-panel");
    const size = getProp(node.props, "size") || [0, 0.6];
    c.style.minWidth = px(size[0] * L.U);
    c.style.minHeight = px(size[1] * L.U);
    const bg = getProp(node.props, "bg");
    if (bg) c.style.background = typeof bg === "string" ? bg : rgba(bg);
    (node.children || []).forEach((ch) => renderNode(ch, c, node.id));
    mount.appendChild(c);
  }

  function renderGroup(node, mount) {
    const g = el("div", "bui-group");
    (node.children || []).forEach((ch) => renderNode(ch, g, node.id));
    mount.appendChild(g);
  }

  function renderRow(node, mount) {
    const r = el("div", "bui-row");
    r.style.gap = px((getProp(node.props, "gap") ?? 0.1) * L.U);
    (node.children || []).forEach((ch) => renderNode(ch, r, node.id));
    mount.appendChild(r);
  }

  function renderIndent(node, mount) {
    const i = el("div", "bui-indent");
    i.style.paddingLeft = px((getProp(node.props, "width") ?? 0.2) * L.U);
    (node.children || []).forEach((ch) => renderNode(ch, i, node.id));
    mount.appendChild(i);
  }

  function renderDisabled(node, mount) {
    const d = el("div", "bui-disabled");
    if (getProp(node.props, "disabled") !== false) d.classList.add("is-off");
    (node.children || []).forEach((ch) => renderNode(ch, d, node.id));
    mount.appendChild(d);
  }

  // Width of the value widgets in the children of an ItemWidth (uiLib: itemW, else FIELD_W).
  function renderItemWidth(node, mount) {
    const d = el("div", "bui-itemwidth");
    d.style.setProperty("--itemw", px((getProp(node.props, "width") ?? 1) * L.U));
    (node.children || []).forEach((ch) => renderNode(ch, d, node.id));
    mount.appendChild(d);
  }

  function renderStyleColor(node, mount) {
    const d = el("div", "bui-stylecolor");
    (node.children || []).forEach((ch) => renderNode(ch, d, node.id));
    mount.appendChild(d);
  }

  function renderPassthrough(node, mount) {
    const d = el("div", "bui-passthrough");
    (node.children || []).forEach((ch) => renderNode(ch, d, node.id));
    mount.appendChild(d);
  }

  // Design mode: children are always rendered (a collapsed child could not be selected).
  function designMode() { return !!(currentOpts && currentOpts.onSelect); }

  function containsId(node, id) {
    return node.id === id || (node.children || []).some((c) => containsId(c, id));
  }

  // A header that folds its children (uiLib: a full-width box in the title colour, the arrow before its label).
  function foldable(node, cls, open) {
    const wrap = el("div", cls);
    const head = el("div", "bui-sec-head");
    const arrow = el("span", "bui-arrow", open ? "▾" : "▸");
    head.appendChild(arrow);
    head.appendChild(el("span", null, " " + labelOf(node)));
    wrap.appendChild(head);
    const body = el("div", "bui-sec-body");
    body.style.display = open || designMode() ? "" : "none";
    return { wrap, head, arrow, body };
  }

  function renderTree(node, mount) {
    let open = node._open !== undefined ? node._open : !!getProp(node.props, "defaultOpen");
    const f = foldable(node, "bui-tree", open);
    // Children are always built (hidden while folded), so they can be shown when the header is opened.
    (node.children || []).forEach((c) => renderNode(c, f.body, node.id));
    f.wrap.appendChild(f.body);
    f.head.addEventListener("click", () => {
      open = !open; node._open = open;
      f.arrow.textContent = open ? "▾" : "▸";
      f.body.style.display = open ? "" : "none";
    });
    mount.appendChild(f.wrap);
  }

  function renderSection(node, mount) {
    let open = node._open !== undefined ? node._open : getProp(node.props, "open") !== false;
    const f = foldable(node, "bui-section", open);
    // Children are always built (hidden while folded), so they can be shown when the header is opened.
    (node.children || []).forEach((c) => renderNode(c, f.body, node.id));
    f.wrap.appendChild(f.body);
    f.head.addEventListener("click", () => {
      open = !open; node._open = open;
      f.arrow.textContent = open ? "▾" : "▸";
      f.body.style.display = open ? "" : "none";
    });
    mount.appendChild(f.wrap);
  }

  function renderTabBar(node, mount) {
    const wrap = el("div", "bui-tabbar");
    const bar = el("div", "bui-tab-bar");
    const panels = [];
    const tabs = node.children || [];
    // Design mode: show the tab that holds the selected node; a tab button selects its Tab.
    let active = 0;
    if (designMode() && currentOpts.selectedId) {
      const k = tabs.findIndex((t) => containsId(t, currentOpts.selectedId));
      if (k >= 0) active = k;
    }
    tabs.forEach((tab, i) => {
      const btn = el("button", "bui-tab-btn", labelOf(tab));
      btn.setAttribute("data-node-id", tab.id);
      if (i === active) btn.classList.add("is-active");
      btn.addEventListener("click", () => {
        active = i;
        wrap.querySelectorAll(".bui-tab-btn").forEach((b, j) =>
          b.classList.toggle("is-active", j === i));
        wrap.querySelectorAll(".bui-tab-panel").forEach((p, j) =>
          (p.style.display = j === i ? "" : "none"));
      });
      bar.appendChild(btn);
      const panel = el("div", "bui-tab-panel");
      if (i !== active) panel.style.display = "none";
      (tab.children || []).forEach((c) => renderNode(c, panel, node.id));
      panels.push(panel);
    });
    wrap.appendChild(bar);
    panels.forEach((p) => wrap.appendChild(p));
    mount.appendChild(wrap);
  }

  function renderMenuBar(node, mount) {
    const menus = getProp(node.props, "menus") || [];
    const bar = el("div", "bui-menubar");
    menus.forEach((m) => bar.appendChild(el("span", "bui-menu", String(m))));
    mount.appendChild(bar);
  }

  // ---- buttons -----------------------------------------------------
  // Clicking a Button runs its action (or opens its page), then refreshes.
  function afterAction() {
    if (current && current.opts.onAction) current.opts.onAction(data);
    else rerender();
  }

  function renderButton(node, mount) {
    let b;
    if (node.type === "ArrowButton") {
      const dir = { up: "▲", down: "▼", left: "◀", right: "▶" }[getProp(node.props, "direction")] || "▶";
      b = el("button", "bui-btn bui-arrow-btn", dir);
    } else if (node.type === "ImageButton") {
      b = el("button", "bui-btn", String(getProp(node.props, "icon") ?? "?"));
    } else if (node.type === "ColorButton") {
      b = el("button", "bui-btn bui-color-btn");
      b.style.background = rgb(getProp(node.props, "color") || [255, 255, 255]);
    } else {
      b = el("button", "bui-btn", labelOf(node) || T("Bouton"));
    }
    if (node.type === "InvisibleButton") b.classList.add("bui-invisible");
    b.addEventListener("click", () => {
      const goto = getProp(node.props, "goto");
      if (goto) data.page = goto;
      else runCode(getProp(node.props, "onClick"));
      afterAction();
    });
    mount.appendChild(b);
  }

  // ---- toggles -----------------------------------------------------
  // A box with its mark (✓ or ●) and the label to its right. The real input sits over the box.
  function toggleBox(node, mount, type, checked, mark, onChange) {
    const row = el("label", "bui-inline");
    const box = el("span", "bui-cbox", checked ? mark : "");
    const input = el("input");
    input.type = type;
    input.checked = checked;
    if (type === "radio") input.name = "radio_" + (node.id || "g");
    input.addEventListener("change", () => onChange(input.checked));
    box.appendChild(input);
    row.appendChild(box);
    const lbl = labelOf(node);
    if (lbl) row.appendChild(el("span", "bui-lbl", lbl));
    mount.appendChild(row);
  }

  function renderCheckbox(node, mount) {
    toggleBox(node, mount, "checkbox", !!val(node, "checked", false), "✓", (on) => {
      setVal(node, "checked", on); rerender();
    });
  }

  function renderRadio(node, mount, parentId) {
    toggleBox(node, mount, "radio", !!val(node, "selected", false), "●", () => {
      setVal(node, "selected", true); rerender();
    });
  }

  function renderProgress(node, mount) {
    // The code of the widget (bar.fraction = 0.5) wins over the design value, as in the generated script.
    const live = liveOf(node);
    const raw = live && live.fraction !== undefined && live.fraction !== null ? Number(live.fraction) : NaN;
    const frac = Math.max(0, Math.min(1, isFinite(raw) ? raw : Number(val(node, "value", 0)) || 0));
    const wrap = el("div", "bui-progress");
    const track = el("div", "bui-progress-track");
    const fill = el("div", "bui-progress-fill");
    fill.style.width = frac * 100 + "%";
    const fc = liveColour(node.props && node.props.fillColor);
    if (fc) fill.style.background = fc; // own colour; else the theme's fill
    track.appendChild(fill);
    wrap.appendChild(track);
    mount.appendChild(wrap);
  }

  // ---- value widgets (same numbers as uiLib-layout.js) -----------------
  function isFloat(node) { return /Float/.test(node.type); }
  function isInt(node) { return /Int/.test(node.type) && !isFloat(node); }

  // Slider and drag widgets: "−" and "+" step the value, the track shows the fraction and the value.
  function renderSlider(node, mount) {
    const intLike = /Int$/.test(node.type);
    const isDrag = node.type.indexOf("Drag") === 0;
    const min = +getProp(node.props, "min") || 0;
    const max = getProp(node.props, "max") ?? (intLike ? 100 : 1);
    const step = +(isDrag ? (getProp(node.props, "speed") ?? 1) : (getProp(node.props, "step") ?? (intLike ? 1 : 0.01))) || (intLike ? 1 : 0.01);
    const v = +val(node, "value", intLike ? 25 : 0.5) || 0;
    const dec = intLike ? 0 : Math.min(4, Math.max(0, Math.ceil(-Math.log10(step))));
    const set = (x) => {
      const nv = Math.max(min, Math.min(max, x));
      setVal(node, "value", intLike ? Math.round(nv) : Number(nv.toFixed(6)));
      rerender();
    };
    const ctrl = el("div", "bui-ctrl");
    const minus = el("button", "bui-step", "−");
    const track = el("div", "bui-track");
    const fill = el("div", "bui-fill");
    fill.style.width = Math.max(0, Math.min(1, (v - min) / ((+max - min) || 1))) * 100 + "%";
    const shown = el("span", "bui-val", intLike ? String(Math.round(v)) : v.toFixed(dec));
    const plus = el("button", "bui-step", "+");
    minus.addEventListener("click", () => set(v - step));
    plus.addEventListener("click", () => set(v + step));
    track.appendChild(fill);
    track.appendChild(shown);
    ctrl.appendChild(minus);
    ctrl.appendChild(track);
    ctrl.appendChild(plus);
    frame(node, mount, ctrl);
  }

  // InputText / InputInt / InputFloat: a field; the value is kept as typed (numbers are parsed).
  function renderInput(node, mount) {
    const isStr = node.type === "InputText";
    const inp = el("input", "bui-field");
    inp.type = "text";
    inp.value = String(val(node, "value", isStr ? "" : 0) ?? "");
    inp.addEventListener("change", () => {
      if (isStr) { setVal(node, "value", inp.value); rerender(); return; }
      const n = node.type === "InputInt" ? parseInt(inp.value, 10) : parseFloat(inp.value);
      if (!isNaN(n)) setVal(node, "value", n);
      rerender();
    });
    frame(node, mount, inp);
  }

  // Combo: a field showing the current item; a click moves to the next one, as in the game.
  function renderCombo(node, mount) {
    const items = (getProp(node.props, "items") || []).map(String);
    const cur = Number(val(node, "value", 0)) || 0;
    const field = el("div", "bui-field bui-combo", items.length ? String(items[cur] ?? "") : "");
    field.addEventListener("click", () => {
      if (!items.length) return;
      setVal(node, "value", (cur + 1) % items.length); rerender();
    });
    frame(node, mount, field);
  }

  // ListBox: one full-width row per item, the selected row in the selection colour. Clicking picks it.
  function renderListBox(node, mount) {
    const items = (getProp(node.props, "items") || []).map(String);
    const cur = Number(val(node, "value", 0)) || 0;
    const list = el("div", "bui-list");
    items.forEach((it, i) => {
      const r = el("div", "bui-listrow" + (i === cur ? " is-sel" : ""), it);
      r.addEventListener("click", () => { setVal(node, "value", i); rerender(); });
      list.appendChild(r);
    });
    frame(node, mount, list);
  }

  function renderSelectable(node, mount) {
    const d = el("div", "bui-selectable" + (val(node, "selected", false) ? " is-sel" : ""));
    d.textContent = labelOf(node);
    // A click toggles it, as in the generated script.
    d.addEventListener("click", () => { setVal(node, "selected", !val(node, "selected", false)); rerender(); });
    mount.appendChild(d);
  }

  // Colour: a plain block in the colour; the native picker sits over it. The alpha, if any, is kept.
  function renderColor(node, mount) {
    const cur = val(node, "value", [255, 255, 255]);
    const sw = el("div", "bui-swatch");
    sw.style.background = hexOf(cur);
    const input = el("input");
    input.type = "color";
    input.value = hexOf(cur);
    input.addEventListener("input", () => {
      const base = rgbOf(input.value);
      setVal(node, "value", cur && cur[3] !== undefined ? [...base, cur[3]] : base);
      rerender();
    });
    sw.appendChild(input);
    frame(node, mount, sw);
  }

  // Plot: vertical bars in the selection colour, as Bloxd draws both kinds.
  function renderPlot(node, mount) {
    const values = (val(node, "values", []) || []).map(Number).filter((v) => Number.isFinite(v));
    const plot = el("div", "bui-plot");
    const mx = Math.max(1e-9, ...values.map(Math.abs));
    values.forEach((v) => {
      const bar = el("div", "bui-bar");
      bar.style.height = Math.max(2, Math.round((Math.abs(v) / mx) * L.PLOT_H)) * K() + "px";
      plot.appendChild(bar);
    });
    frame(node, mount, plot);
  }

  // ---- color helpers ----------------------------------------------
  function rgb(arr) {
    const a = arr || [255, 255, 255];
    return `rgb(${a[0] | 0}, ${a[1] | 0}, ${a[2] | 0})`;
  }
  function rgba(arr) {
    const a = arr || [255, 255, 255, 1];
    return `rgba(${a[0] | 0}, ${a[1] | 0}, ${a[2] | 0}, ${a[3] === undefined ? 1 : a[3]})`;
  }
  function hexOf(arr) {
    const a = arr || [255, 255, 255];
    const h = (x) => ("0" + (x & 255).toString(16)).slice(-2);
    return "#" + h(a[0]) + h(a[1]) + h(a[2]);
  }
  function rgbOf(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 255, 255];
  }

  // ---- entry point ------------------------------------------------
  // Re-draws the last tree with the current live state (after an interaction).
  function rerender() {
    if (current) render(current.mount, current.root, false, current.opts);
  }

  let currentOpts = {};
  let selHandler = null;
  // Design mode: pointer events never reach the widgets; a click selects the node.
  function setSelection(mount, onSelect) {
    if (selHandler) {
      mount.removeEventListener("click", selHandler, true);
      // Only mousedown is cancelled: cancelling pointerdown would also suppress mousedown (drag, menus).
      ["mousedown", "touchstart"].forEach((t) => mount.removeEventListener(t, blockEvent, true));
      selHandler = null;
    }
    mount.classList.toggle("bui-selectable", !!onSelect);
    if (!onSelect) return;
    selHandler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== "click") return;
      const t = e.target.closest && e.target.closest("[data-node-id]");
      onSelect(t && mount.contains(t) ? t.getAttribute("data-node-id") : null);
    };
    mount.addEventListener("click", selHandler, true);
    ["mousedown", "touchstart"].forEach((t) => mount.addEventListener(t, blockEvent, true));
  }
  function blockEvent(e) { e.preventDefault(); e.stopPropagation(); }

  // opts: { selectedId, onSelect } — onSelect(nodeId) is called on click in Design mode.
  function render(mount, root, doReset, opts) {
    if (!mount) return;
    document.querySelectorAll(".bui-im-layer").forEach((l) => l.remove());
    opts = opts || {};
    current = { mount, root, opts };
    currentOpts = opts;
    mount.style.setProperty("--k", String(K()));
    if (doReset) { data = {}; live = {}; }
    liveIdList = opts.widgetIds || window.BUI_UILIB_LAYOUT.collectLiveIds(root, []);
    seedMissing(root);
    seedWidgets(liveIdList);
    mount.innerHTML = "";
    const kids = (root.children || []).filter((c) => !c.hidden);
    kids.forEach((c) => renderNode(c, mount, null));
    setSelection(mount, opts.onSelect || null);
    if (opts.selectedId) {
      mount.querySelectorAll('[data-node-id="' + opts.selectedId + '"]').forEach((sel) => sel.classList.add("bui-selected"));
    }
  }

  // ---- ImGui projects (preview mode) ----------------------------
  // The preview reads the same setup({ gui, state, app }) as the generated script (codegen-imgui previewSetup):
  // app(state) gives the tree of h(...) nodes, drawn here. A click or a change runs the same callbacks, then redraws.
  let imState = null; // { data, opts } kept across redraws until the preview is reset
  let imStyle = {}; // the style of the generated gui(): window, title, text and button colours

  function renderImgui(mount, options, opts) {
    const fresh = options.state("preview");
    if (!imState) imState = { data: fresh, pageId: undefined };
    Object.keys(fresh).forEach((k) => { if (!(k in imState.data)) imState.data[k] = fresh[k]; });
    if (opts.pageId !== imState.pageId) {
      // The editor chose another page: its menu is the one shown.
      imState.pageId = opts.pageId;
      imState.data.__menu = opts.pageId;
    } else if (imState.data.__menu !== imState.pageId) {
      // A button opened another menu (openMenu): the editor follows it.
      imState.pageId = imState.data.__menu;
      if (opts.onAction) opts.onAction({ page: imState.data.__menu });
      return;
    }
    imState.opts = opts;
    currentOpts = opts;
    imStyle = (options.gui ? options.gui("preview") : {}).style || {};
    // Edit mode's click-to-select would take every click before the buttons: it is switched off here.
    setSelection(mount, null);
    // The edit view (uiLib nodes) is removed; the scene frame and the ImGui layer stay.
    Array.from(mount.children).forEach((c) => {
      if (c.id !== "sceneFrame" && !c.classList.contains("bui-im-layer")) c.remove();
    });
    options.__data = imState.data;
    options.__onClose = () => { if (imState.opts.onAllClosed) imState.opts.onAllClosed(); };
    const draw = () => {
      // The windows go in a layer inside the scene frame, so their centre is the frame's centre.
      const layer = imLayer(mount, opts.sceneSize);
      layer.innerHTML = "";
      layer.classList.add("bui-im");
      const tree = options.app(imState.data, "preview");
      (Array.isArray(tree) ? tree : [tree]).forEach((n) => ihNode(n, layer, draw));
    };
    draw();
  }

  // The layer of the ImGui windows: the box of the scene frame, placed the same way (centred on the screen),
  // whether the frame itself is shown or not.
  function imLayer(mount, sceneSize) {
    let layer = mount.querySelector(":scope > .bui-im-layer");
    if (!layer) {
      layer = el("div", "bui-im-layer");
      mount.appendChild(layer);
    }
    const [w, h] = sceneSize || [0, 0];
    Object.assign(layer.style, {
      position: "absolute", pointerEvents: "auto",
      left: "calc(50% - " + w / 2 + "px)", top: "calc(50% - " + h / 2 + "px)",
      width: w + "px", height: h + "px",
    });
    return layer;
  }

  // Size and place of a window, from its options (units as in the game).
  function ihWindowStyle(e, p) {
    const o = p.options || {};
    const size = Array.isArray(o.size) ? o.size : [2.42, 1.8];
    const pos = Array.isArray(o.pos) ? o.pos : [0, 0];
    e.style.position = "absolute";
    e.style.width = px(size[0] * L.U);
    e.style.height = px(size[1] * L.U);
    e.style.boxSizing = "border-box";
    e.style.display = "flex";
    e.style.flexDirection = "column";
    e.style.transform = "translate(-50%, -50%)";
    // Positions are relative to the centre of the scene frame (the dashed area), as in the editor's view.
    e.style.left = "calc(50% + " + px(pos[0] * L.U) + ")";
    e.style.top = "calc(50% - " + px(pos[1] * L.U) + ")";
    e.style.background = imStyle.windowBg || "#0f1731";
    e.style.border = "1px solid #3a5f80";
    e.style.borderRadius = "4px";
    e.style.padding = px(L.PAD);
    e.style.color = imStyle.text || "#e6eefc";
  }

  function ihText(n) {
    return (n.children || []).map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : "")).join("");
  }

  function ihHex(rgb) {
    return "#" + rgb.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  }
  function ihRgb(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
  }

  // One node of the tree. Each change calls the node's callback (onClick / onChange) and redraws the interface.
  function ihNode(n, mount, draw) {
    if (n === null || n === undefined || n === false || n === true) return;
    if (typeof n !== "object") { mount.appendChild(el("div", "bui-ih-text", String(n))); return; }
    const p = n.props || {};
    const kids = n.children || [];
    const into = (target) => kids.forEach((c) => ihNode(c, target, draw));
    const line = (label) => {
      const row = el("label", "bui-ih-row");
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = px(L.GAP);
      row.style.margin = px(4);
      row.appendChild(el("span", null, label));
      return row;
    };
    const changed = (fn) => (v) => { if (fn) fn(v); draw(); };
    switch (n.type) {
      case "Window": {
        const wrap = el("div", "bui-ih-win");
        ihWindowStyle(wrap, p);
        const head = el("div", "bui-ih-title");
        head.style.display = "flex";
        head.style.justifyContent = "space-between";
        head.style.background = imStyle.titleBg || "#1b274a";
        head.style.margin = px(-L.PAD);
        head.style.padding = px(6) + " " + px(L.PAD);
        head.appendChild(el("span", null, String(p.title ?? "")));
        if (p.closable !== false) {
          const x = el("button", "bui-ih-close", "×");
          x.addEventListener("click", (e) => { e.stopPropagation(); if (p.onClose) p.onClose(); draw(); });
          head.appendChild(x);
        }
        wrap.appendChild(head);
        const body = el("div", "bui-ih-body");
        body.style.flex = "1 1 auto";
        body.style.overflow = "auto";
        into(body);
        wrap.appendChild(body);
        mount.appendChild(wrap);
        return;
      }
      case "Section":
      case "Tree": {
        const isSection = n.type === "Section";
        let open = isSection ? !!p.open : !!p.defaultOpen;
        const f = foldable(n, "bui-ih-fold", open);
        into(f.body);
        f.wrap.appendChild(f.body);
        f.head.addEventListener("click", () => {
          open = !open;
          if (isSection && p.onChange) p.onChange(open);
          draw();
        });
        mount.appendChild(f.wrap);
        return;
      }
      case "Text": case "TextWrapped": case "TextDisabled": case "LabelText": {
        const e = el("div", "bui-ih-text", String(p.text ?? p.value ?? ihText(n)));
        if (n.type === "TextDisabled") e.style.opacity = "0.6";
        mount.appendChild(e);
        return;
      }
      case "Button": case "SmallButton": {
        const b = el("button", "bui-ih-btn", String(p.label ?? ""));
        b.style.background = "var(--ih-btn, " + (imStyle.button || "#1e69e3") + ")";
        if (p.tooltip) b.title = String(p.tooltip);
        b.style.color = imStyle.text || "#ffffff";
        b.addEventListener("click", (e) => { e.stopPropagation(); if (p.onClick) p.onClick(); draw(); });
        mount.appendChild(b);
        return;
      }
      case "Separator": mount.appendChild(el("hr")); return;
      case "StyleColor": {
        // A colour scope: text colour on the text, button colour on the buttons inside.
        const wrap = el("div", "bui-ih-scope");
        if (p.name === "text" && p.value) wrap.style.color = String(p.value);
        if ((p.name === "button" || p.name === "buttonHover" || p.name === "buttonActive") && p.value) {
          wrap.style.setProperty("--ih-btn", String(p.value));
        }
        into(wrap);
        mount.appendChild(wrap);
        return;
      }
      case "TextColored": {
        const e = el("div", "bui-ih-text", String(p.text ?? ""));
        if (Array.isArray(p.color)) e.style.color = "rgb(" + p.color.slice(0, 3).join(",") + ")";
        mount.appendChild(e);
        return;
      }
      case "Bullet": {
        mount.appendChild(el("div", "bui-ih-text", "• " + ihText(n)));
        return;
      }
      case "Tooltip": return; // shown on hover in the game only
      case "ColorButton": {
        const sw = el("div", "bui-ih-swatch");
        const c = Array.isArray(p.color) ? p.color : [0, 0, 0];
        sw.style.background = "rgb(" + c.slice(0, 3).join(",") + ")";
        sw.style.width = px(L.LINE);
        sw.style.height = px(L.LINE);
        sw.style.margin = px(4);
        sw.addEventListener("click", (e) => { e.stopPropagation(); if (p.onClick) p.onClick(); draw(); });
        mount.appendChild(sw);
        return;
      }
      case "Checkbox": case "Selectable": {
        const row = line(String(p.label ?? ""));
        const box = el("input");
        box.type = "checkbox";
        box.checked = !!p.checked || !!p.selected;
        box.addEventListener("change", () => changed(p.onChange)(box.checked));
        row.prepend(box);
        mount.appendChild(row);
        return;
      }
      case "SliderFloat": case "SliderInt": case "DragFloat": case "DragInt":
      case "InputInt": case "InputFloat": {
        const row = line(String(p.label ?? ""));
        const isSlider = /^Slider/.test(n.type);
        const inp = el("input");
        inp.type = isSlider ? "range" : "number";
        if (p.min !== undefined) inp.min = p.min;
        if (p.max !== undefined) inp.max = p.max;
        inp.step = p.step !== undefined ? p.step : (/Int/.test(n.type) ? 1 : "any");
        inp.value = p.value ?? 0;
        // A change is applied on release / Enter, so the interface does not redraw under the pointer.
        inp.addEventListener("change", () => changed(p.onChange)(Number(inp.value)));
        row.appendChild(inp);
        mount.appendChild(row);
        return;
      }
      case "InputText": {
        const row = line(String(p.label ?? ""));
        const inp = el("input");
        inp.type = "text";
        inp.value = String(p.value ?? "");
        if (p.hint) inp.placeholder = String(p.hint);
        inp.addEventListener("change", () => changed(p.onChange)(inp.value));
        row.appendChild(inp);
        mount.appendChild(row);
        return;
      }
      case "ColorEdit3": case "ColorEdit4": case "ColorPicker4": {
        const v = Array.isArray(p.value) ? p.value : [0, 0, 0];
        const row = line(String(p.label ?? ""));
        const inp = el("input");
        inp.type = "color";
        inp.value = ihHex(v);
        inp.addEventListener("change", () => {
          const rgb = ihRgb(inp.value);
          const next = v.length > 3 ? rgb.concat([v[3]]) : rgb;
          changed(p.onChange)(next);
        });
        row.appendChild(inp);
        mount.appendChild(row);
        return;
      }
      default: {
        // Layout and style nodes (Child, Group, StyleColor, Indent...) show their content; other nodes are named.
        if (kids.length) { into(mount); return; }
        // A widget that has a text or a label shows it; a widget with neither shows its name.
        const shown = p.text ?? p.label;
        mount.appendChild(el("div", "bui-ih-text", shown !== undefined ? String(shown) : n.type));
      }
    }
  }

  window.BUI_PREVIEW = {
    render,
    renderImgui,
    rerender,
    getData: () => data,
    reset: () => { data = {}; live = {}; imState = null; closedWins = new Set(); },
  };
})();
