/* Bloxd UI Editor — Application logic.
 * Wires the palette, structure outline, inspector, live preview and code
 * generation together. No framework, plain DOM.
 */
(function () {
  "use strict";
  const { WIDGETS, CATEGORIES, createNode, getProp, setProp, uid } = window.BUI_WIDGETS;
  const { generate } = window.BUI_CODEGEN;
  const { render: renderPreview } = window.BUI_PREVIEW;

  const STORE_KEY = "bui_project_v1";
  const $ = (id) => document.getElementById(id);

  // ---------------- project model ----------------
  function defaultGui() {
    return {
      style: { fontMode: "sans", textScale: 1.2, borderSize: 1 },
      showCursor: true, canvasDist: 3.4, fov: 80, hideHud: true,
      maxBoxes: 160, cursorOriginMode: "camera",
    };
  }

  function demoProject() {
    const root = { type: "Root", children: [] };
    const win = createNode("Window");
    win.props.title = "Mon interface Bloxd";

    const sec = createNode("Section");
    sec.props.label = "Réglages";
    sec.props.open = true;

    const chk = createNode("Checkbox");
    chk.props.label = "Activé"; chk.props.checked = true; chk.props.state = "actif";

    const sl = createNode("SliderFloat");
    sl.props.label = "Vitesse"; sl.props.value = 0.5; sl.props.min = 0; sl.props.max = 1;
    sl.props.step = 0.01; sl.props.state = "vitesse";

    const inp = createNode("InputText");
    inp.props.label = "Pseudo"; inp.props.value = "Joueur"; inp.props.state = "pseudo";

    const btn = createNode("Button");
    btn.props.label = "Confirmer"; btn.props.onClick = "world.alert(data.pseudo + ' prêt !');";

    sec.children.push(chk, sl, inp, btn);
    win.children.push(createNode("Text"), sec);
    root.children.push(win);
    return { name: "Mon interface Bloxd", gui: defaultGui(), root };
  }

  function loadOrCreate() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && p.root && Array.isArray(p.root.children)) return p;
      }
    } catch (e) { /* ignore */ }
    return demoProject();
  }

  let project = loadOrCreate();
  let selectedId = null;
  let dragData = null;

  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(project)); } catch (e) {}
  }

  // ---------------- tree helpers ----------------
  function findNode(id, node) {
    node = node || project.root;
    if (node.id === id) return node;
    const kids = node.children || [];
    for (const c of kids) {
      const f = findNode(id, c);
      if (f) return f;
    }
    return null;
  }
  function findParent(id, node, parent) {
    node = node || project.root;
    const kids = node.children || [];
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].id === id) return { parent: node, index: i };
      const f = findParent(id, kids[i], node);
      if (f) return f;
    }
    return null;
  }
  function isContainer(node) { return node && WIDGETS[node.type] && WIDGETS[node.type].container; }

  function addWidget(type, targetId, relation) {
    const node = createNode(type);
    if (targetId == null) {
      project.root.children.push(node);
    } else {
      const t = findNode(targetId);
      if (!t) { project.root.children.push(node); }
      else if (relation === "child" || (relation !== "sibling" && isContainer(t))) {
        t.children = t.children || [];
        t.children.push(node);
      } else {
        const loc = findParent(targetId);
        if (loc) loc.parent.children.splice(loc.index + 1, 0, node);
        else project.root.children.push(node);
      }
    }
    selectedId = node.id;
    renderAll();
  }

  function deleteNode(id) {
    if (id == null) return;
    const loc = findParent(id);
    if (!loc) return; // can't delete root
    loc.parent.children.splice(loc.index, 1);
    if (selectedId === id) selectedId = null;
    renderAll();
  }

  function duplicateNode(id) {
    const src = findNode(id);
    if (!src) return;
    const copy = cloneWithNewIds(JSON.parse(JSON.stringify(src)));
    const loc = findParent(id);
    if (loc) loc.parent.children.splice(loc.index + 1, 0, copy);
    selectedId = copy.id;
    renderAll();
  }
  function cloneWithNewIds(o) {
    if (Array.isArray(o)) return o.map(cloneWithNewIds);
    if (o && typeof o === "object") {
      const meta = o.type && WIDGETS[o.type];
      const out = {};
      for (const k of Object.keys(o)) out[k] = cloneWithNewIds(o[k]);
      out.id = uid((o.type || "n").toLowerCase());
      if (meta && meta.container && !Array.isArray(out.children)) out.children = [];
      else if (meta && !meta.container) delete out.children;
      return out;
    }
    return o;
  }

  function moveNode(dragId, targetId, asChild) {
    if (dragId === targetId) return;
    const src = findNode(dragId);
    const loc = findParent(dragId);
    if (!src || !loc) return;
    // prevent dropping into own descendant
    let cur = findNode(targetId);
    while (cur) { if (cur.id === dragId) return; cur = cur === project.root ? null : (findParent(cur.id) || {}).parent; }
    loc.parent.children.splice(loc.index, 1);
    if (asChild && isContainer(findNode(targetId))) {
      const t = findNode(targetId);
      t.children = t.children || [];
      t.children.push(src);
    } else {
      const tloc = findParent(targetId);
      if (tloc) tloc.parent.children.splice(tloc.index + 1, 0, src);
      else project.root.children.push(src);
    }
    renderAll();
  }

  function moveSibling(id, dir) {
    const loc = findParent(id);
    if (!loc) return;
    const ni = loc.index + dir;
    if (ni < 0 || ni >= loc.parent.children.length) return;
    const arr = loc.parent.children;
    [arr[loc.index], arr[ni]] = [arr[ni], arr[loc.index]];
    renderAll();
  }

  function updateProp(id, key, value, rerenderInspector) {
    const node = findNode(id);
    if (!node) return;
    setProp(node.props, key, value);
    if (rerenderInspector === false) {
      renderOutline();
      refreshPreview();
      refreshCode();
      persist();
    } else {
      renderAll();
    }
  }

  function changeType(id, newType) {
    const node = findNode(id);
    if (!node || !WIDGETS[newType]) return;
    const oldProps = node.props;
    const fresh = createNode(newType);
    // preserve props that exist in the new type
    for (const k of Object.keys(fresh.props)) {
      if (k in oldProps && oldProps[k] !== undefined) fresh.props[k] = oldProps[k];
    }
    node.type = newType;
    node.props = fresh.props;
    if (isContainer(node)) node.children = node.children || [];
    else delete node.children;
    renderAll();
  }

  // ---------------- rendering: palette ----------------
  function renderPalette() {
    const pal = $("palette");
    pal.innerHTML = "";
    for (const cat of CATEGORIES) {
      const types = Object.keys(WIDGETS).filter((t) => WIDGETS[t].category === cat.id);
      if (!types.length) continue;
      const block = el("div", "cat");
      block.appendChild(el("div", "cat-title", cat.icon + " " + cat.label));
      for (const t of types) {
        const meta = WIDGETS[t];
        const item = el("div", "pal-item");
        item.appendChild(el("span", "ic", meta.icon || "▫"));
        item.appendChild(el("span", null, meta.label));
        item.draggable = true;
        item.title = "Ajouter : " + meta.label;
        item.addEventListener("click", () => addWidget(t, selectedId, "child"));
        item.addEventListener("dragstart", (e) => {
          dragData = { kind: "widget", value: t };
          e.dataTransfer.setData("text/plain", "widget:" + t);
        });
        block.appendChild(item);
      }
      pal.appendChild(block);
    }
    const hint = el("div", "pal-hint",
      "Cliquez pour ajouter à la sélection (ou à la racine). Glissez-déposez dans l'arborescence pour positionner.");
    pal.appendChild(hint);
  }

  // ---------------- rendering: outline ----------------
  function nodeSummary(node) {
    const p = node.props || {};
    let s = "";
    if (p.title != null) s = p.title;
    else if (p.label != null) s = p.label;
    else if (p.text != null) s = p.text;
    else if (p.value != null && typeof p.value !== "object") s = String(p.value);
    if (p.state) s += (s ? " · " : "") + "⛓ " + p.state;
    return s;
  }

  function renderOutline() {
    const wrap = $("outline");
    wrap.innerHTML = "";

    const toolbar = el("div", "row2");
    toolbar.style.marginBottom = "10px";
    const addWin = el("button", "btn sm primary", "🪟 + Fenêtre");
    addWin.addEventListener("click", () => {
      const w = createNode("Window");
      project.root.children.push(w);
      selectedId = w.id; renderAll();
    });
    const proj = el("button", "btn sm", "⚙ Projet");
    proj.addEventListener("click", () => { selectedId = null; renderAll(); });
    toolbar.appendChild(addWin);
    toolbar.appendChild(proj);
    wrap.appendChild(toolbar);

    if (!project.root.children.length) {
      wrap.appendChild(el("div", "empty-hint", "Aucune fenêtre. Cliquez sur « + Fenêtre » ou glissez un widget depuis la palette."));
      return;
    }
    project.root.children.forEach((c) => wrap.appendChild(buildRow(c, 0)));
  }

  function buildRow(node, depth) {
    const meta = WIDGETS[node.type];
    const row = el("div", "tree-row");
    if (node.id === selectedId) row.classList.add("selected");
    row.style.marginLeft = depth * 2 + "px";

    const twisty = el("span", "twisty", "");
    if (isContainer(node)) {
      const open = node._expanded !== false;
      twisty.textContent = open ? "▼" : "▶";
      twisty.style.cursor = "pointer";
      twisty.addEventListener("click", (e) => {
        e.stopPropagation();
        node._expanded = !(node._expanded !== false);
        renderOutline();
      });
    }
    row.appendChild(twisty);
    row.appendChild(el("span", "ic", (meta && meta.icon) || "▫"));
    const name = el("span", "name");
    name.appendChild(document.createTextNode((meta ? meta.label : node.type)));
    const sum = nodeSummary(node);
    if (sum) {
      const m = el("span", "meta", "— " + sum);
      name.appendChild(m);
    }
    row.appendChild(name);

    // mini controls
    const mini = el("div", "mini");
    if (isContainer(node)) {
      const addC = iconBtn("＋", "Ajouter un enfant", () => addWidget(defaultChild(node), node.id, "child"));
      mini.appendChild(addC);
    }
    const addS = iconBtn("⌶", "Ajouter un frère", () => addWidget(defaultSibling(node), node.id, "sibling"));
    const up = iconBtn("⌃", "Monter", () => moveSibling(node.id, -1));
    const down = iconBtn("⌄", "Descendre", () => moveSibling(node.id, 1));
    const dup = iconBtn("⧉", "Dupliquer", () => duplicateNode(node.id));
    const del = iconBtn("🗑", "Supprimer", () => deleteNode(node.id));
    mini.append(addS, up, down, dup, del);
    row.appendChild(mini);

    row.addEventListener("click", () => { selectedId = node.id; renderAll(); });

    // drag & drop
    row.draggable = true;
    row.addEventListener("dragstart", (e) => {
      dragData = { kind: "move", value: node.id };
      e.dataTransfer.setData("text/plain", "move:" + node.id);
    });
    row.addEventListener("dragover", (e) => { e.preventDefault(); row.classList.add("drag-over"); });
    row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      row.classList.remove("drag-over");
      handleDrop(dragData, node);
    });

    const frag = document.createDocumentFragment();
    frag.appendChild(row);
    if (isContainer(node) && (node._expanded !== false)) {
      const kids = node.children || [];
      if (kids.length) {
        const kidBox = el("div", "kid-box");
        kids.forEach((c) => kidBox.appendChild(buildRow(c, 0)));
        frag.appendChild(kidBox);
      }
    }
    const holder = el("div");
    holder.appendChild(frag);
    return holder.firstChild;
  }

  function defaultChild(node) {
    if (node.type === "TabBar") return "Tab";
    return "Group";
  }
  function defaultSibling(node) {
    if (node.type === "Tab") return "Tab";
    return "Group";
  }

  function handleDrop(data, targetNode) {
    if (!data) return;
    if (data.kind === "widget") {
      addWidget(data.value, targetNode.id, isContainer(targetNode) ? "child" : "sibling");
    } else if (data.kind === "move") {
      moveNode(data.value, targetNode.id, isContainer(targetNode));
    }
    dragData = null;
  }

  function iconBtn(label, title, fn) {
    const b = el("button", null, label);
    b.title = title;
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  // ---------------- rendering: inspector ----------------
  function renderInspector() {
    const insp = $("inspector");
    insp.innerHTML = "";
    if (selectedId == null) { renderProjectSettings(insp); return; }
    const node = findNode(selectedId);
    if (!node) { renderProjectSettings(insp); return; }
    const meta = WIDGETS[node.type];

    // header
    const head = $("inspHead");
    head.querySelector(".ic").textContent = (meta && meta.icon) || "▫";
    head.querySelector(".t").textContent = (meta ? meta.label : node.type);
    head.querySelector(".id").textContent = node.id;

    // type selector
    const typeField = el("div", "field");
    typeField.appendChild(el("label", null, "Type de widget"));
    const sel = el("select");
    for (const cat of CATEGORIES) {
      const og = document.createElement("optgroup");
      og.label = cat.label;
      Object.keys(WIDGETS).filter((t) => WIDGETS[t].category === cat.id)
        .forEach((t) => {
          const o = el("option", null, (WIDGETS[t].icon || "") + " " + WIDGETS[t].label);
          o.value = t;
          if (t === node.type) o.selected = true;
          og.appendChild(o);
        });
      sel.appendChild(og);
    }
    sel.addEventListener("change", () => changeType(node.id, sel.value));
    typeField.appendChild(sel);
    insp.appendChild(typeField);

    // props
    for (const p of meta.props) {
      insp.appendChild(buildField(node, p));
    }

    // actions
    const actions = head.querySelector(".insp-actions") || (() => {
      const a = el("div", "insp-actions");
      head.appendChild(a); return a;
    })();
    actions.innerHTML = "";
    const dup = el("button", "btn sm", "⧉");
    dup.title = "Dupliquer"; dup.addEventListener("click", () => duplicateNode(node.id));
    const del = el("button", "btn sm danger", "🗑");
    del.title = "Supprimer"; del.addEventListener("click", () => deleteNode(node.id));
    actions.append(dup, del);
  }

  function buildField(node, p) {
    const field = el("div", "field");
    const label = el("label", null, p.label + (p.key === "state" ? " ⛓" : ""));
    field.appendChild(label);
    const cur = getProp(node.props, p.key);

    switch (p.kind) {
      case "str":
      case "enum": {
        if (p.kind === "enum") {
          const sel = el("select");
          (p.options || []).forEach((o) => {
            const v = o.value !== undefined ? o.value : o;
            const t = o.label !== undefined ? o.label : v;
            const opt = el("option", null, t); opt.value = v;
            if (String(cur) === String(v)) opt.selected = true;
            sel.appendChild(opt);
          });
          sel.addEventListener("change", () => updateProp(node.id, p.key, sel.value, true));
          field.appendChild(sel);
        } else {
          const inp = el("input"); inp.type = "text";
          inp.value = cur == null ? "" : String(cur);
          inp.placeholder = p.placeholder || "";
          inp.addEventListener("input", () => updateProp(node.id, p.key, inp.value, false));
          field.appendChild(inp);
        }
        break;
      }
      case "num": {
        const inp = el("input"); inp.type = "number"; inp.step = "any";
        inp.value = cur == null ? 0 : cur;
        inp.addEventListener("input", () => updateProp(node.id, p.key, inp.value === "" ? 0 : Number(inp.value), false));
        field.appendChild(inp);
        break;
      }
      case "bool": {
        const wrap = el("label", "bui-inline");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = !!cur;
        cb.style.width = "auto";
        cb.addEventListener("change", () => updateProp(node.id, p.key, cb.checked, true));
        wrap.appendChild(cb);
        wrap.appendChild(el("span", null, cur ? "Oui" : "Non"));
        field.appendChild(wrap);
        break;
      }
      case "code": {
        const ta = el("textarea"); ta.value = cur == null ? "" : String(cur);
        ta.placeholder = p.placeholder || "data.x = ... ;";
        ta.addEventListener("input", () => updateProp(node.id, p.key, ta.value, false));
        field.appendChild(ta);
        break;
      }
      case "arr": {
        const inp = el("input"); inp.type = "text";
        inp.value = Array.isArray(cur) ? cur.join(", ") : "";
        inp.placeholder = "val1, val2, val3";
        inp.addEventListener("change", () => updateProp(node.id, p.key, parseArray(inp.value), true));
        field.appendChild(inp);
        break;
      }
      case "vec2": case "vec3": case "vec4":
      case "color3": case "color4": {
        field.appendChild(buildVecField(node, p, cur));
        break;
      }
      default: {
        const inp = el("input"); inp.type = "text"; inp.value = cur == null ? "" : String(cur);
        inp.addEventListener("input", () => updateProp(node.id, p.key, inp.value, false));
        field.appendChild(inp);
      }
    }
    if (p.hint) field.appendChild(el("div", "hint", p.hint));
    return field;
  }

  function buildVecField(node, p, cur) {
    const len = p.kind === "vec2" ? 2 : p.kind === "vec3" ? 3 : 4;
    const isColor = p.kind.startsWith("color");
    const wrap = el("div");

    if (isColor) {
      const crow = el("div", "color-row");
      const color = el("input"); color.type = "color"; color.value = hexOf(arrAt(cur, len));
      const alpha = el("input"); alpha.type = "number"; alpha.step = "0.05"; alpha.min = 0; alpha.max = 1;
      alpha.value = len === 4 ? (arrAt(cur, 4)[3] !== undefined ? arrAt(cur, 4)[3] : 1) : 1;
      alpha.style.width = "64px";
      const apply = () => {
        const rgb = rgbOf(color.value);
        const next = len === 4 ? [rgb[0], rgb[1], rgb[2], Number(alpha.value)] : [rgb[0], rgb[1], rgb[2]];
        updateProp(node.id, p.key, next, false);
      };
      color.addEventListener("input", apply);
      alpha.addEventListener("input", apply);
      crow.appendChild(color);
      if (len === 4) crow.appendChild(alpha);
      wrap.appendChild(crow);
    } else {
      const row = el("div", "row2");
      const labels = ["X", "Y", "Z", "W"];
      for (let i = 0; i < len; i++) {
        const inp = el("input"); inp.type = "number"; inp.step = "any";
        const v = Array.isArray(cur) && cur[i] !== undefined ? cur[i] : 0;
        inp.value = v;
        inp.title = labels[i];
        inp.addEventListener("input", () => {
          const arr = Array.isArray(cur) ? cur.slice() : new Array(len).fill(0);
          while (arr.length < len) arr.push(0);
          arr[i] = inp.value === "" ? 0 : Number(inp.value);
          updateProp(node.id, p.key, arr, false);
        });
        row.appendChild(inp);
      }
      wrap.appendChild(row);
    }
    return wrap;
  }

  function parseArray(str) {
    const parts = String(str).split(",").map((s) => s.trim()).filter((s) => s !== "");
    if (parts.length && parts.every((p) => p !== "" && !isNaN(Number(p))))
      return parts.map(Number);
    return parts;
  }

  // ---------------- project settings ----------------
  function renderProjectSettings(insp) {
    const head = $("inspHead");
    head.querySelector(".ic").textContent = "⚙";
    head.querySelector(".t").textContent = "Projet";
    head.querySelector(".id").textContent = project.name;
    const actions = head.querySelector(".insp-actions"); if (actions) actions.innerHTML = "";

    const fName = el("div", "field");
    fName.appendChild(el("label", null, "Nom du projet"));
    const nameInp = el("input"); nameInp.type = "text"; nameInp.value = project.name;
    nameInp.addEventListener("input", () => { project.name = nameInp.value; refreshCode(); persist(); });
    fName.appendChild(nameInp);
    insp.appendChild(fName);

    const g = project.gui;
    insp.appendChild(selectField("Police", g.style.fontMode, ["sans", "mono", "default"], (v) => { g.style.fontMode = v; }));
    insp.appendChild(numField("Échelle texte", g.style.textScale, (v) => { g.style.textScale = v; }));
    insp.appendChild(numField("Taille bordure", g.style.borderSize, (v) => { g.style.borderSize = v; }));
    insp.appendChild(numField("Distance canvas", g.canvasDist, (v) => { g.canvasDist = v; }));
    insp.appendChild(numField("FOV", g.fov, (v) => { g.fov = v; }));
    insp.appendChild(numField("Boîtes max", g.maxBoxes, (v) => { g.maxBoxes = v; }));
    insp.appendChild(selectField("Origine curseur", g.cursorOriginMode, ["camera", "player"], (v) => { g.cursorOriginMode = v; }));
    insp.appendChild(boolField("Afficher curseur", g.showCursor, (v) => { g.showCursor = v; }));
    insp.appendChild(boolField("Cacher le HUD", g.hideHud, (v) => { g.hideHud = v; }));

    const note = el("div", "hint",
      "Ces réglages définissent l'apparence de l'interface en jeu (passés au constructeur ImGui).");
    note.style.padding = "6px 0";
    insp.appendChild(note);
  }

  function selectField(label, val, opts, on) {
    const f = el("div", "field");
    f.appendChild(el("label", null, label));
    const s = el("select");
    opts.forEach((o) => { const op = el("option", null, o); op.value = o; if (o === val) op.selected = true; s.appendChild(op); });
    s.addEventListener("change", () => { on(s.value); refreshCode(); persist(); });
    f.appendChild(s); return f;
  }
  function numField(label, val, on) {
    const f = el("div", "field");
    f.appendChild(el("label", null, label));
    const i = el("input"); i.type = "number"; i.step = "any"; i.value = val;
    i.addEventListener("input", () => { on(i.value === "" ? 0 : Number(i.value)); refreshCode(); persist(); });
    f.appendChild(i); return f;
  }
  function boolField(label, val, on) {
    const f = el("div", "field");
    const w = el("label", "bui-inline");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = !!val; cb.style.width = "auto";
    cb.addEventListener("change", () => { on(cb.checked); refreshCode(); persist(); });
    w.appendChild(cb); w.appendChild(el("span", null, " " + label));
    f.appendChild(w); return f;
  }

  // ---------------- preview & code ----------------
  function refreshPreview() {
    renderPreview($("preview"), project.root, false);
  }
  function refreshCode() {
    const code = generate(project);
    $("codeOut").innerHTML = highlight(code);
    return code;
  }

  function highlight(code) {
    const esc = code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const re = /(&quot;[^&]*?&quot;|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\/\/[^\n]*)|(\b(?:const|let|var|function|return|for|of|in|if|else|null|true|false|new|require)\b)|(\b\d+(?:\.\d+)?\b)/g;
    return esc.replace(re, (m, str, com, kw, num) => {
      if (str) return '<span class="str">' + str + "</span>";
      if (com) return '<span class="com">' + com + "</span>";
      if (kw) return '<span class="kw">' + kw + "</span>";
      if (num) return '<span class="num">' + num + "</span>";
      return m;
    });
  }

  // ---------------- master render ----------------
  function renderAll() {
    renderOutline();
    renderInspector();
    refreshPreview();
    refreshCode();
    persist();
  }

  // ---------------- top bar actions ----------------
  function currentCode() { return generate(project); }

  function copyCode() {
    const code = currentCode();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => toast("Code copié ✔"), () => fallbackCopy(code));
    } else fallbackCopy(code);
  }
  function fallbackCopy(code) {
    const ta = document.createElement("textarea");
    ta.value = code; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("Code copié ✔"); }
    catch (e) { toast("Copie impossible", true); }
    ta.remove();
  }
  function exportJs() {
    const code = currentCode();
    const blob = new Blob([code], { type: "text/javascript" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (project.name || "bloxd-ui").replace(/[^\w\-]+/g, "_").toLowerCase() + ".js";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Script exporté ✔");
  }
  function saveProject() {
    persist();
    // also download JSON backup
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "bloxd-ui-project.json";
    a.click(); URL.revokeObjectURL(a.href);
    toast("Projet sauvegardé ✔");
  }
  function openProject() { $("fileInput").click(); }
  function onFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const p = JSON.parse(reader.result);
        if (p && p.root && Array.isArray(p.root.children)) {
          project = p; selectedId = null; renderAll(); toast("Projet chargé ✔");
        } else toast("Fichier invalide", true);
      } catch (err) { toast("Lecture impossible", true); }
    };
    reader.readAsText(file);
    e.target.value = "";
  }
  function newProject() {
    if (confirm("Réinitialiser l'éditeur avec un projet d'exemple ? Les modifications non exportées seront perdues.")) {
      project = demoProject(); selectedId = null; renderAll(); toast("Nouveau projet ✔");
    }
  }

  // ---------------- toast ----------------
  let toastTimer = null;
  function toast(msg, isErr) {
    const t = $("toast");
    t.textContent = msg;
    t.className = "toast show" + (isErr ? " err" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = "toast"; }, 2200);
  }

  // ---------------- small DOM helper ----------------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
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
  function arrAt(arr, len) {
    const base = Array.isArray(arr) ? arr.slice(0, len) : [];
    while (base.length < len) base.push(len === 4 ? 1 : 0);
    return base;
  }

  // ---------------- wire up ----------------
  function init() {
    renderPalette();
    renderAll();

    $("btnNew").addEventListener("click", newProject);
    $("btnOpen").addEventListener("click", openProject);
    $("btnSave").addEventListener("click", saveProject);
    $("btnExport").addEventListener("click", exportJs);
    $("btnCopy").addEventListener("click", copyCode);
    $("btnCopy2").addEventListener("click", copyCode);
    $("btnExport2").addEventListener("click", exportJs);
    $("fileInput").addEventListener("change", onFile);

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const name = tab.getAttribute("data-tab");
        document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
        document.querySelectorAll(".tab-body").forEach((b) =>
          b.classList.toggle("active", b.getAttribute("data-tab") === name));
        if (name === "preview") refreshPreview();
        if (name === "code") refreshCode();
      });
    });

    // save before leaving
    window.addEventListener("beforeunload", persist);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
