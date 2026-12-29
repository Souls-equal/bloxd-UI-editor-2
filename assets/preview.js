/* Bloxd UI Editor — Live preview.
 * Renders a DOM approximation of the ImGui tree so the author can see layout
 * and interact with widgets. Maintains a live `data` state and per-node live
 * values so sliders/inputs respond in real time (mirrors the in-game behaviour).
 */
(function () {
  const { WIDGETS, getProp } = window.BUI_WIDGETS;
  const { sanitizeName } = window.BUI_CODEGEN;

  let data = {};
  let live = {}; // per-node id live values for non-state widgets
  let current = null; // { mount, root, opts } of the last render, used by rerender()

  function reset(root) {
    data = {};
    live = {};
    seedMissing(root);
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
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function runCode(code) {
    if (!code) return;
    try {
      new Function("data", code)(data);
    } catch (e) {
      console.warn("Aperçu — action ignorée :", e);
    }
  }

  // ---- per-widget renderers ---------------------------------------
  function renderNode(node, mount, parentId) {
    const meta = WIDGETS[node.type];
    if (!meta || node.hidden) return;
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
  const BG_VARS = ["--t-win", "--t-title", "--t-btn", "--t-field", "--t-sel", "--t-fill"];
  // Main box role of each widget type -> its theme variable (roles without a variable are not drawn).
  const BG_VAR_OF = { Window: "--t-win", Child: "--t-title", Section: "--t-title", Tree: "--t-title", Tab: "--t-title",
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
    const own = (k) => (typeof props[k] === "string" && HEX.test(props[k]) ? props[k] : "");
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

  function renderNodeInner(node, mount, parentId) {
    const meta = WIDGETS[node.type];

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

      case "Text": return void mount.appendChild(el("div", "bui-txt", String(getProp(node.props, "text") ?? "")));
      case "TextColored": {
        const d = el("div", "bui-txt", String(getProp(node.props, "text") ?? ""));
        d.style.color = rgb(getProp(node.props, "color") || [255, 255, 255]);
        mount.appendChild(d);
        break;
      }
      case "TextDisabled": {
        const d = el("div", "bui-txt bui-dim", String(getProp(node.props, "text") ?? ""));
        mount.appendChild(d);
        break;
      }
      case "TextWrapped": {
        const d = el("div", "bui-txt bui-wrap", String(getProp(node.props, "text") ?? ""));
        mount.appendChild(d);
        break;
      }
      case "BulletText": {
        const d = el("div", "bui-txt");
        d.appendChild(el("span", "bui-bullet", "•"));
        d.appendChild(document.createTextNode(" " + String(getProp(node.props, "text") ?? "")));
        mount.appendChild(d);
        break;
      }
      case "Bullet": mount.appendChild(el("div", "bui-txt", "•")); break;
      case "Tooltip": {
        // Design mode only: the tooltip has no place of its own, so its children show in a dashed frame.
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
      case "Spacing": mount.appendChild(el("div", "bui-spacing")); break;
      case "NewLine": mount.appendChild(el("div", "bui-newline")); break;
      case "Dummy": {
        const s = getProp(node.props, "size") || [0.2, 0.2];
        const d = el("div", "bui-dummy");
        d.style.width = s[0] * 120 + "px";
        d.style.height = s[1] * 120 + "px";
        mount.appendChild(d);
        break;
      }

      case "Button": case "SmallButton": case "ArrowButton":
      case "InvisibleButton": case "ImageButton": case "ColorButton":
        return renderButton(node, mount);

      case "Checkbox": return renderCheckbox(node, mount);
      case "RadioButton": return renderRadio(node, mount, parentId);
      case "ProgressBar": return renderProgress(node, mount);
      case "SliderFloat": case "SliderInt":
      case "DragFloat": case "DragInt":
      case "InputInt": case "InputFloat":
        return renderSlider(node, mount);
      case "InputText": return renderInputText(node, mount);
      case "ColorEdit3": return renderColor3(node, mount);
      case "ColorEdit4": case "ColorPicker4": return renderColor4(node, mount);
      case "Combo": case "Select": return renderCombo(node, mount);
      case "ListBox": return renderListBox(node, mount);
      case "Selectable": return renderSelectable(node, mount);
      case "PlotLines": return renderPlot(node, mount, false);
      case "PlotHistogram": return renderPlot(node, mount, true);
    }
  }

  function labelOf(node) { return String(getProp(node.props, "label") ?? ""); }

  // ---- containers --------------------------------------------------
  function renderWindow(node, mount, opts) {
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
      w.style.display = "flex";
      w.style.flexDirection = "column";
    }
    const titleBar = el("div", "bui-win-title", String(getProp(node.props, "title") ?? labelOf(node) ?? "Fenêtre"));
    // The title bar has its own colour (titleBgColor); empty = the theme title colour.
    const tb = getProp(node.props, "titleBgColor");
    if (typeof tb === "string" && HEX.test(tb)) titleBar.style.background = tb;
    if (getProp(node.props, "closable") !== false) {
      // Same cross as in the game (it closes the window there; here it only shows it).
      titleBar.style.display = "flex";
      titleBar.style.alignItems = "center";
      titleBar.appendChild(el("span", "bui-win-close", "×"));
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
    const u = (currentOpts && currentOpts.unit) || 0;
    const size = getProp(node.props, "size");
    if (u && Array.isArray(size)) {
      if (size[0] > 0) c.style.minWidth = size[0] * u + "px";
      c.style.minHeight = size[1] * u + "px";
    }
    const bg = getProp(node.props, "bg");
    if (bg) c.style.background = rgba(bg);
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
    const gap = getProp(node.props, "gap");
    if (gap) r.style.gap = gap * 60 + "px";
    (node.children || []).forEach((ch) => renderNode(ch, r, node.id));
    mount.appendChild(r);
  }

  function renderIndent(node, mount) {
    const i = el("div", "bui-indent");
    i.style.paddingLeft = (getProp(node.props, "width") || 0.2) * 120 + "px";
    (node.children || []).forEach((ch) => renderNode(ch, i, node.id));
    mount.appendChild(i);
  }

  function renderDisabled(node, mount) {
    const d = el("div", "bui-disabled");
    if (getProp(node.props, "disabled") !== false) d.classList.add("is-off");
    (node.children || []).forEach((ch) => renderNode(ch, d, node.id));
    mount.appendChild(d);
  }

  function renderItemWidth(node, mount) {
    const d = el("div", "bui-itemwidth");
    d.style.width = (getProp(node.props, "width") || 1) * 200 + "px";
    (node.children || []).forEach((ch) => renderNode(ch, d, node.id));
    mount.appendChild(d);
  }

  function renderStyleColor(node, mount) {
    const d = el("div", "bui-stylecolor");
    d.style.color = rgb(getProp(node.props, "value") || [255, 255, 255]);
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

  function renderTree(node, mount) {
    let open = node._open !== undefined ? node._open : !!getProp(node.props, "defaultOpen");
    const wrap = el("div", "bui-tree");
    const head = el("div", "bui-tree-head");
    const arrow = el("span", "bui-arrow", open ? "▼" : "▶");
    head.appendChild(arrow);
    head.appendChild(el("span", null, " " + labelOf(node)));
    wrap.appendChild(head);
    const body = el("div", "bui-tree-body");
    if (open || designMode()) (node.children || []).forEach((c) => renderNode(c, body, node.id));
    wrap.appendChild(body);
    head.addEventListener("click", () => {
      open = !open; node._open = open;
      arrow.textContent = open ? "▼" : "▶";
      body.style.display = open ? "" : "none";
    });
    mount.appendChild(wrap);
  }

  function renderSection(node, mount) {
    let open = node._open !== undefined ? node._open : getProp(node.props, "open") !== false;
    if (open === undefined) open = true;
    const wrap = el("div", "bui-section");
    const head = el("div", "bui-sec-head");
    head.appendChild(el("span", "bui-arrow", open ? "▼" : "▶"));
    head.appendChild(el("span", null, " " + labelOf(node)));
    wrap.appendChild(head);
    const body = el("div", "bui-sec-body");
    if (open || designMode()) (node.children || []).forEach((c) => renderNode(c, body, node.id));
    wrap.appendChild(body);
    head.addEventListener("click", () => {
      open = !open; node._open = open;
      head.querySelector(".bui-arrow").textContent = open ? "▼" : "▶";
      body.style.display = open ? "" : "none";
    });
    mount.appendChild(wrap);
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
      b = el("button", "bui-btn", String(getProp(node.props, "icon") ?? "🖼"));
    } else if (node.type === "ColorButton") {
      b = el("button", "bui-btn bui-color-btn");
      b.style.background = rgb(getProp(node.props, "color") || [255, 80, 80]);
    } else if (node.type === "SmallButton") {
      b = el("button", "bui-btn bui-small-btn", labelOf(node));
    } else {
      b = el("button", "bui-btn", labelOf(node) || "Bouton");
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

  // ---- value widgets ----------------------------------------------
  function renderCheckbox(node, mount) {
    const row = el("label", "bui-inline");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = !!val(node, "checked", false);
    cb.addEventListener("change", () => {
      setVal(node, "checked", cb.checked); rerender();
    });
    row.appendChild(cb);
    row.appendChild(el("span", null, " " + labelOf(node)));
    mount.appendChild(row);
  }

  function renderRadio(node, mount, parentId) {
    const row = el("label", "bui-inline");
    const r = el("input");
    r.type = "radio";
    r.name = "radio_" + (parentId || "g");
    r.checked = !!val(node, "selected", false);
    r.addEventListener("change", () => { setVal(node, "selected", true); rerender(); });
    row.appendChild(r);
    row.appendChild(el("span", null, " " + labelOf(node)));
    mount.appendChild(row);
  }

  function renderProgress(node, mount) {
    const frac = Math.max(0, Math.min(1, Number(val(node, "value", 0)) || 0));
    const wrap = el("div", "bui-progress");
    const fill = el("div", "bui-progress-fill");
    fill.style.width = frac * 100 + "%";
    wrap.appendChild(fill);
    mount.appendChild(wrap);
  }

  function isFloat(node) { return /Float/.test(node.type); }
  function isInt(node) { return /Int/.test(node.type) && !isFloat(node); }

  function renderSlider(node, mount) {
    const lbl = labelOf(node);
    if (lbl) mount.appendChild(el("div", "bui-field-label", lbl));
    const row = el("div", "bui-slider-row");
    const range = el("input");
    range.type = "range";
    const min = Number(getProp(node.props, "min") ?? 0);
    const max = Number(getProp(node.props, "max") ?? (isFloat(node) ? 1 : 100));
    const step = Number(getProp(node.props, "step") ?? (isFloat(node) ? 0.01 : 1));
    range.min = min; range.max = max; range.step = step;
    range.value = Number(val(node, "value", 0)) || 0;
    const num = el("input", "bui-num");
    num.type = "number"; num.step = step; num.value = range.value;
    const sync = (v) => {
      let nv = Number(v);
      if (isInt(node)) nv = Math.round(nv);
      setVal(node, "value", nv); num.value = nv; range.value = nv;
    };
    range.addEventListener("input", () => { sync(range.value); rerender(); });
    num.addEventListener("change", () => { sync(num.value); rerender(); });
    row.appendChild(range);
    row.appendChild(num);
    mount.appendChild(row);
  }

  function renderInputText(node, mount) {
    const lbl = labelOf(node);
    if (lbl) mount.appendChild(el("div", "bui-field-label", lbl));
    const inp = el("input", "bui-text");
    inp.type = "text";
    inp.placeholder = String(getProp(node.props, "hint") ?? "");
    inp.value = String(val(node, "value", "") ?? "");
    inp.addEventListener("change", () => { setVal(node, "value", inp.value); rerender(); });
    mount.appendChild(inp);
  }

  function renderColor3(node, mount) {
    const lbl = labelOf(node);
    if (lbl) mount.appendChild(el("div", "bui-field-label", lbl));
    const input = el("input", "bui-color");
    input.type = "color";
    input.value = hexOf(val(node, "value", [255, 255, 255]));
    input.addEventListener("input", () => {
      setVal(node, "value", rgbOf(input.value));
      rerender();
    });
    mount.appendChild(input);
  }

  function renderColor4(node, mount) {
    const wrap = el("div", "bui-color4");
    const input = el("input", "bui-color");
    input.type = "color";
    const cur = val(node, "value", [255, 255, 255, 1]);
    input.value = hexOf(cur);
    const alpha = el("input", "bui-num");
    alpha.type = "number"; alpha.min = 0; alpha.max = 1; alpha.step = 0.05;
    alpha.value = (cur && cur[3] !== undefined) ? cur[3] : 1;
    input.addEventListener("input", () => {
      const base = rgbOf(input.value);
      setVal(node, "value", [base[0], base[1], base[2], Number(alpha.value)]);
      rerender();
    });
    alpha.addEventListener("change", () => {
      const base = rgbOf(input.value);
      setVal(node, "value", [base[0], base[1], base[2], Number(alpha.value)]);
      rerender();
    });
    wrap.appendChild(input);
    wrap.appendChild(alpha);
    mount.appendChild(wrap);
  }

  function renderCombo(node, mount) {
    const lbl = labelOf(node);
    if (lbl) mount.appendChild(el("div", "bui-field-label", lbl));
    const sel = el("select", "bui-select");
    const items = getProp(node.props, "items") || [];
    items.forEach((it, i) => {
      const o = el("option", null, String(it));
      o.value = i;
      sel.appendChild(o);
    });
    sel.value = Number(val(node, "value", 0)) || 0;
    sel.addEventListener("change", () => { setVal(node, "value", Number(sel.value)); rerender(); });
    mount.appendChild(sel);
  }

  function renderListBox(node, mount) {
    const sel = el("select", "bui-select bui-listbox");
    sel.size = Math.max(2, Math.min(6, (getProp(node.props, "items") || []).length));
    const items = getProp(node.props, "items") || [];
    items.forEach((it, i) => {
      const o = el("option", null, String(it));
      o.value = i; sel.appendChild(o);
    });
    sel.value = Number(val(node, "value", 0)) || 0;
    sel.addEventListener("change", () => { setVal(node, "value", Number(sel.value)); rerender(); });
    mount.appendChild(sel);
  }

  function renderSelectable(node, mount) {
    const d = el("div", "bui-selectable" + (val(node, "selected", false) ? " is-sel" : ""));
    d.textContent = labelOf(node);
    // A click toggles it, as in the generated script.
    d.addEventListener("click", () => { setVal(node, "selected", !val(node, "selected", false)); rerender(); });
    mount.appendChild(d);
  }

  function renderPlot(node, mount, bars) {
    const values = val(node, "values", []) || [];
    const w = 220, h = 60;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("class", "bui-plot");
    svg.setAttribute("width", "183");
    svg.setAttribute("height", "42");
    svg.setAttribute("preserveAspectRatio", "none"); // the chart fills its box, as in Bloxd
    const max = Math.max(1, ...values.map(Number));
    const n = values.length || 1;
    if (bars) {
      values.forEach((v, i) => {
        const bw = w / n;
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", i * bw + 1);
        rect.setAttribute("y", h - (Number(v) / max) * h);
        rect.setAttribute("width", bw - 2);
        rect.setAttribute("height", (Number(v) / max) * h);
        rect.style.fill = "var(--t-fill, #3481e4)";
        svg.appendChild(rect);
      });
    } else {
      const pts = values.map((v, i) =>
        `${(i / (n - 1 || 1)) * w},${h - (Number(v) / max) * h}`).join(" ");
      const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      poly.setAttribute("points", pts);
      poly.setAttribute("fill", "none");
      poly.setAttribute("stroke", "#4a9eff");
      poly.setAttribute("stroke-width", "2");
      svg.appendChild(poly);
    }
    // Bloxd draws the label beside the chart, on the same row.
    const row = el("div", "bui-plot-row");
    row.appendChild(svg);
    const lbl = labelOf(node);
    if (lbl) row.appendChild(el("span", "bui-plot-label", lbl));
    mount.appendChild(row);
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
    opts = opts || {};
    current = { mount, root, opts };
    currentOpts = opts;
    if (doReset) { data = {}; live = {}; }
    seedMissing(root);
    mount.innerHTML = "";
    const kids = (root.children || []).filter((c) => !c.hidden);
    kids.forEach((c) => renderNode(c, mount, null));
    setSelection(mount, opts.onSelect || null);
    if (opts.selectedId) {
      mount.querySelectorAll('[data-node-id="' + opts.selectedId + '"]').forEach((sel) => sel.classList.add("bui-selected"));
    }
  }

  window.BUI_PREVIEW = {
    render,
    rerender,
    getData: () => data,
    reset: () => { data = {}; live = {}; },
  };
})();
