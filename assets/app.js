/* Bloxd UI Editor — Application wiring.
 * Palette, hierarchy, inspector, canvas, preview, code, history, modes, storage.
 * Pure model logic lives in project.js; widget catalogue in widgets.js.
 */
(function () {
  "use strict";
  const W = window.BUI_WIDGETS;
  const { WIDGETS, CATEGORIES, DESCRIPTIONS, createNode, getProp, setProp } = W;
  const P = window.BUI_PROJECT;
  const { generate } = window.BUI_CODEGEN;
  const { render: renderPreview } = window.BUI_PREVIEW;
  const CV = window.BUI_CANVAS;

  const STORE_V2 = "bui_project_v2";
  const STORE_V1 = "bui_project_v1";      // written by the first editor version
  const STORE_BACKUP = "bui_project_backup";
  const STORE_RECENT = "bui_recent";
  const STORE_FAV = "bui_fav";
  const STORE_CAT = "bui_cat_collapsed";
  const STORE_GRP = "bui_grp_collapsed";
  const RECENT_MAX = 5;

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  // ---------------- storage ----------------
  function lsGet(k, fb) {
    try { const r = localStorage.getItem(k); return r == null ? fb : JSON.parse(r); } catch (e) { return fb; }
  }
  function lsSetRaw(k, str) {
    try { localStorage.setItem(k, str); return true; } catch (e) { return false; }
  }

  // ---------------- state ----------------
  let project = null;
  let selectedId = null;
  let mode = "design";                       // "design" | "sim"
  const history = new P.History(100, 600);
  const collapsedNodes = new Set();          // outline UI state (not saved in project)
  let favorites = new Set(lsGet(STORE_FAV, []));
  let catCollapsed = lsGet(STORE_CAT, {});
  let grpCollapsed = lsGet(STORE_GRP, {});
  let palSearch = "";
  let dragData = null;
  let inspRefs = {};                          // key -> { input, msg }
  let inspSummary = null;
  let canvas = null;
  let lastSavedAt = null;
  let lastBackupAt = 0;

  function demoRaw() {
    const root = { type: "Root", children: [] };
    const win = createNode("Window");
    win.props.title = "Mon interface Bloxd";
    win.props.options.pos = [0, 0.4];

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
    btn.props.label = "Confirmer"; btn.props.onClick = "data.pseudo = data.pseudo.toUpperCase();";

    sec.children.push(chk, sl, inp, btn);
    win.children.push(createNode("Text"), sec);
    root.children.push(win);
    return { name: "Mon interface Bloxd", gui: P.defaultGui(), root };
  }

  // Recovery order: current key, then the first editor's key, then the crash backup.
  function loadInitial() {
    const keys = [STORE_V2, STORE_V1, STORE_BACKUP];
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      try {
        const p = P.normalize(JSON.parse(raw));
        if (k !== STORE_V2) setTimeout(() => toast("Projet restauré depuis la sauvegarde " + (k === STORE_V1 ? "précédente" : "de secours")), 300);
        return p;
      } catch (e) { /* corrupt entry: try next */ }
    }
    return P.normalize(demoRaw());
  }

  // ---------------- persistence ----------------
  function persist() {
    const json = JSON.stringify(project);
    lsSetRaw(STORE_V2, json);
    const now = Date.now();
    if (now - lastBackupAt > 10000) { lsSetRaw(STORE_BACKUP, json); lastBackupAt = now; }
    lastSavedAt = new Date();
    updateSaveStatus();
  }
  function updateSaveStatus() {
    const t = lastSavedAt ? lastSavedAt.toTimeString().slice(0, 5) : "";
    $("saveStatus").textContent = t ? "Sauvegarde auto · " + t : "";
  }
  window.addEventListener("beforeunload", () => {
    if (project) lsSetRaw(STORE_BACKUP, JSON.stringify(project));
  });

  function pushRecent(json, name) {
    let list = lsGet(STORE_RECENT, []);
    list = list.filter((r) => r.json !== json);
    list.unshift({ name: name || project.name, savedAt: new Date().toISOString(), json });
    lsSetRaw(STORE_RECENT, JSON.stringify(list.slice(0, RECENT_MAX)));
    renderRecent();
  }
  function renderRecent() {
    const sel = $("recentSel");
    const list = lsGet(STORE_RECENT, []);
    sel.innerHTML = "";
    sel.appendChild(new Option(list.length ? "Récents…" : "Aucun récent", ""));
    list.forEach((r, i) => {
      const d = new Date(r.savedAt);
      const label = r.name + " · " + d.toLocaleDateString("fr-FR") + " " + d.toTimeString().slice(0, 5);
      sel.appendChild(new Option(label, String(i)));
    });
  }

  // ---------------- model helpers ----------------
  function node(id) { return P.findNode(project.root, id); }
  function canEdit() {
    if (mode === "sim") { toast("Mode simulation : repassez en Conception pour modifier", true); return false; }
    return true;
  }
  function snapshot() { return JSON.stringify(project); }

  // Single entry point for every user edit: records undo history, then refreshes.
  // opts.inspector=false keeps the inspector DOM (avoids losing focus while typing).
  function edit(key, fn, opts) {
    if (!canEdit()) return false;
    const before = snapshot();
    fn();
    if (snapshot() === before) return false;
    history.record(before, key);
    refreshViews(opts || {});
    return true;
  }

  function insertNodeAt(newNode, targetId, where) {
    const t = targetId ? node(targetId) : null;
    if (!t) { project.root.children.push(newNode); return; }
    if (where === "inside" && P.isContainer(t)) {
      t.children = t.children || [];
      t.children.push(newNode);
      return;
    }
    const loc = P.findParent(project.root, targetId);
    if (!loc) { project.root.children.push(newNode); return; }
    loc.parent.children.splice(loc.index + (where === "before" ? 0 : 1), 0, newNode);
  }

  function select(id) {
    selectedId = id || null;
    renderOutline();
    renderInspector();
    renderCanvas();
    refreshPreview();
    const row = document.querySelector('.tree-row[data-id="' + selectedId + '"]');
    if (row) row.scrollIntoView({ block: "nearest" });
  }

  function ensureSelection() {
    if (selectedId && !node(selectedId)) selectedId = null;
  }

  // ---------------- view refresh ----------------
  function refreshViews(opts) {
    ensureSelection();
    renderOutline();
    if (opts.inspector === false) refreshFieldMessages();
    else renderInspector();
    renderCanvas();
    refreshPreview();
    refreshCode();
    updateHistoryButtons();
    persist();
  }

  function updateHistoryButtons() {
    $("btnUndo").disabled = !history.canUndo || mode === "sim";
    $("btnRedo").disabled = !history.canRedo || mode === "sim";
  }

  // ---------------- palette ----------------
  function matchesSearch(type, meta) {
    const q = palSearch.trim().toLowerCase();
    if (!q) return true;
    const hay = (meta.label + " " + type + " " + (DESCRIPTIONS[type] || "") + " " +
      ((CATEGORIES.find((c) => c.id === meta.category) || {}).label || "")).toLowerCase();
    return q.split(/\s+/).every((w) => hay.indexOf(w) !== -1);
  }

  function paletteItem(type) {
    const meta = WIDGETS[type];
    const item = el("div", "pal-item");
    item.tabIndex = 0;
    item.draggable = true;
    item.title = meta.label + " — " + (DESCRIPTIONS[type] || "") + "\nCliquez ou Entrée pour ajouter, glissez vers l'arbre ou le canvas.";
    item.appendChild(el("span", "ic", meta.icon || "▫"));
    const txt = el("div", "pal-txt");
    txt.appendChild(el("div", "pal-name", meta.label));
    txt.appendChild(el("div", "pal-desc", DESCRIPTIONS[type] || ""));
    item.appendChild(txt);
    const star = el("button", "pal-star" + (favorites.has(type) ? " on" : ""), favorites.has(type) ? "★" : "☆");
    star.title = favorites.has(type) ? "Retirer des favoris" : "Ajouter aux favoris";
    star.addEventListener("click", (e) => {
      e.stopPropagation();
      if (favorites.has(type)) favorites.delete(type); else favorites.add(type);
      lsSetRaw(STORE_FAV, JSON.stringify([...favorites]));
      renderPalette();
    });
    const add = el("button", "pal-add", "+");
    add.title = "Ajouter";
    add.addEventListener("click", (e) => { e.stopPropagation(); addFromPalette(type); });
    item.append(star, add);
    const go = () => addFromPalette(type);
    item.addEventListener("click", go);
    item.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    item.addEventListener("dragstart", (e) => {
      dragData = { kind: "widget", value: type };
      e.dataTransfer.setData("text/plain", "widget:" + type);
      e.dataTransfer.effectAllowed = "copy";
    });
    item.addEventListener("dragend", () => { dragData = null; });
    return item;
  }

  function renderPalette() {
    const pal = $("palette");
    pal.innerHTML = "";
    const searching = palSearch.trim() !== "";
    if (!searching && favorites.size) {
      const fav = [...favorites].filter((t) => WIDGETS[t]);
      if (fav.length) {
        const block = el("div", "cat");
        block.appendChild(el("div", "cat-title fav", "★ Favoris"));
        fav.forEach((t) => block.appendChild(paletteItem(t)));
        pal.appendChild(block);
      }
    }
    CATEGORIES.forEach((cat) => {
      const types = Object.keys(WIDGETS).filter((t) => WIDGETS[t].category === cat.id && matchesSearch(t, WIDGETS[t]));
      if (!types.length) return;
      const collapsed = !searching && !!catCollapsed[cat.id];
      const block = el("div", "cat" + (collapsed ? " collapsed" : ""));
      const head = el("div", "cat-title", (collapsed ? "▸ " : "▾ ") + cat.icon + " " + cat.label + " (" + types.length + ")");
      head.addEventListener("click", () => {
        catCollapsed[cat.id] = !catCollapsed[cat.id];
        lsSetRaw(STORE_CAT, JSON.stringify(catCollapsed));
        renderPalette();
      });
      block.appendChild(head);
      if (!collapsed) types.forEach((t) => block.appendChild(paletteItem(t)));
      pal.appendChild(block);
    });
    if (!pal.children.length) pal.appendChild(el("div", "pal-hint", "Aucun widget ne correspond à « " + palSearch + " »."));
  }

  function addFromPalette(type) {
    if (!canEdit()) return;
    const n = createNode(type);
    edit("add:" + n.id, () => insertNodeAt(n, selectedId, "inside"));
    select(n.id);
    toast(WIDGETS[type].label + " ajouté");
  }

  // ---------------- outline ----------------
  function nodeTitle(n) {
    const meta = WIDGETS[n.type];
    if (n.name) return n.name;
    const p = n.props || {};
    let s = meta ? meta.label : n.type;
    const extra = p.title != null && p.title !== "" ? p.title
      : p.label != null && p.label !== "" ? p.label
      : p.text != null && p.text !== "" ? p.text : null;
    if (extra != null) s += " — " + String(extra).slice(0, 40);
    return s;
  }

  function renderOutline() {
    const wrap = $("outline");
    wrap.innerHTML = "";
    const bar = el("div", "row2 outline-bar");
    const addWin = el("button", "btn sm primary", "🪟 + Fenêtre");
    addWin.addEventListener("click", () => {
      if (!canEdit()) return;
      const w = createNode("Window");
      edit("add:" + w.id, () => project.root.children.push(w));
      select(w.id);
    });
    const proj = el("button", "btn sm", "⚙ Projet");
    proj.addEventListener("click", () => select(null));
    bar.append(addWin, proj);
    wrap.appendChild(bar);

    if (!project.root.children.length) {
      wrap.appendChild(el("div", "empty-hint", "Aucune fenêtre. Cliquez sur « + Fenêtre » ou glissez un widget depuis la palette."));
      return;
    }
    const list = el("div", "tree-list");
    project.root.children.forEach((c) => list.appendChild(buildNode(c)));
    // dropping on the empty area below the tree appends at the root
    list.addEventListener("dragover", (e) => { if (e.target === list) e.preventDefault(); });
    list.addEventListener("drop", (e) => {
      if (e.target !== list) return;
      e.preventDefault();
      handleDrop(e, null, "root");
    });
    wrap.appendChild(list);
  }

  function buildNode(n) {
    const meta = WIDGETS[n.type] || { icon: "▫", container: false };
    const isCont = P.isContainer(n);
    const wrap = el("div", "tree-node");
    const row = el("div", "tree-row");
    if (n.id === selectedId) row.classList.add("selected");
    if (n.hidden) row.classList.add("is-hidden");
    if (n.locked) row.classList.add("is-locked");
    row.dataset.id = n.id;

    const collapsed = collapsedNodes.has(n.id);
    const twisty = el("span", "twisty", isCont && (n.children || []).length ? (collapsed ? "▸" : "▾") : "");
    if (isCont && (n.children || []).length) {
      twisty.addEventListener("click", (e) => {
        e.stopPropagation();
        if (collapsed) collapsedNodes.delete(n.id); else collapsedNodes.add(n.id);
        renderOutline();
      });
    }
    row.appendChild(twisty);
    row.appendChild(el("span", "ic", meta.icon || "▫"));

    const name = el("span", "name", nodeTitle(n));
    name.title = "Double-cliquez pour renommer";
    name.addEventListener("dblclick", (e) => { e.stopPropagation(); startRename(n, name); });
    row.appendChild(name);
    if (n.locked) row.appendChild(el("span", "flag", "🔒"));
    if (n.hidden) row.appendChild(el("span", "flag", "🙈"));

    const mini = el("div", "mini");
    mini.appendChild(iconBtn(n.hidden ? "🙈" : "👁", n.hidden ? "Afficher" : "Masquer",
      () => edit("vis:" + n.id, () => { if (n.hidden) delete n.hidden; else n.hidden = true; })));
    mini.appendChild(iconBtn(n.locked ? "🔒" : "🔓", n.locked ? "Déverrouiller" : "Verrouiller",
      () => edit("lock:" + n.id, () => { if (n.locked) delete n.locked; else n.locked = true; })));
    if (!n.locked) {
      mini.appendChild(iconBtn("▣", "Grouper dans un conteneur", () => groupNode(n.id)));
      mini.appendChild(iconBtn("⧉", "Dupliquer (Ctrl+D)", () => duplicateNode(n.id)));
      mini.appendChild(iconBtn("⌃", "Monter", () => moveSibling(n.id, -1)));
      mini.appendChild(iconBtn("⌄", "Descendre", () => moveSibling(n.id, 1)));
      mini.appendChild(iconBtn("🗑", "Supprimer (Suppr)", () => deleteNode(n.id)));
    }
    row.appendChild(mini);

    row.addEventListener("click", (e) => { e.stopPropagation(); select(n.id); });
    if (!n.locked) {
      row.draggable = true;
      row.addEventListener("dragstart", (e) => {
        dragData = { kind: "move", value: n.id };
        e.dataTransfer.setData("text/plain", "move:" + n.id);
        e.dataTransfer.effectAllowed = "move";
      });
      row.addEventListener("dragend", () => { dragData = null; clearDropMarks(); });
    }
    row.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const zone = dropZone(e, row, isCont);
      clearDropMarks();
      row.classList.add("drop-" + zone);
    });
    row.addEventListener("dragleave", () => clearDropMarks(row));
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const zone = dropZone(e, row, isCont);
      clearDropMarks();
      handleDrop(e, n.id, zone);
    });
    wrap.appendChild(row);

    if (isCont && !collapsed && (n.children || []).length) {
      const kids = el("div", "kids");
      n.children.forEach((c) => kids.appendChild(buildNode(c)));
      wrap.appendChild(kids);
    }
    return wrap;
  }

  function dropZone(e, row, isCont) {
    const r = row.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (y < 0.25) return "before";
    if (y > 0.75) return "after";
    return isCont ? "inside" : "after";
  }
  function clearDropMarks(except) {
    document.querySelectorAll(".drop-before,.drop-after,.drop-inside").forEach((r) => {
      if (r !== except) r.classList.remove("drop-before", "drop-after", "drop-inside");
    });
  }

  function handleDrop(e, targetId, zone) {
    if (!canEdit()) return;
    const raw = e.dataTransfer.getData("text/plain") || "";
    if (raw.indexOf("widget:") === 0) {
      const n = createNode(raw.slice(7));
      edit("add:" + n.id, () => {
        if (zone === "root" || !targetId) project.root.children.push(n);
        else insertNodeAt(n, targetId, zone);
      });
      select(n.id);
      return;
    }
    const dragId = dragData && dragData.kind === "move" ? dragData.value : (raw.indexOf("move:") === 0 ? raw.slice(5) : null);
    dragData = null;
    if (!dragId) return;
    if (zone === "root") {
      edit("move:" + dragId, () => {
        const moving = P.removeNode(project.root, dragId);
        if (moving) project.root.children.push(moving);
      });
      return;
    }
    const ok = edit("move:" + dragId, () => P.moveNode(project.root, dragId, targetId, zone));
    if (!ok && zone) toast("Déplacement impossible ici", true);
  }

  function startRename(n, span) {
    if (n.locked || !canEdit()) return;
    const inp = el("input", "rename");
    inp.value = n.name || "";
    inp.placeholder = nodeTitle(n);
    span.replaceWith(inp);
    inp.focus();
    inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      if (commit) {
        const v = inp.value.trim();
        edit("rename:" + n.id, () => { if (v) n.name = v; else delete n.name; });
      } else renderOutline();
    };
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); finish(true); }
      if (e.key === "Escape") { e.preventDefault(); finish(false); }
      e.stopPropagation();
    });
    inp.addEventListener("blur", () => finish(true));
    inp.addEventListener("click", (e) => e.stopPropagation());
  }

  function iconBtn(label, title, fn) {
    const b = el("button", null, label);
    b.title = title;
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  function duplicateNode(id) {
    const src = node(id);
    if (!src || !canEdit()) return;
    const copy = P.cloneWithNewIds(src);
    delete copy.locked;
    edit("dup:" + id, () => {
      const loc = P.findParent(project.root, id);
      loc.parent.children.splice(loc.index + 1, 0, copy);
    });
    select(copy.id);
  }

  function groupNode(id) {
    if (!canEdit()) return;
    const g = createNode("Group");
    edit("group:" + id, () => P.wrapInContainer(project.root, id, g));
    select(g.id);
  }

  function moveSibling(id, dir) {
    const loc = P.findParent(project.root, id);
    if (!loc) return;
    const ni = loc.index + dir;
    if (ni < 0 || ni >= loc.parent.children.length) return;
    edit("order:" + id, () => {
      const arr = loc.parent.children;
      [arr[loc.index], arr[ni]] = [arr[ni], arr[loc.index]];
    });
  }

  function deleteNode(id) {
    const n = node(id);
    if (!n || !canEdit()) return;
    if (n.locked) { toast("Élément verrouillé : déverrouillez-le pour le supprimer", true); return; }
    const count = countDescendants(n);
    if (count > 0 && !confirm("Supprimer « " + nodeTitle(n) + " » et ses " + count + " élément(s) contenus ?")) return;
    edit("del:" + id, () => P.removeNode(project.root, id));
    if (selectedId === id) selectedId = null;
    refreshViews({});
    toast("Supprimé — Ctrl+Z pour annuler");
  }
  function countDescendants(n) {
    let c = 0;
    P.walk(n, () => c++);
    return c - 1;
  }

  // ---------------- inspector ----------------
  function renderInspector() {
    const insp = $("inspector");
    insp.innerHTML = "";
    inspRefs = {};
    inspSummary = null;
    const n = selectedId ? node(selectedId) : null;
    const head = $("inspHead");
    const actions = head.querySelector(".insp-actions") || (() => {
      const a = el("div", "insp-actions"); head.appendChild(a); return a;
    })();
    actions.innerHTML = "";
    if (!n) { renderProjectSettings(insp); return; }

    const meta = WIDGETS[n.type];
    head.querySelector(".ic").textContent = (meta && meta.icon) || "▫";
    head.querySelector(".t").textContent = nodeTitle(n);
    head.querySelector(".id").textContent = n.type + " · " + n.id;
    const locked = !!n.locked || mode === "sim";

    const dup = el("button", "btn sm", "⧉");
    dup.title = "Dupliquer"; dup.disabled = locked;
    dup.addEventListener("click", () => duplicateNode(n.id));
    const del = el("button", "btn sm danger", "🗑");
    del.title = "Supprimer"; del.disabled = !!n.locked || mode === "sim";
    del.addEventListener("click", () => deleteNode(n.id));
    actions.append(dup, del);

    // issues summary
    inspSummary = el("div", "issues");
    insp.appendChild(inspSummary);

    // identity block
    const idField = fieldWrap("Nom dans l'arbre (éditeur)");
    const nameIn = el("input"); nameIn.type = "text"; nameIn.value = n.name || ""; nameIn.placeholder = "facultatif";
    nameIn.disabled = locked;
    nameIn.addEventListener("input", () => edit("rename:" + n.id, () => { if (nameIn.value.trim()) n.name = nameIn.value.trim(); else delete n.name; }, { inspector: false }));
    idField.appendChild(nameIn);
    insp.appendChild(idField);

    const typeField = fieldWrap("Type de widget");
    const sel = el("select");
    sel.disabled = locked;
    CATEGORIES.forEach((cat) => {
      const og = document.createElement("optgroup");
      og.label = cat.label;
      Object.keys(WIDGETS).filter((t) => WIDGETS[t].category === cat.id).forEach((t) => {
        const o = el("option", null, (WIDGETS[t].icon || "") + " " + WIDGETS[t].label);
        o.value = t;
        if (t === n.type) o.selected = true;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    sel.addEventListener("change", () => changeType(n.id, sel.value));
    typeField.appendChild(sel);
    insp.appendChild(typeField);

    // visibility & lock toggles
    const flags = el("div", "flags");
    flags.appendChild(checkField("Masqué (exclu du code et de l'aperçu)", !!n.hidden, (v) =>
      edit("vis:" + n.id, () => { if (v) n.hidden = true; else delete n.hidden; })));
    flags.appendChild(checkField("Verrouillé (lecture seule)", !!n.locked, (v) =>
      edit("lock:" + n.id, () => { if (v) n.locked = true; else delete n.locked; })));
    insp.appendChild(flags);

    // property groups, only the ones that apply to this widget
    const props = meta ? meta.props : [];
    P.GROUPS.forEach((g) => {
      const list = props.filter((p) => P.groupOfProp(meta, p) === g.id);
      if (!list.length) return;
      const key = n.type + ":" + g.id;
      const collapsed = !!grpCollapsed[key];
      const block = el("div", "pgroup" + (collapsed ? " collapsed" : ""));
      const head2 = el("div", "pgroup-head");
      head2.appendChild(el("span", "pg-arrow", collapsed ? "▸" : "▾"));
      head2.appendChild(el("span", null, g.label));
      const badge = el("span", "pg-badge");
      head2.appendChild(badge);
      head2.addEventListener("click", () => {
        grpCollapsed[key] = !grpCollapsed[key];
        lsSetRaw(STORE_GRP, JSON.stringify(grpCollapsed));
        renderInspector();
      });
      block.appendChild(head2);
      if (!collapsed) {
        const body = el("div", "pgroup-body");
        list.forEach((p) => body.appendChild(buildField(n, p, locked)));
        block.appendChild(body);
      }
      block.dataset.group = g.id;
      insp.appendChild(block);
    });
    if (!props.length) insp.appendChild(el("div", "hint", "Ce widget n'a pas de propriété modifiable."));
    refreshFieldMessages();
  }

  function fieldWrap(label) {
    const f = el("div", "field");
    f.appendChild(el("label", null, label));
    return f;
  }

  function checkField(label, checked, on) {
    const w = el("label", "bui-inline check");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = checked; cb.style.width = "auto";
    cb.addEventListener("change", () => on(cb.checked));
    w.append(cb, el("span", null, " " + label));
    return w;
  }

  function changeType(id, newType) {
    const n = node(id);
    if (!n || !WIDGETS[newType] || !canEdit()) return;
    edit("type:" + id, () => {
      const fresh = createNode(newType);
      for (const p of WIDGETS[newType].props) {
        const old = getProp(n.props, p.key);
        if (old !== undefined) setProp(fresh.props, p.key, old);
      }
      n.type = newType;
      n.props = fresh.props;
      if (P.isContainer(n)) n.children = n.children || [];
      else delete n.children;
    });
  }

  // Validation feedback for the selected node, without rebuilding the inspector.
  function refreshFieldMessages() {
    const n = selectedId ? node(selectedId) : null;
    if (!n) return;
    const map = P.validateProject(project);
    const issues = map[n.id] || [];
    if (inspSummary) {
      inspSummary.innerHTML = "";
      if (!issues.length) inspSummary.appendChild(el("div", "ok", "✓ Configuration valide"));
      issues.forEach((i) => inspSummary.appendChild(el("div", i.level === "error" ? "iss err" : "iss warn",
        (i.level === "error" ? "⛔ " : "⚠ ") + i.msg)));
    }
    Object.keys(inspRefs).forEach((key) => {
      const ref = inspRefs[key];
      const own = issues.filter((i) => i.key === key);
      ref.msg.textContent = own.map((i) => (i.level === "error" ? "⛔ " : "⚠ ") + i.msg).join(" · ");
      ref.input.classList.toggle("invalid", own.some((i) => i.level === "error"));
      ref.input.classList.toggle("warn", !own.some((i) => i.level === "error") && own.some((i) => i.level === "warn"));
    });
    document.querySelectorAll(".pgroup").forEach((b) => {
      const gid = b.dataset.group;
      const count = issues.filter((i) => {
        const p = (WIDGETS[n.type].props || []).find((pp) => pp.key === i.key);
        return p && P.groupOfProp(WIDGETS[n.type], p) === gid && i.level === "error";
      }).length;
      const badge = b.querySelector(".pg-badge");
      if (badge) badge.textContent = count ? "⛔ " + count : "";
    });
  }

  function buildField(n, p, locked) {
    const field = el("div", "field");
    field.appendChild(el("label", null, p.label));
    const cur = getProp(n.props, p.key);
    const key = p.key;
    const msg = el("div", "fmsg");
    let input = null;
    const write = (v, opts) => edit("prop:" + n.id + ":" + key, () => setProp(n.props, key, v), opts || { inspector: false });

    switch (p.kind) {
      case "str": {
        input = el("input"); input.type = "text";
        input.value = cur == null ? "" : String(cur);
        input.placeholder = p.placeholder || "";
        input.disabled = locked;
        input.addEventListener("input", () => write(input.value));
        field.appendChild(input);
        break;
      }
      case "enum": {
        input = el("select");
        input.disabled = locked;
        (p.options || []).forEach((o) => {
          const v = o.value !== undefined ? o.value : o;
          const t = o.label !== undefined ? o.label : v;
          const opt = el("option", null, t); opt.value = v;
          if (String(cur) === String(v)) opt.selected = true;
          input.appendChild(opt);
        });
        input.addEventListener("change", () => write(input.value, { inspector: true }));
        field.appendChild(input);
        break;
      }
      case "num": {
        input = el("input"); input.type = "number"; input.step = "any";
        input.value = cur == null ? "" : cur;
        input.disabled = locked;
        input.addEventListener("input", () => {
          if (input.value.trim() === "" || !isFinite(Number(input.value))) {
            input.classList.add("invalid");
            msg.textContent = "⛔ Nombre attendu";
            return;
          }
          write(Number(input.value));
        });
        field.appendChild(input);
        break;
      }
      case "bool": {
        const wrap = el("label", "bui-inline");
        input = el("input"); input.type = "checkbox"; input.checked = !!cur; input.style.width = "auto";
        input.disabled = locked;
        input.addEventListener("change", () => write(input.checked, { inspector: true }));
        wrap.append(input, el("span", null, cur ? " Oui" : " Non"));
        field.appendChild(wrap);
        break;
      }
      case "code": {
        input = el("textarea"); input.value = cur == null ? "" : String(cur);
        input.placeholder = p.placeholder || "data.x = ... ;";
        input.disabled = locked;
        input.addEventListener("input", () => write(input.value));
        field.appendChild(input);
        break;
      }
      case "arr": {
        input = el("input"); input.type = "text";
        input.value = Array.isArray(cur) ? cur.join(", ") : "";
        input.placeholder = "val1, val2, val3";
        input.disabled = locked;
        input.addEventListener("change", () => write(parseArray(input.value), { inspector: true }));
        field.appendChild(input);
        break;
      }
      case "vec2": case "vec3": case "vec4": case "color3": case "color4": {
        const r = buildVecField(n, p, cur, locked, write);
        input = r.input;
        field.appendChild(r.wrap);
        break;
      }
      default: {
        input = el("input"); input.type = "text"; input.value = cur == null ? "" : String(cur);
        input.disabled = locked;
        input.addEventListener("input", () => write(input.value));
        field.appendChild(input);
      }
    }
    if (p.hint) field.appendChild(el("div", "hint", p.hint));
    field.appendChild(msg);
    if (input) inspRefs[key] = { input, msg };
    return field;
  }

  function buildVecField(n, p, cur, locked, write) {
    const len = { vec2: 2, vec3: 3, vec4: 4, color3: 3, color4: 4 }[p.kind];
    const isColor = p.kind.indexOf("color") === 0;
    const wrap = el("div");
    let first = null;
    if (isColor) {
      const crow = el("div", "color-row");
      const color = el("input"); color.type = "color"; color.value = hexOf(cur || [255, 255, 255]);
      const alpha = el("input"); alpha.type = "number"; alpha.step = "0.05"; alpha.min = 0; alpha.max = 1;
      alpha.value = len === 4 ? (Array.isArray(cur) && cur[3] !== undefined ? cur[3] : 1) : 1;
      alpha.style.width = "64px";
      color.disabled = alpha.disabled = locked;
      const apply = () => {
        const rgb = rgbOf(color.value);
        const next = len === 4 ? [rgb[0], rgb[1], rgb[2], Number(alpha.value)] : rgb;
        write(next);
      };
      color.addEventListener("input", apply);
      alpha.addEventListener("input", apply);
      crow.appendChild(color);
      if (len === 4) crow.appendChild(alpha);
      wrap.appendChild(crow);
      first = color;
    } else {
      const row = el("div", "row2");
      const labels = ["X", "Y", "Z", "W"];
      for (let i = 0; i < len; i++) {
        const inp = el("input"); inp.type = "number"; inp.step = "any";
        inp.value = Array.isArray(cur) && cur[i] !== undefined ? cur[i] : 0;
        inp.title = labels[i];
        inp.disabled = locked;
        inp.addEventListener("input", () => {
          if (inp.value.trim() === "" || !isFinite(Number(inp.value))) { inp.classList.add("invalid"); return; }
          const arr = Array.isArray(cur) ? cur.slice() : new Array(len).fill(0);
          while (arr.length < len) arr.push(0);
          arr[i] = Number(inp.value);
          write(arr);
        });
        row.appendChild(inp);
        if (!first) first = inp;
      }
      wrap.appendChild(row);
    }
    return { wrap, input: first };
  }

  function parseArray(str) {
    const parts = String(str).split(",").map((s) => s.trim()).filter((s) => s !== "");
    if (parts.length && parts.every((p) => !isNaN(Number(p)))) return parts.map(Number);
    return parts;
  }

  // ---------------- project settings (nothing selected) ----------------
  function renderProjectSettings(insp) {
    const head = $("inspHead");
    head.querySelector(".ic").textContent = "⚙";
    head.querySelector(".t").textContent = "Projet";
    head.querySelector(".id").textContent = project.name;

    const counts = P.countIssues(P.validateProject(project));
    const st = el("div", "issues");
    if (counts.errors || counts.warnings) {
      st.appendChild(el("div", counts.errors ? "iss err" : "iss warn",
        (counts.errors ? "⛔ " + counts.errors + " erreur(s)" : "") + (counts.errors && counts.warnings ? " · " : "") +
        (counts.warnings ? "⚠ " + counts.warnings + " avertissement(s)" : "") + " — sélectionnez un élément pour les voir"));
    } else st.appendChild(el("div", "ok", "✓ Aucun problème détecté"));
    insp.appendChild(st);

    const fName = fieldWrap("Nom du projet");
    const nameInp = el("input"); nameInp.type = "text"; nameInp.value = project.name;
    nameInp.addEventListener("input", () => edit("pname", () => { project.name = nameInp.value; }, { inspector: false }));
    fName.appendChild(nameInp);
    insp.appendChild(fName);

    const g = project.gui;
    insp.appendChild(selectField("Police", g.style.fontMode, ["sans", "mono", "default"], (v) => edit("gui:font", () => { g.style.fontMode = v; })));
    insp.appendChild(numField("Échelle texte", g.style.textScale, (v) => edit("gui:ts", () => { g.style.textScale = v; }, { inspector: false })));
    insp.appendChild(numField("Taille bordure", g.style.borderSize, (v) => edit("gui:bs", () => { g.style.borderSize = v; }, { inspector: false })));
    insp.appendChild(numField("Distance canvas", g.canvasDist, (v) => edit("gui:cd", () => { g.canvasDist = v; }, { inspector: false })));
    insp.appendChild(numField("FOV", g.fov, (v) => edit("gui:fov", () => { g.fov = v; }, { inspector: false })));
    insp.appendChild(numField("Boîtes max", g.maxBoxes, (v) => edit("gui:mb", () => { g.maxBoxes = v; }, { inspector: false })));
    insp.appendChild(selectField("Origine curseur", g.cursorOriginMode, ["camera", "player"], (v) => edit("gui:co", () => { g.cursorOriginMode = v; })));
    insp.appendChild(boolField("Afficher curseur", g.showCursor, (v) => edit("gui:sc", () => { g.showCursor = v; })));
    insp.appendChild(boolField("Cacher le HUD", g.hideHud, (v) => edit("gui:hh", () => { g.hideHud = v; })));

    insp.appendChild(el("div", "hint pad",
      "Ces réglages définissent l'apparence de l'interface en jeu (passés au constructeur ImGui)."));
  }

  function selectField(label, val, opts, on) {
    const f = fieldWrap(label);
    const s = el("select");
    opts.forEach((o) => { const op = el("option", null, o); op.value = o; if (o === val) op.selected = true; s.appendChild(op); });
    s.addEventListener("change", () => on(s.value));
    f.appendChild(s); return f;
  }
  function numField(label, val, on) {
    const f = fieldWrap(label);
    const i = el("input"); i.type = "number"; i.step = "any"; i.value = val;
    i.addEventListener("input", () => { if (isFinite(Number(i.value)) && i.value !== "") on(Number(i.value)); });
    f.appendChild(i); return f;
  }
  function boolField(label, val, on) {
    const f = el("div", "field");
    const w = el("label", "bui-inline");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = !!val; cb.style.width = "auto";
    cb.addEventListener("change", () => on(cb.checked));
    w.append(cb, el("span", null, " " + label));
    f.appendChild(w); return f;
  }

  // ---------------- canvas ----------------
  function renderCanvas() {
    if (!canvas) return;
    canvas.render(project, selectedId, mode === "sim");
  }

  let canvasBefore = null;
  function initCanvas() {
    canvas = CV.create($("canvasMount"), {
      onSelect: (id) => select(id),
      beginEdit: () => { canvasBefore = mode === "design" ? snapshot() : null; },
      setGeom: (id, g) => {
        const n = node(id);
        if (!n || n.locked || mode === "sim") return;
        setProp(n.props, "options.pos", g.pos.map(round4));
        setProp(n.props, "options.size", g.size.map(round4));
        renderCanvas();
      },
      endEdit: (key) => {
        if (canvasBefore == null) return;
        const before = canvasBefore;
        canvasBefore = null;
        if (snapshot() === before) { renderCanvas(); return; }
        history.record(before, key || null);
        refreshViews({});
      },
      onDrop: (type, parentId, pos) => {
        if (!canEdit()) return;
        const n = createNode(type);
        if (type === "Window") {
          setProp(n.props, "options.pos", pos.map(round4));
          edit("add:" + n.id, () => project.root.children.push(n));
          select(n.id);
          return;
        }
        if (!parentId) { toast("Déposez ce widget à l'intérieur d'une fenêtre", true); return; }
        edit("add:" + n.id, () => insertNodeAt(n, parentId, "inside"));
        select(n.id);
      },
    });
  }
  function round4(v) { return Math.round(v * 10000) / 10000; }

  // ---------------- preview & code ----------------
  function refreshPreview() {
    renderPreview($("preview"), project.root, false, {
      selectedId,
      onSelect: mode === "design" ? (id) => select(id) : null,
    });
  }
  function refreshCode() {
    $("codeOut").innerHTML = highlight(generate(project));
  }
  function currentCode() { return generate(project); }

  function highlight(code) {
    const esc = code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\/\/[^\n]*)|(\b(?:const|let|var|function|return|for|of|in|if|else|null|true|false|new|require)\b)|(\b\d+(?:\.\d+)?\b)/g;
    return esc.replace(re, (m, str, com, kw, num) => {
      if (str) return '<span class="str">' + str + "</span>";
      if (com) return '<span class="com">' + com + "</span>";
      if (kw) return '<span class="kw">' + kw + "</span>";
      if (num) return '<span class="num">' + num + "</span>";
      return m;
    });
  }

  // ---------------- modes & tabs ----------------
  function setMode(m) {
    mode = m;
    document.body.classList.toggle("mode-sim", m === "sim");
    $("modeDesign").classList.toggle("on", m === "design");
    $("modeSim").classList.toggle("on", m === "sim");
    $("simBanner").hidden = m !== "sim";
    if (m === "sim") { activateTab("preview"); if (selectedId) selectedId = null; }
    refreshViews({});
    renderPalette();
    toast(m === "sim" ? "Mode simulation" : "Mode conception");
  }

  function activateTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.getAttribute("data-tab") === name));
    document.querySelectorAll(".tab-body").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tab") === name));
    if (name === "preview") refreshPreview();
    if (name === "code") refreshCode();
    if (name === "canvas") renderCanvas();
  }

  // ---------------- history ----------------
  function undo() {
    if (mode === "sim") return;
    const prev = history.undo(snapshot());
    if (prev == null) return;
    project = P.normalize(JSON.parse(prev));
    ensureSelection();
    refreshViews({});
    toast("Annulé");
  }
  function redo() {
    if (mode === "sim") return;
    const next = history.redo(snapshot());
    if (next == null) return;
    project = P.normalize(JSON.parse(next));
    ensureSelection();
    refreshViews({});
    toast("Rétabli");
  }

  // Replace the whole project (new, open, recent). Undoable, but asks first.
  function replaceProject(newProject, message) {
    if (!canEdit()) return;
    const before = snapshot();
    project = newProject;
    selectedId = null;
    history.record(before, null);
    refreshViews({});
    toast(message);
  }

  // ---------------- top bar actions ----------------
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
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function fileBase() {
    return (project.name || "bloxd-ui").replace(/[^\w\-]+/g, "_").toLowerCase();
  }
  function exportJs() {
    download(fileBase() + ".js", currentCode(), "text/javascript");
    toast("Script exporté ✔");
  }
  function saveProject() {
    const json = JSON.stringify(project, null, 2);
    download("bloxd-ui-project.json", json, "application/json");
    pushRecent(JSON.stringify(project), project.name);
    toast("Projet sauvegardé ✔");
  }
  function openProject() {
    if (!canEdit()) return;
    $("fileInput").click();
  }
  function onFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let p;
      try { p = P.normalize(JSON.parse(reader.result)); }
      catch (err) { toast("Fichier invalide : " + err.message, true); return; }
      if (!confirm("Ouvrir « " + file.name + " » ? Le projet actuel sera remplacé (annulable avec Ctrl+Z).")) return;
      replaceProject(p, "Projet chargé ✔");
      pushRecent(JSON.stringify(p), p.name);
    };
    reader.readAsText(file);
  }
  function newProject() {
    if (!confirm("Créer un nouveau projet d'exemple ? Le projet actuel sera remplacé (annulable avec Ctrl+Z).")) return;
    replaceProject(P.normalize(demoRaw()), "Nouveau projet ✔");
  }

  // ---------------- toast ----------------
  let toastTimer = null;
  function toast(msg, isErr) {
    const t = $("toast");
    t.textContent = msg;
    t.className = "toast show" + (isErr ? " err" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = "toast"; }, 2400);
  }

  // ---------------- color helpers ----------------
  function hexOf(arr) {
    const a = arr || [255, 255, 255];
    const h = (x) => ("0" + (Math.max(0, Math.min(255, Math.round(x))) & 255).toString(16)).slice(-2);
    return "#" + h(a[0]) + h(a[1]) + h(a[2]);
  }
  function rgbOf(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 255, 255];
  }

  // ---------------- keyboard ----------------
  function isTyping(t) {
    return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
  }
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === "s" || e.key === "S")) { e.preventDefault(); saveProject(); return; }
    if (isTyping(e.target)) return;
    if (mod && (e.key === "z" || e.key === "Z") && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (mod && ((e.key === "z" || e.key === "Z") && e.shiftKey || e.key === "y" || e.key === "Y")) { e.preventDefault(); redo(); return; }
    if (mod && (e.key === "d" || e.key === "D") && selectedId) { e.preventDefault(); duplicateNode(selectedId); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && selectedId && !mod) {
      const tab = document.querySelector(".tab-body.active");
      if (tab && tab.getAttribute("data-tab") === "code") return;
      e.preventDefault();
      deleteNode(selectedId);
    }
  });

  // ---------------- init ----------------
  function init() {
    project = loadInitial();
    initCanvas();
    renderPalette();
    renderRecent();
    refreshViews({});
    updateSaveStatus();

    $("btnNew").addEventListener("click", newProject);
    $("btnOpen").addEventListener("click", openProject);
    $("btnSave").addEventListener("click", saveProject);
    $("btnExport").addEventListener("click", exportJs);
    $("btnCopy").addEventListener("click", copyCode);
    $("btnCopy2").addEventListener("click", copyCode);
    $("btnExport2").addEventListener("click", exportJs);
    $("btnUndo").addEventListener("click", undo);
    $("btnRedo").addEventListener("click", redo);
    $("fileInput").addEventListener("change", onFile);
    $("modeDesign").addEventListener("click", () => setMode("design"));
    $("modeSim").addEventListener("click", () => setMode("sim"));
    $("btnResetPreview").addEventListener("click", () => {
      renderPreview($("preview"), project.root, true, { selectedId, onSelect: mode === "design" ? (id) => select(id) : null });
      toast("État de l'aperçu réinitialisé");
    });
    $("recentSel").addEventListener("change", (e) => {
      const list = lsGet(STORE_RECENT, []);
      const rec = list[Number(e.target.value)];
      e.target.value = "";
      if (!rec) return;
      if (!confirm("Charger « " + rec.name + " » ? Le projet actuel sera remplacé (annulable avec Ctrl+Z).")) return;
      try { replaceProject(P.normalize(JSON.parse(rec.json)), "Projet récent chargé ✔"); }
      catch (err) { toast("Projet récent illisible", true); }
    });
    $("palSearch").addEventListener("input", (e) => { palSearch = e.target.value; renderPalette(); });

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => activateTab(tab.getAttribute("data-tab")));
    });
    window.addEventListener("resize", () => renderCanvas());
    setMode("design");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
