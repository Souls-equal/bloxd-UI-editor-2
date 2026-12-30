/* Bloxd UI Editor — controller.
 *
 * The whole screen is the Bloxd preview. Interaction:
 *   right click            context menu (Preview, Add element, Copy, Paste, Duplicate)
 *   left click on element  properties sidebar (on the right)
 *   right + left click     leave Preview mode
 * Each top-level Menu is a page: it shows its Windows together. Buttons can open another page.
 */
(function () {
  const { WIDGETS, CATEGORIES, DESCRIPTIONS, createNode, getProp, setProp } = window.BUI_WIDGETS;
  const P = window.BUI_PROJECT;
  const CG = window.BUI_CODEGEN;
  const T = (s) => window.BUI_I18N.T(s);
  const PV = window.BUI_PREVIEW;

  const KEY = "bui_project_v2";
  const KEY_V1 = "bui_project_v1";
  const KEY_BACKUP = "bui_project_backup";
  const UNIT_RATIO = 0.2; // one ImGui world unit = 20% of the screen height
  const UNIT_RATIO_TOUCH = 0.3; // larger on touch screens

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  // ---- state -----------------------------------------------------
  let project = null;
  const history = new P.History(100, 600);
  let mode = "edit";          // "edit" | "preview"
  let pageId = null;          // id of the top-level Menu shown
  let selectedId = null;      // node highlighted / edited
  let inspectorOpen = false;  // sidebar visible (left-click)
  let clipboard = null;       // copied node (JSON snapshot)
  let menuOpen = false;
  let suppressCtx = false;    // swallow the contextmenu event after a chord
  let inspShownId = null;     // node whose form is currently built in the sidebar
  let fieldEditing = false;   // true while a field or the gizmo changes a value (keeps the form)
  let menuAnchor = null;      // element under the last right click (where new elements go)
  let menuDrop = null;        // insertion point under the pointer at the last right click: {parent, index} or null
  let addDrop = null;         // insertion point captured when "Add element" was chosen
  let closedByPress = false;  // a right press closed the menu: the contextmenu that follows is ignored
  let swallowClick = false;   // the click that closed the menu or ended a drag is ignored
  let drag = null;            // element drag in progress
  let gizmo = null;           // gizmo drag in progress
  const HIDDEN_FIELDS = new Set(["options.pos", "options.size", "size"]); // edited with the gizmo
  const SNAP = 0.05;          // gizmo grid, in ImGui units
  const MIN_SIZE = 0.2;

  // ---- project helpers -------------------------------------------
  function newProject() {
    const p = { version: P.SCHEMA_VERSION, name: T("Mon interface Bloxd"), gui: P.defaultGui(), root: { type: "Root", children: [] } };
    const w = createNode("Window");
    w.props.title = T("Menu principal");
    const first = newMenu(T("Menu principal"), [w]);
    first.props.command = "ui"; // the first menu of a project opens with /ui
    p.root.children.push(first);
    return p;
  }

  function loadProject() {
    for (const k of [KEY, KEY_BACKUP, KEY_V1]) {
      try {
        const raw = localStorage.getItem(k);
        if (raw) return P.normalize(JSON.parse(raw));
      } catch (e) { /* try the next copy */ }
    }
    return newProject();
  }

  function save() {
    const str = JSON.stringify(project);
    try { localStorage.setItem(KEY, str); localStorage.setItem(KEY_BACKUP, str); }
    catch (e) { toast(T("Sauvegarde automatique impossible (stockage plein)"), true); }
  }

  const pages = () => project.root.children;
  // A new menu (page) with its windows; by default one window.
  function newMenu(title, children) {
    const m = createNode("Menu");
    m.props.title = title;
    m.props.command = ""; // a new menu has no chat command until one is typed (/ui stays with the first menu)
    m.children = children || [createNode("Window")];
    return m;
  }
  const curMenu = () => pages().find((c) => c.id === pageId) || pages()[0] || null;
  const lastWindow = (menu) => (menu.children || []).filter((c) => c.type === "Window").pop() || null;
  const find = (id) => P.findNode(project.root, id);
  const selectedNode = () => (selectedId ? find(selectedId) : null);
  // Top-level ancestor (the page) of a node.
  const pageOf = (id) => {
    let cur = id;
    for (;;) {
      const loc = P.findParent(project.root, cur);
      if (!loc) return null;
      if (loc.parent === project.root) return loc.parent.children[loc.index];
      cur = loc.parent.id;
    }
  };

  function ensurePage() {
    if (!pages().length) project.root.children.push(newMenu(T("Menu principal")));
    if (!pages().some((c) => c.id === pageId)) pageId = pages()[0].id;
    if (selectedId && !find(selectedId)) { selectedId = null; inspectorOpen = false; }
  }

  function displayName(node) {
    const meta = WIDGETS[node.type];
    const p = node.props || {};
    const txt = p.title || p.label || p.text || p.widgetId;
    return txt ? T(String(txt)) : (meta ? T(meta.label) : node.type);
  }

  // ---- change tracking -------------------------------------------
  // mutate() changes `project` in place; returning false cancels the change.
  function commit(mutate, key) {
    const before = JSON.stringify(project);
    if (mutate() === false) return false;
    history.record(before, key || null);
    afterChange();
    return true;
  }

  function afterChange() {
    ensurePage();
    save();
    render();
  }

  function undo() {
    const prev = history.undo(JSON.stringify(project));
    if (prev) { project = JSON.parse(prev); inspShownId = null; afterChange(); }
  }
  function redo() {
    const next = history.redo(JSON.stringify(project));
    if (next) { project = JSON.parse(next); inspShownId = null; afterChange(); }
  }

  // ---- zoom of the screen (mouse wheel, two-finger pinch) --------
  // The canvas is scaled around a point; the editor keeps working in client coordinates.
  const ZOOM_MIN = 0.5, ZOOM_MAX = 4;
  let view = { z: 1, tx: 0, ty: 0 };
  function applyView() {
    const s = $("screen");
    s.style.transformOrigin = "0 0";
    s.style.transform = view.z === 1 && !view.tx && !view.ty ? "" : "translate(" + view.tx + "px, " + view.ty + "px) scale(" + view.z + ")";
    const badge = $("zoomBadge");
    badge.classList.toggle("hidden", view.z === 1 && !view.tx && !view.ty);
    badge.textContent = Math.round(view.z * 100) + " %";
    updateSceneHelpers();
    renderGizmo();
  }

  // ---- Settings > Display: background grid and scene frame -------
  const VIEW_OPTS_KEY = "bui_view_opts";
  const SCENE_UNITS = [8, 5];   // the game screen (uiLib canvas 1600 x 1000 px) in editor units
  // Kept as a reference: rendering empties #screen, which detaches the frame from the document.
  const sceneFrameEl = $("sceneFrame");
  // grid: spacing in percent of the screen height (0 = no grid). Older saves stored a boolean.
  const GRID_CHOICES = [0, 10, 20, 30, 50];
  let viewOpts = { grid: 0, borders: false };
  try { viewOpts = Object.assign(viewOpts, JSON.parse(localStorage.getItem(VIEW_OPTS_KEY) || "{}")); } catch (e) { /* default */ }
  if (viewOpts.grid === true) viewOpts.grid = 10;
  if (!GRID_CHOICES.includes(viewOpts.grid)) viewOpts.grid = 0;
  function saveViewOpts() {
    try { localStorage.setItem(VIEW_OPTS_KEY, JSON.stringify(viewOpts)); } catch (e) { /* storage unavailable */ }
  }
  // The grid cell is one editor unit at the current zoom, and it moves with the pan.
  // The frame shows only when the view is not the default one (zoomed or panned).
  function updateSceneHelpers() {
    const unit = unitPx();
    const screenH = $("screen").offsetHeight || window.innerHeight;
    const cell = (screenH * viewOpts.grid / 100) * view.z;
    const g = $("bgGrid");
    g.classList.toggle("hidden", !viewOpts.grid);
    g.style.backgroundSize = cell + "px " + cell + "px";
    g.style.backgroundPosition = view.tx + "px " + view.ty + "px";
    const f = sceneFrameEl;
    const away = view.z !== 1 || !!view.tx || !!view.ty;
    f.classList.toggle("hidden", !(viewOpts.borders && away));
    const W = SCENE_UNITS[0] * unit, H = SCENE_UNITS[1] * unit;
    Object.assign(f.style, {
      left: "calc(50% - " + W / 2 + "px)", top: "calc(50% - " + H / 2 + "px)",
      width: W + "px", height: H + "px",
    });
  }
  // Scale by `factor` keeping the point (cx, cy) of the viewport fixed.
  function zoomAt(cx, cy, factor) {
    const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.z * factor));
    const k = nz / view.z;
    view = { z: nz, tx: cx - (cx - view.tx) * k, ty: cy - (cy - view.ty) * k };
    applyView();
  }
  function resetView() { view = { z: 1, tx: 0, ty: 0 }; applyView(); }
  function bindZoom() {
    $("zoomBadge").onclick = resetView;
    window.addEventListener("wheel", (e) => {
      // Panels and dialogs keep their own scrolling.
      if (e.target.closest && e.target.closest("#inspector, #addDlg, #codeDlg, #settingsDlg, #ctxMenu, #pageBar, #dlBar, #toolbar, textarea, input, select")) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      // The sidebar lets clicks through its empty areas, so its wheel scrolling is forwarded here.
      const insp = $("inspector"), body = $("inspBody");
      if (insp && body && !insp.classList.contains("hidden")) {
        const r = insp.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          body.scrollTop += px;
          return;
        }
      }
      zoomAt(e.clientX, e.clientY, Math.exp(-px * 0.002));
    }, { passive: false });
  }

  // ---- rendering --------------------------------------------------
  // Touch screens get bigger windows so that their text stays readable.
  function unitPx() {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    return Math.max(60, Math.round(window.innerHeight * (coarse ? UNIT_RATIO_TOUCH : UNIT_RATIO)));
  }

  // ---- theme (gui.theme) ---------------------------------------
  const THEME_VARS = { win: "--t-win", title: "--t-title", text: "--t-text",
    btn: "--t-btn", btnHover: "--t-btn-hover", sel: "--t-sel", field: "--t-field", fill: "--t-fill" };
  const THEME_LABELS = {
    win: "Fond de la fenêtre", title: "Titre, section, menus",
    text: "Texte", dim: "Texte discret", btn: "Bouton", btnHover: "Bouton survolé",
    sel: "Élément sélectionné", field: "Case et champ", fill: "Barres et remplissage",
    track: "Pistes des curseurs", sep: "Séparateurs", off: "Désactivé",
    panel: "Panneau",
  };
  function theme() { return project.gui.theme; }
  function applyTheme() {
    const st = document.documentElement.style;
    Object.keys(THEME_VARS).forEach((k) => st.setProperty(THEME_VARS[k], theme()[k]));
    // Roles the preview also uses (panel, slider track, separator, dim text).
    st.setProperty("--t-panel", theme().panel);
    st.setProperty("--t-off", theme().off);
    st.setProperty("--t-track", theme().track);
    st.setProperty("--t-sep", theme().sep);
    st.setProperty("--t-dim", theme().dim);
  }
  // ---- palettes: 5 colours applied to the theme, then editable as usual ----
  const PAL_CUSTOM_KEY = "bui_palettes_custom";
  const readCustomPalettes = () => {
    try {
      const v = JSON.parse(localStorage.getItem(PAL_CUSTOM_KEY) || "[]");
      return Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p.length === 5) : [];
    } catch (e) { return []; }
  };
  function applyPalette(colours) {
    project.gui.theme = window.BUI_PALETTES.themeFromPalette(colours);
    applyTheme(); save(); buildThemeList(); buildPalettes(); render();
  }
  function paletteRow(colours, label, onDelete) {
    const row = el("div", "pal-item");
    row.title = colours.join(" ");
    row.appendChild(el("span", null, label));
    const chips = el("span", "pal-chips");
    colours.forEach((c) => {
      const chip = el("span");
      chip.style.background = c;
      chips.appendChild(chip);
    });
    row.appendChild(chips);
    row.addEventListener("click", (e) => { if (!e.target.classList.contains("pal-del")) applyPalette(colours); });
    if (onDelete) {
      const del = el("button", "pal-del", "×");
      del.title = T("Supprimer cette palette");
      del.addEventListener("click", (e) => { e.stopPropagation(); onDelete(); });
      row.appendChild(del);
    }
    return row;
  }
  function buildPalettes() {
    const list = $("paletteList");
    list.innerHTML = "";
    window.BUI_PALETTES.PRESETS.forEach((colours, i) => list.appendChild(paletteRow(colours, T("Palette") + " " + (i + 1))));
    readCustomPalettes().forEach((colours, i, all) => {
      list.appendChild(paletteRow(colours, T("Ma palette") + " " + (i + 1), () => {
        const rest = readCustomPalettes().filter((_, j) => j !== i);
        try { localStorage.setItem(PAL_CUSTOM_KEY, JSON.stringify(rest)); } catch (e) { /* storage unavailable */ }
        buildPalettes();
      }));
    });
  }
  function saveCustomPalette() {
    const colours = [0, 1, 2, 3, 4].map((i) => $("palC" + i).value);
    const all = readCustomPalettes();
    all.push(colours);
    try { localStorage.setItem(PAL_CUSTOM_KEY, JSON.stringify(all)); } catch (e) { toast(T("Sauvegarde automatique impossible (stockage plein)"), true); return; }
    buildPalettes();
  }
  function buildThemeList() {
    const list = $("themeList");
    list.innerHTML = "";
    Object.keys(THEME_LABELS).forEach((k) => {
      const lab = el("label", null, T(THEME_LABELS[k]));
      const pick = el("input");
      pick.type = "color";
      pick.value = theme()[k];
      pick.addEventListener("input", () => {
        theme()[k] = pick.value;
        applyTheme(); save(); render();
      });
      lab.htmlFor = pick.id = "theme_" + k;
      list.appendChild(lab);
      list.appendChild(pick);
    });
  }
  function resetTheme() {
    project.gui.theme = Object.assign({}, window.BUI_PROJECT.DEFAULT_THEME);
    applyTheme(); save(); buildThemeList(); render();
  }

  function render() {
    ensurePage();
    applyTheme();
    const sideOpen = inspectorOpen && mode === "edit" && !!selectedNode();
    $("stage").classList.toggle("with-side", sideOpen);
    $("stage").classList.toggle("is-preview", mode === "preview");
    $("toolbar").classList.toggle("hidden", mode === "preview");
    $("hint").classList.toggle("hidden", mode === "preview");
    $("previewPill").classList.toggle("hidden", mode !== "preview");
    $("undo").disabled = !history.canUndo;
    $("redo").disabled = !history.canRedo;
    renderPageSelect();

    const screen = $("screen");
    const page = pages().find((c) => c.id === pageId);
    if (!page) { screen.innerHTML = ""; screen.appendChild(sceneFrameEl); updateSceneHelpers(); return; }
    // The runtime page is chosen from data.page; keep the preview in sync.
    PV.getData().page = pageId;
    // ImGui project, preview mode: the preview reads the same setup({ gui, state, app }) as the generated script.
    const imSpec = mode === "preview" && CG.engineOf(project) === "imgui" && window.BUI_CODEGEN_IMGUI.previewSetup(project);
    if (imSpec && !imSpec.error) {
      PV.renderImgui(screen, imSpec.options, {
        pageId,
        // The scene frame's size in pixels: the ImGui windows are placed on the same box.
        unit: unitPx(),
        sceneSize: [SCENE_UNITS[0] * unitPx(), SCENE_UNITS[1] * unitPx()],
        onAction: (data) => onAction(data),
        onAllClosed: () => setMode("edit"),
      });
      screen.appendChild(sceneFrameEl);
      updateSceneHelpers();
      renderInspector();
      renderGizmo();
      return;
    }
    if (imSpec && imSpec.error) console.warn("Aperçu ImGui :", imSpec.error);
    PV.render(screen, { type: "Root", children: page.children }, false, {
      unit: unitPx(),
      selectedId: mode === "edit" ? selectedId : null,
      onSelect: mode === "edit" ? onSelect : null,
      onAction: onAction,
      // Closing every window of the preview leaves the preview (which resets it).
      onAllClosed: mode === "preview" ? () => setMode("edit") : null,
      onWindowClosed: () => render(),
      // Every menu's Widget Ids: the code of one menu can change a widget of another (as in the game).
      widgetIds: pages().reduce((ids, p) => ids.concat(window.BUI_UILIB_LAYOUT.collectLiveIds({ children: p.children }, [])), [])
        .filter((id, i, all) => all.indexOf(id) === i),
    });
    // Rendering empties the screen: the scene frame is put back in it, then placed.
    screen.appendChild(sceneFrameEl);
    updateSceneHelpers();
    renderInspector();
    renderGizmo(); // after the preview: it measures the rendered window
  }

  function onAction(data) {
    if (data.page && data.page !== pageId && pages().some((c) => c.id === data.page)) {
      pageId = data.page;
    }
    render();
  }

  // Menus: one dropdown button showing the current menu; the list opens on hover or click.
  // Each item is still a drop target (drop an element on it to move it into that menu).
  function renderPageSelect() {
    const bar = $("pageBar");
    bar.innerHTML = "";
    const list = pages();
    const cur = list.findIndex((c) => c.id === pageId);
    $("pageBtn").textContent = displayName(list[cur] || list[0]) + " \u25BE";
    // Right click on a menu (its button or an item of the list) opens the menu's properties.
    const curNode = list[cur] || list[0];
    if (curNode) {
      $("pageBtn").oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openMenuProps(curNode); };
    }
    // The selected menu is the button itself; the others are listed in the dropdown.
    list.forEach((c, i) => {
      if (c.id === pageId) return;
      const b = el("button", "page-chip", displayName(c));
      b.dataset.pageId = c.id;
      b.title = T("Afficher ce menu (ou y déposer un élément)");
      b.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openMenuProps(c); };
      b.onclick = () => {
        pageId = c.id; selectedId = null; inspectorOpen = false;
        $("pageDrop").classList.remove("open");
        render();
      };
      bar.appendChild(b);
    });
    if (!bar.children.length) bar.appendChild(el("div", "muted", T("Aucun autre menu.")));
    const add = el("button", "page-chip page-add", "+ " + T("Nouveau menu"));
    add.title = T("Créer un nouveau menu");
    add.onclick = newMenuAction;
    bar.appendChild(add);
  }

  // The properties of a whole menu: its name, its opening command and code (the inspector of the Menu node).
  function openMenuProps(menu) {
    $("pageDrop").classList.remove("open");
    pageId = menu.id;
    onSelect(menu.id);
  }

  // Asks for the name of a new menu, then shows it (its window is created with it).
  function newMenuAction() {
    $("pageDrop").classList.remove("open");
    const def = T("Menu") + " " + (pages().length + 1);
    const name = window.prompt(T("Nom du menu"), def);
    if (name === null) return;
    const menu = newMenu(name.trim() || def);
    commit(() => { project.root.children.push(menu); });
    pageId = menu.id; selectedId = null; inspectorOpen = false;
    render();
  }

  function bindPageDrop() {
    $("pageBtn").onclick = () => $("pageDrop").classList.toggle("open");
    // Any press elsewhere (left or right button) closes the list.
    window.addEventListener("mousedown", (e) => {
      if (!(e.target.closest && e.target.closest("#pageDrop"))) $("pageDrop").classList.remove("open");
    }, true);
  }

  // ---- sidebar width: drag its left edge; dragged to the right edge it hides ----
  const SIDE_KEY = "bui_side_w";
  const SIDE_MIN_OPEN = 120;   // released narrower than this = hidden
  let sideSaved = null;        // last usable width, in px
  function applySide(px) { document.documentElement.style.setProperty("--side", px + "px"); }
  function loadSide() {
    const v = parseInt(localStorage.getItem(SIDE_KEY), 10);
    if (v >= SIDE_MIN_OPEN) { sideSaved = Math.min(v, Math.round(window.innerWidth * 0.8)); applySide(sideSaved); }
  }
  function bindSideResize() {
    const h = $("inspResize"), insp = $("inspector");
    let st = null;
    h.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      st = { x: e.clientX, w: insp.getBoundingClientRect().width, id: e.pointerId };
      h.setPointerCapture(e.pointerId);
      insp.classList.add("resizing");
    });
    h.addEventListener("pointermove", (e) => {
      if (!st || e.pointerId !== st.id) return;
      // The button was released where no pointerup arrived: the drag is over.
      if (e.buttons === 0) return end(e);
      applySide(Math.round(Math.max(0, Math.min(window.innerWidth * 0.8, st.w - (e.clientX - st.x)))));
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      const w = Math.round(insp.getBoundingClientRect().width);
      const before = st.w;
      st = null;
      insp.classList.remove("resizing");
      if (w < SIDE_MIN_OPEN) {
        // Hidden: the previous width is kept for the next opening.
        applySide(Math.round(before));
        inspectorOpen = false;
        render();
      } else {
        sideSaved = w;
        localStorage.setItem(SIDE_KEY, String(w));
      }
    };
    h.addEventListener("pointerup", end);
    h.addEventListener("pointercancel", end);
    h.addEventListener("lostpointercapture", end);
  }

  function onSelect(id) {
    inspShownId = null;
    if (!id) {
      selectedId = null;
      inspectorOpen = false;
    } else {
      selectedId = id;
      inspectorOpen = true;
      const pg = pageOf(id);
      if (pg) pageId = pg.id;
    }
    render();
  }

  function setMode(next) {
    if (next !== mode) PV.reset(); // every preview starts from the defaults, and leaving it restores them
    mode = next;
    closeMenu();
    if (mode === "preview") inspectorOpen = false;
    render();
  }

  // ---- inspector (left-click sidebar) ----------------------------
  const GROUP_OPEN = {}; // groupId -> bool, per session
  function renderInspector() {
    const aside = $("inspector");
    const node = selectedNode();
    const show = inspectorOpen && mode === "edit" && !!node;
    if (!show) releaseFocus(aside);
    aside.classList.toggle("hidden", !show);
    if (!show) { inspShownId = null; return; }
    if (fieldEditing && inspShownId === node.id) { showIssues(node); return; }
    // A field of the sidebar has the focus (e.g. the mobile keyboard just opened and resized the page):
    // rebuilding the form would remove that field and close the keyboard.
    const af = document.activeElement;
    if (inspShownId === node.id && af && /^(INPUT|TEXTAREA|SELECT)$/.test(af.tagName) && aside.contains(af)) { showIssues(node); return; }
    inspShownId = node.id;
    const meta = WIDGETS[node.type];
    const head = $("inspHead");
    head.innerHTML = "";
    const title = el("div", "insp-title");
    title.appendChild(el("span", "insp-icon", meta.icon || "▫️"));
    const txt = el("div", "insp-txt");
    txt.appendChild(el("b", null, displayName(node)));
    txt.appendChild(el("span", "muted", T(meta.label) + (node.children && node.children.length ? " · " + node.children.length + T(" élément(s)") : "")));
    title.appendChild(txt);
    head.appendChild(title);
    const actions = el("div", "insp-actions");
    const bDup = el("button", null, "Duplicate");
    bDup.title = "Ctrl+D";
    bDup.onclick = duplicateSelected;
    const bDel = el("button", "danger", T("Supprimer"));
    bDel.title = T("Suppr");
    bDel.onclick = deleteSelected;
    const bClose = el("button", "ico", "×");
    bClose.title = T("Fermer (Échap)");
    bClose.onclick = () => onSelect(null);
    actions.append(bDup, bDel, bClose);
    head.appendChild(actions);

    const body = $("inspBody");
    body.innerHTML = "";
    const groups = {};
    P.GROUPS.forEach((g) => { groups[g.id] = []; });
    meta.props.forEach((p) => {
      if (HIDDEN_FIELDS.has(p.key)) return;
      // Options of the ImGui engine only (movable, resizable): not shown for a uiLib project.
      if (p.imguiOnly && CG.engineOf(project) !== "imgui") return;
      const g = P.groupOfProp(meta, p);
      (groups[g] = groups[g] || []).push(p);
    });
    P.GROUPS.forEach((g) => {
      const list = groups[g.id] || [];
      if (!list.length) return;
      const det = el("details", "grp");
      det.open = GROUP_OPEN[g.id] !== false && g.id !== "advanced";
      det.addEventListener("toggle", () => { GROUP_OPEN[g.id] = det.open; });
      det.appendChild(el("summary", null, T(g.label)));
      const fields = el("div", "grp-body");
      list.forEach((p) => fields.appendChild(fieldFor(node, p)));
      det.appendChild(fields);
      body.appendChild(det);
    });
    showIssues(node);
  }

  function showIssues(node) {
    const box = $("inspIssues");
    box.innerHTML = "";
    const n = node || selectedNode();
    if (!n) return;
    const issues = P.validateNode(n, P.widgetIdsOf(project.root));
    issues.forEach((i) => box.appendChild(el("div", "issue " + i.level, (i.level === "error" ? "Erreur : " : "Attention : ") + i.msg)));
    // Field-level messages, shown under the matching input.
    document.querySelectorAll("#inspBody .fld-err").forEach((e) => { e.textContent = ""; });
    issues.forEach((i) => {
      const slot = document.querySelector('#inspBody [data-key="' + i.key + '"] .fld-err');
      if (slot) slot.textContent = i.msg;
    });
  }

  function options(p, node) {
    if (p.kind === "page") {
      return [{ value: "", label: T("— aucun (utiliser le code) —") }]
        .concat(pages().map((c) => ({ value: c.id, label: displayName(c) })));
    }
    return p.options || [];
  }

  function fieldFor(node, p) {
    const wrap = el("div", "fld");
    wrap.dataset.key = p.key;
    if (p.hint) wrap.title = T(p.hint);
    const lbl = el("label", "fld-label", T(p.label));
    wrap.appendChild(lbl);
    const cur = getProp(node.props, p.key);
    let input;
    switch (p.kind) {
      case "bool":
        // The box goes before its label, on the same line (see .fld-check in styles.css).
        wrap.classList.add("fld-check");
        input = el("input");
        input.type = "checkbox";
        input.checked = cur === undefined && p.default !== undefined ? !!p.default : !!cur;
        input.onchange = () => setField(node.id, p, input.checked);
        break;
      case "enum":
      case "page":
        input = el("select");
        options(p, node).forEach((o) => {
          const op = el("option", null, T(o.label));
          op.value = o.value;
          input.appendChild(op);
        });
        input.value = cur === undefined || cur === null ? "" : String(cur);
        input.oninput = () => setField(node.id, p, input.value, true);
        input.onchange = () => setField(node.id, p, input.value);
        break;
      case "code":
        input = el("textarea", "code-in");
        input.rows = 3;
        input.value = cur || "";
        input.placeholder = T(p.placeholder || "");
        input.oninput = () => setField(node.id, p, input.value, true);
        input.onchange = () => setField(node.id, p, input.value);
        break;
      case "hexopt": {
        input = el("div", "color-row");
        const pick = el("input");
        pick.type = "color";
        // Empty: show the colour the element really uses (its theme role), not a fixed white.
        const used = theme()[p.fallback] || theme().text;
        pick.value = typeof cur === "string" && /^#[0-9a-fA-F]{6}$/.test(cur) ? cur : used;
        pick.oninput = () => setField(node.id, p, pick.value, true);
        pick.onchange = () => setField(node.id, p, pick.value);
        const clear = el("button", "bui-btn", "×");
        clear.title = T("Revenir à la couleur du thème");
        clear.onclick = () => {
          setField(node.id, p, "");
          // The form is not rebuilt while a field changes its value: rebuild it now so the swatch shows the theme colour.
          inspShownId = null;
          renderInspector();
        };
        input.appendChild(pick);
        input.appendChild(clear);
        break;
      }
      case "color3":
      case "color4": {
        input = el("div", "color-row");
        const pick = el("input");
        pick.type = "color";
        const c = Array.isArray(cur) ? cur : [255, 255, 255, 1];
        pick.value = hexOf(c);
        const pickValue = () => {
          const rgb = rgbOf(pick.value);
          const a = p.kind === "color4" ? (Array.isArray(cur) ? cur[3] : 1) : null;
          return a === null ? rgb : rgb.concat([a]);
        };
        pick.oninput = () => setField(node.id, p, pickValue(), true);
        pick.onchange = () => setField(node.id, p, pickValue());
        input.appendChild(pick);
        if (p.kind === "color4") {
          const alpha = el("input");
          alpha.type = "number";
          alpha.min = 0; alpha.max = 1; alpha.step = 0.05;
          alpha.value = Array.isArray(cur) ? cur[3] : 1;
          alpha.title = T("Opacité 0 à 1");
          const alphaValue = () => (Array.isArray(cur) ? cur.slice(0, 3) : [255, 255, 255]).concat([Number(alpha.value)]);
          alpha.oninput = () => setField(node.id, p, alphaValue(), true);
          alpha.onchange = () => setField(node.id, p, alphaValue());
          input.appendChild(alpha);
        }
        break;
      }
      case "vec2":
      case "vec3":
      case "vec4":
      case "arr":
        input = el("input");
        input.type = "text";
        input.value = Array.isArray(cur) ? cur.join(", ") : "";
        input.placeholder = p.kind === "arr" ? "a, b, c" : "x, y";
        input.oninput = () => setField(node.id, p, input.value, true);
        input.onchange = () => setField(node.id, p, input.value);
        break;
      case "num":
        input = el("input");
        input.type = "number";
        input.step = "any";
        input.value = cur === undefined || cur === null ? (p.default === undefined ? "" : p.default) : cur;
        if (p.min !== undefined) input.min = p.min;
        if (p.max !== undefined) input.max = p.max;
        input.oninput = () => setField(node.id, p, input.value, true);
        input.onchange = () => setField(node.id, p, input.value);
        break;
      default:
        input = el("input");
        input.type = "text";
        input.value = cur === undefined || cur === null ? "" : T(String(cur));
        input.placeholder = T(p.placeholder || "");
        input.oninput = () => setField(node.id, p, input.value, true);
        input.onchange = () => setField(node.id, p, input.value);
    }
    wrap.appendChild(input);
    wrap.appendChild(el("span", "fld-err"));
    return wrap;
  }

  // Parse the raw input, validate, then commit as one undoable step.
  // A text field being typed in: { key, before } (JSON of the project before the first keystroke).
  let fieldSession = null;
  function endFieldSession(key) {
    if (!fieldSession || fieldSession.key !== key) return;
    const before = fieldSession.before;
    fieldSession = null;
    if (JSON.stringify(project) !== before) {
      history.record(before, null);
      save();
      // Only the undo buttons: rebuilding the form here would drop the focus of the next field.
      $("undo").disabled = !history.canUndo;
      $("redo").disabled = !history.canRedo;
    }
  }

  // live: applied as the user types (the preview follows); the final change makes the undo step.
  function setField(nodeId, p, raw, live) {
    const node = find(nodeId);
    if (!node) return;
    let value;
    const key = nodeId + ":" + p.key;
    const err = (msg) => { if (live) return; toast(T(p.label) + " : " + msg, true); render(); };
    switch (p.kind) {
      case "bool": value = !!raw; break;
      case "hexopt": {
        // "" removes the property: the element then follows the theme again.
        if (raw === "" || raw === null || raw === undefined) { value = undefined; break; }
        if (!/^#[0-9a-fA-F]{6}$/.test(String(raw))) return err(T("couleur attendue (#rrggbb)"));
        value = String(raw).toLowerCase();
        break;
      }
      case "num": {
        if (raw === "" || raw === null) { value = undefined; break; }
        value = Number(raw);
        if (!isFinite(value)) return err(T("nombre attendu"));
        break;
      }
      case "vec2": case "vec3": case "vec4": case "color3": case "color4": {
        if (Array.isArray(raw)) { value = raw; break; }
        const parts = String(raw).split(",").map((s) => s.trim()).filter((s) => s !== "");
        const len = { vec2: 2, vec3: 3, vec4: 4, color3: 3, color4: 4 }[p.kind];
        if (parts.length !== len) return err(len + T(" nombres séparés par des virgules"));
        value = parts.map(Number);
        if (value.some((v) => !isFinite(v))) return err(T("nombres attendus"));
        break;
      }
      case "arr": {
        const parts = String(raw).split(",").map((s) => s.trim()).filter((s) => s !== "");
        value = p.key === "values" ? parts.map(Number) : parts;
        if (p.key === "values" && value.some((v) => !isFinite(v))) return err(T("nombres attendus"));
        break;
      }
      case "code":
        value = String(raw);
        try { if (value.trim()) new Function("data", value); }
        catch (e) { return err(T("code JavaScript invalide : ") + e.message); }
        break;
      default:
        value = raw === "" ? undefined : String(raw);
    }
    const current = getProp(node.props, p.key);
    if (JSON.stringify(current) === JSON.stringify(value)) { if (!live) endFieldSession(key); return; }
    fieldEditing = true;
    try {
      if (live) {
        if (!fieldSession || fieldSession.key !== key) fieldSession = { key, before: JSON.stringify(project) };
        setProp(find(nodeId).props, p.key, value);
        afterChange();
      } else if (fieldSession && fieldSession.key === key) {
        setProp(find(nodeId).props, p.key, value);
        endFieldSession(key);
        afterChange();
      } else {
        commit(() => {
          const n = find(nodeId);
          setProp(n.props, p.key, value);
        }, key);
      }
    } finally { fieldEditing = false; }
  }

  function hexOf(c) {
    const h = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
    return "#" + h(c[0]) + h(c[1]) + h(c[2]);
  }
  function rgbOf(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 255, 255];
  }

  // ---- tree operations (add, paste, duplicate, delete) -----------
  // Where a new node goes: inside the selected container, after the
  // selected node, or at the end of the current page.
  // New elements go right after the element that was right clicked, i.e.
  // outside of it (a container is never filled by its own menu). Right
  // clicking a menu's background adds to the end of that menu.
  function placement(type, drop) {
    const anchor = menuAnchor ? find(menuAnchor) : null;
    if (type === "Window") {
      // A window is never inside another window: it goes into the menu, after the window it is added next to.
      if (drop) {
        if (drop.parent.type === "Menu") return drop;
        const m = pageOf(drop.parent.id);
        if (m) return drop.parent.type === "Window"
          ? { parent: m, index: m.children.indexOf(drop.parent) + 1 }
          : { parent: m, index: m.children.length };
      }
      const menu = anchor ? pageOf(anchor.id) : curMenu();
      if (!menu) return null;
      if (anchor && anchor.type === "Window" && menu.children.indexOf(anchor) >= 0) {
        return { parent: menu, index: menu.children.indexOf(anchor) + 1 };
      }
      return { parent: menu, index: menu.children.length };
    }
    // Elements: at the menu level they go into the menu's last window.
    if (drop) return drop.parent.type === "Menu" ? menuDest(drop.parent, type) : drop;
    if (anchor && anchor.type !== "Window") {
      const loc = P.findParent(project.root, anchor.id);
      if (loc) return { parent: loc.parent, index: loc.index + 1 };
    }
    if (anchor && anchor.type === "Window") return { parent: anchor, index: anchor.children.length };
    const menu = curMenu();
    return menu ? menuDest(menu, type) : null;
  }

  // Where an element goes in a menu: a window goes at the end of the menu; other elements go
  // into its last window (or into the menu itself when it has no window).
  function menuDest(menu, type) {
    if (type === "Window") return { parent: menu, index: menu.children.length };
    const w = lastWindow(menu);
    return w ? { parent: w, index: w.children.length } : { parent: menu, index: menu.children.length };
  }

  // A new window never stacks exactly on a window of its menu: when its position is taken, it is
  // shifted diagonally (a free position). Otherwise the window below could not be selected or moved.
  function freeWindowPos(node, menu) {
    const base = getProp(node.props, "options.pos") || [0, 0];
    const same = (a, b) => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
    const taken = (p) => (menu.children || []).some((c) => c !== node && c.type === "Window"
      && same(getProp(c.props, "options.pos") || [0, 0], p));
    let pos = [base[0], base[1]];
    for (let n = 1; n <= 20 && taken(pos); n++) pos = [base[0] + 0.3 * n, base[1] - 0.3 * n];
    setProp(node.props, "options.pos", pos);
  }

  function insertAt(node, where) {
    if (!where) return toast(T("Aucun emplacement pour cet élément"), true);
    if (node.type === "Window" && where.parent.type === "Menu") freeWindowPos(node, where.parent);
    commit(() => {
      where.parent.children = where.parent.children || [];
      where.parent.children.splice(where.index, 0, node);
    });
    selectedId = node.id;
    inspectorOpen = true;
    if (node.type === "Window") { const m = pageOf(node.id); if (m) pageId = m.id; }
    render();
  }

  function addElement(type) {
    closeAdd();
    insertAt(createNode(type), placement(type, addDrop));
    addDrop = null;
  }

  function copySelected() {
    const sel = selectedNode();
    if (!sel) return toast(T("Sélectionnez un élément à copier"), true);
    clipboard = JSON.parse(JSON.stringify(sel));
    toast(T("Copié : ") + displayName(sel));
  }

  function pasteHere(drop) {
    if (!clipboard) return toast(T("Rien à coller : utilisez Copy d'abord"), true);
    const node = P.cloneWithNewIds(JSON.parse(JSON.stringify(clipboard)));
    insertAt(node, placement(node.type, drop || null));
  }

  function duplicateSelected() {
    const sel = selectedNode();
    if (!sel) return toast(T("Sélectionnez un élément à dupliquer"), true);
    const copy = P.cloneWithNewIds(JSON.parse(JSON.stringify(sel)));
    const loc = P.findParent(project.root, sel.id);
    if (!loc) return;
    insertAt(copy, { parent: loc.parent, index: loc.index + 1 });
  }

  function deleteSelected() {
    const picked = selectedNode();
    if (!picked) return;
    // The last window of a menu takes its menu with it.
    const menu = picked.type === "Window" ? pageOf(picked.id) : null;
    const sel = menu && menu.children.length === 1 ? menu : picked;
    const count = countNodes(sel) - 1;
    const label = displayName(sel);
    if (count > 0 && !window.confirm(T("Supprimer « ") + label + T(" » et ses ") + count + T(" élément(s) enfant(s) ?"))) return;
    if (sel.type === "Menu" && pages().length === 1 && !window.confirm(T("C'est le seul menu du projet. Le supprimer ?"))) return;
    commit(() => { P.removeNode(project.root, sel.id); });
    selectedId = null;
    inspectorOpen = false;
    render();
  }

  function countNodes(n) {
    let c = 0;
    P.walk(n, () => { c++; });
    return c;
  }

  // ---- context menu -----------------------------------------------
  function menuItems() {
    const sel = selectedNode();
    return [
      { label: "Preview", run: () => setMode("preview") },
      { label: "Add element", run: () => openAdd() },
      "-",
      { label: "Copy", kbd: "Ctrl+C", off: !sel, run: copySelected },
      { label: "Paste", kbd: "Ctrl+V", off: !clipboard, run: () => pasteHere(menuDrop) },
      { label: "Duplicate", kbd: "Ctrl+D", off: !sel, run: duplicateSelected },
      { label: "Delete", kbd: "Suppr", off: !sel, danger: true, run: deleteSelected },
    ];
  }

  function openMenu(x, y) {
    const menu = $("ctxMenu");
    menu.innerHTML = "";
    menuItems().forEach((it) => {
      if (it === "-") { menu.appendChild(el("div", "ctx-sep")); return; }
      const b = el("button", "ctx-item");
      b.setAttribute("role", "menuitem");
      b.disabled = !!it.off;
      b.appendChild(el("span", null, it.label));
      if (it.kbd) b.appendChild(el("kbd", null, it.kbd));
      if (it.danger) b.classList.add("danger");
      b.onclick = () => { closeMenu(); it.run(); };
      menu.appendChild(b);
    });
    menu.classList.remove("hidden");
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.min(x, window.innerWidth - r.width - 6) + "px";
    menu.style.top = Math.min(y, window.innerHeight - r.height - 6) + "px";
    menuOpen = true;
  }

  function closeMenu() {
    $("ctxMenu").classList.add("hidden");
    menuOpen = false;
  }

  // ---- add element dialog ----------------------------------------
  const DEFAULT_SAMPLE = {
    Window: "Fenêtre avec titre et contenu", Text: "Hello Bloxd!", Button: "Cliquer",
    Checkbox: "☑ Option", SliderFloat: "0.50", InputText: "Texte…", ColorEdit3: "■ RGB",
  };

  function openAdd() {
    addDrop = menuDrop;
    closeMenu();
    $("addDlg").classList.remove("hidden");
    $("addSearch").value = "";
    renderAddList("");
    setTimeout(() => { if (!$("addDlg").classList.contains("hidden")) $("addSearch").focus(); }, 0);
  }
  // Give focus back to the page when a dialog or the sidebar hides its inputs,
  // so that shortcuts (Ctrl+Z, Suppr...) keep working.
  function releaseFocus(container) {
    const a = document.activeElement;
    if (a && a !== document.body && container.contains(a)) a.blur();
  }
  function closeAdd() { releaseFocus($("addDlg")); $("addDlg").classList.add("hidden"); }

  function renderAddList(q) {
    const list = $("addList");
    list.innerHTML = "";
    const needle = q.trim().toLowerCase();
    CATEGORIES.forEach((cat) => {
      const types = Object.keys(WIDGETS).filter((t) => WIDGETS[t].category === cat.id && (!needle
        || t.toLowerCase().includes(needle) || WIDGETS[t].label.toLowerCase().includes(needle) || T(WIDGETS[t].label).toLowerCase().includes(needle)
        || (DESCRIPTIONS[t] || "").toLowerCase().includes(needle)));
      if (!types.length) return;
      list.appendChild(el("div", "add-cat", T(cat.label)));
      types.forEach((t) => {
        const b = el("button", "add-item");
        b.appendChild(el("span", "add-icon", WIDGETS[t].icon || "▫️"));
        b.appendChild(el("span", null, T(WIDGETS[t].label)));
        b.onmouseenter = () => peek(t);
        b.onfocus = () => peek(t);
        b.onclick = () => addElement(t);
        list.appendChild(b);
      });
    });
    if (!list.children.length) list.appendChild(el("div", "muted", T("Aucun élément ne correspond.")));
    peek(null);
  }

  function peek(type) {
    const box = $("addPeek");
    box.innerHTML = "";
    if (!type) { box.appendChild(el("span", "muted", T("Survolez un élément pour voir sa description."))); return; }
    const meta = WIDGETS[type];
    box.appendChild(el("div", "peek-icon", meta.icon || "▫️"));
    box.appendChild(el("b", null, T(meta.label)));
    box.appendChild(el("span", "muted", type));
    box.appendChild(el("p", null, T(DESCRIPTIONS[type] || "")));
    const sample = el("div", "peek-sample", T(DEFAULT_SAMPLE[type] || meta.label));
    box.appendChild(sample);
  }


  // ---- move a node: detach / drop (before, after, inside) ----------------------------
  function subtreeIds(node) {
    const ids = new Set();
    P.walk(node, (n) => { ids.add(n.id); });
    return ids;
  }
  function detach(id) {
    const loc = P.findParent(project.root, id);
    if (!loc) return null;
    return loc.parent.children.splice(loc.index, 1)[0];
  }

  // What dropping `dragged` on `target` does (flow layout, no free position):
  //  - a menu chip or the menu button: the element goes to the end of that menu
  //  - a Window: the element goes inside it (at the end)
  //  - a container: near its top or bottom edge, the element goes before / after it;
  //    in its middle, the element goes inside it (at the end)
  //  - any other element: before it if released in the first half, after it otherwise
  //    (along the row when its parent is a Row, along the column otherwise)
  function dropTargetAt(x, y, dragged) {
    const els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (const e of els) {
      const chip = e.closest && e.closest("[data-page-id]");
      if (chip && $("pageBar").contains(chip)) return { kind: "page", id: chip.dataset.pageId };
      if (e.closest && e.closest("#pageBtn") && pageId) return { kind: "page", id: pageId };
    }
    const banned = subtreeIds(dragged);
    for (const e of els) {
      const t = e.closest && e.closest("[data-node-id]");
      if (!t || !$("screen").contains(t)) continue;
      const id = t.getAttribute("data-node-id");
      if (banned.has(id)) continue; // the dragged element itself (and its children)
      const node = find(id);
      if (!node) continue;
      if (node.type === "Window") return { kind: "inside", id };
      // Tab buttons and the children of a TabBar only accept a Tab: keep them out of reach.
      const loc = P.findParent(project.root, id);
      if (node.type === "Tab" || (loc && loc.parent.type === "TabBar")) return node.type === "Tab" ? { kind: "inside", id } : null;
      const r = t.getBoundingClientRect();
      const horizontal = !!(t.parentElement && t.parentElement.classList.contains("bui-row"));
      const along = horizontal ? (x - r.left) / Math.max(1, r.width) : (y - r.top) / Math.max(1, r.height);
      if (P.isContainer(node)) {
        if (along < 0.2) return { kind: "before", id };
        if (along > 0.8) return { kind: "after", id };
        return { kind: "inside", id };
      }
      return { kind: along < 0.5 ? "before" : "after", id };
    }
    return null;
  }

  // Insertion point under the pointer (used by Add element and Paste from the context menu):
  //  - over a menu chip or the menu button: the end of that menu
  //  - over a Window or a container: inside it, at the index matching the pointer
  //    (among its rendered children, along its row or column)
  //  - over another element: before it or after it, depending on the pointer half
  // Returns null when nothing usable is under the pointer (caller falls back to the end).
  function insertionAt(x, y) {
    const els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (const e of els) {
      const chip = e.closest && e.closest("[data-page-id]");
      if (chip && $("pageBar").contains(chip)) {
        const pg = pages().find((c) => c.id === chip.dataset.pageId);
        if (pg) return { parent: pg, index: pg.children.length };
      }
      if (e.closest && e.closest("#pageBtn") && pageId) {
        const pg = pages().find((c) => c.id === pageId);
        if (pg) return { parent: pg, index: pg.children.length };
      }
    }
    for (const e of els) {
      const t = e.closest && e.closest("[data-node-id]");
      if (!t || !$("screen").contains(t)) continue;
      const node = find(t.getAttribute("data-node-id"));
      if (!node) continue;
      const loc = P.findParent(project.root, node.id);
      if (loc && loc.parent.type === "TabBar") continue;   // TabBar only takes Tabs
      if (node.type === "Window" || P.isContainer(node)) {
        return { parent: node, index: childIndexAt(t, node, x, y) };
      }
      if (!loc) return null;
      const r = t.getBoundingClientRect();
      const horizontal = !!(t.parentElement && t.parentElement.classList.contains("bui-row"));
      const before = horizontal ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
      return { parent: loc.parent, index: before ? loc.index : loc.index + 1 };
    }
    return null;
  }

  // Index among the children of `node` (rendered in `t`) matching the pointer position.
  function childIndexAt(t, node, x, y) {
    const kids = node.children || [];
    const byId = {};
    t.querySelectorAll("[data-node-id]").forEach((d) => {
      const id = d.getAttribute("data-node-id");
      if (!byId[id]) byId[id] = d;
    });
    let horizontal = false;
    for (const k of kids) {
      if (byId[k.id] && byId[k.id].parentElement) {
        horizontal = byId[k.id].parentElement.classList.contains("bui-row");
        break;
      }
    }
    for (let i = 0; i < kids.length; i++) {
      const d = byId[kids[i].id];
      if (!d) continue;
      const r = d.getBoundingClientRect();
      const mid = horizontal ? r.left + r.width / 2 : r.top + r.height / 2;
      if ((horizontal ? x : y) < mid) return i;
    }
    return kids.length;
  }

  function applyDrop(dragId, target) {
    const node = find(dragId);
    if (!node || !target) return false;
    if (node.type === "Window") return false;   // windows are not moved by drag and drop
    if (target.kind === "page") {
      const pg = pages().find((c) => c.id === target.id);
      if (!pg) return false;
      commit(() => {
        const moved = detach(dragId);
        const d = menuDest(pg, moved.type);
        d.parent.children.splice(d.index, 0, moved);
      });
      pageId = target.id;
    } else if (target.kind === "before" || target.kind === "after") {
      const loc = P.findParent(project.root, target.id);
      if (!loc || loc.parent === project.root || loc.parent.type === "Menu") return false;     // not inside a window
      if (loc.parent.type === "TabBar") return false;
      if (!commit(() => P.moveNode(project.root, dragId, target.id, target.kind))) return false;
    } else if (target.kind === "inside") {
      const t = find(target.id);
      if (!t || P.isDescendant(project.root, dragId, t.id)) return false;
      if (!(t.type === "Window" || P.isContainer(t))) return false;
      if (!commit(() => P.moveNode(project.root, dragId, target.id, "inside"))) return false;
    } else {
      return false;
    }
    // A drag never changes the selection: only a normal click selects or deselects.
    const now = pageOf(dragId);
    if (now) pageId = now.id;
    render();
    return true;
  }

  // Element drag: a left press on an element, moved more than 5px.
  function startDrag(e) {
    if (e.target.closest && e.target.closest("#gizmo, #toolbar, #inspector, #ctxMenu, #addDlg, #codeDlg, #dlDrop, #settingsDlg")) return;
    if (!$("screen").contains(e.target)) return;
    const id = nodeIdAt(e.target);
    const node = id && find(id);
    if (!node || node.type === "Window") return;
    drag = { id, x: e.clientX, y: e.clientY, active: false, target: null };
  }

  function moveDrag(e) {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.active = true;
      document.body.classList.add("dragging");
      $("dragGhost").classList.remove("hidden");
      $("dragGhost").textContent = displayName(find(drag.id));
    }
    // While dragging, the menu list opens only when the pointer is on the menu button or its list.
    // While dragging, the menu list opens only when the pointer is on the menu button or its list.
    if (drag.active) $("pageDrop").classList.toggle("open", !!(e.target.closest && e.target.closest("#pageDrop")));
    const target = dropTargetAt(e.clientX, e.clientY, find(drag.id));
    drag.target = target;
    const ghost = $("dragGhost");
    ghost.style.left = e.clientX + 14 + "px";
    ghost.style.top = e.clientY + 14 + "px";
    markTarget(target);
    const label = !target ? "" : target.kind === "page" ? T("→ menu « ") + displayName(pages().find((c) => c.id === target.id)) + " »"
      : target.kind === "inside" ? T("→ dans « ") + displayName(find(target.id)) + " »"
      : target.kind === "before" ? T("↑ avant « ") + displayName(find(target.id)) + " »"
      : T("↓ après « ") + displayName(find(target.id)) + " »";
    ghost.textContent = displayName(find(drag.id)) + (label ? "  " + label : "");
  }

  function markTarget(target) {
    document.querySelectorAll(".drop-target, .drop-before, .drop-after").forEach((n) => n.classList.remove("drop-target", "drop-before", "drop-after"));
    if (!target) return;
    if (target.kind === "page") {
      const chip = document.querySelector('#pageBar [data-page-id="' + target.id + '"]');
      const visible = chip && chip.offsetParent !== null;
      (visible ? chip : $("pageBtn")).classList.add("drop-target");
      return;
    }
    const cls = target.kind === "before" ? "drop-before" : target.kind === "after" ? "drop-after" : "drop-target";
    $("screen").querySelectorAll('[data-node-id="' + target.id + '"]').forEach((t) => t.classList.add(cls));
  }

  function endDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    $("pageDrop").classList.remove("open");
    document.body.classList.remove("dragging");
    $("dragGhost").classList.add("hidden");
    markTarget(null);
    if (!d.active) return;            // a plain click: the click handler selects
    swallowClick = true;              // the click after a drag must not select
    if (d.target && !applyDrop(d.id, d.target)) toast(T("Déplacement impossible ici"), true);
  }

  // ---- gizmo: move and resize the selected Window / Child -----------
  function renderGizmo() {
    const g = $("gizmo");
    const node = selectedNode();
    if (mode !== "edit" || !node || (node.type !== "Window" && node.type !== "Child")) {
      g.classList.add("hidden");
      return;
    }
    const target = $("screen").querySelector('[data-node-id="' + node.id + '"]');
    if (!target) { g.classList.add("hidden"); return; }
    const r = target.getBoundingClientRect();
    Object.assign(g.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    g.dataset.type = node.type;
    g.classList.remove("hidden");
  }

  // Edges moved by each handle (e/w: x, n/s: y).
  function handleEdges(h) {
    return { e: h.includes("e"), w: h.includes("w"), n: h.includes("n"), s: h.includes("s") };
  }

  function startGizmo(e, h) {
    e.preventDefault();
    e.stopPropagation();
    const node = selectedNode();
    if (!node) return;
    const target = $("screen").querySelector('[data-node-id="' + node.id + '"]');
    if (!target) return;
    const U = unitPx() * view.z;
    const r = target.getBoundingClientRect();
    // Geometry comes from the properties (exact); a Child with no fixed width uses its rendered width.
    let cx = 0, cy = 0, w, hh;
    const size = getProp(node.props, "size") || getProp(node.props, "options.size") || [0, 0];
    if (node.type === "Window") {
      const pos = getProp(node.props, "options.pos") || [0, 0];
      cx = pos[0]; cy = pos[1];
      w = size[0]; hh = size[1];
    } else {
      w = size[0] > 0 ? size[0] : r.width / U;
      hh = size[1] > 0 ? size[1] : r.height / U;
    }
    gizmo = {
      id: node.id, type: node.type, h, sx: e.clientX, sy: e.clientY, U,
      before: JSON.stringify(project),
      L: cx - w / 2, R: cx + w / 2, B: cy - hh / 2, T: cy + hh / 2, cx, cy,
    };
    fieldEditing = true;
  }

  function moveGizmo(e) {
    if (!gizmo) return;
    const g = gizmo;
    const dx = (e.clientX - g.sx) / g.U;
    const dy = -(e.clientY - g.sy) / g.U; // screen y goes down, Bloxd y goes up
    const edges = handleEdges(g.h);
    const snap = (v) => Math.round(v / SNAP) * SNAP;
    let L = g.L, R = g.R, B = g.B, T = g.T;
    if (g.h === "move") {
      L = g.L + dx; R = g.R + dx; B = g.B + dy; T = g.T + dy;
      // Snap the centre of the window.
      const cx = snap((L + R) / 2), cy = snap((B + T) / 2);
      const w = R - L, hh = T - B;
      L = cx - w / 2; R = cx + w / 2; B = cy - hh / 2; T = cy + hh / 2;
    } else {
      if (edges.e) R = g.R + dx;
      if (edges.w) L = g.L + dx;
      if (edges.n) T = g.T + dy;
      if (edges.s) B = g.B + dy;
      // Snap the size itself (grid), then keep the edge opposite the handle fixed.
      if (edges.e || edges.w) {
        const w = Math.max(MIN_SIZE, snap(R - L));
        if (edges.w && !edges.e) L = R - w; else R = L + w;
      }
      if (edges.n || edges.s) {
        const h = Math.max(MIN_SIZE, snap(T - B));
        if (edges.s && !edges.n) B = T - h; else T = B + h;
      }
    }
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const width = r3(R - L), height = r3(T - B), cx = r3((L + R) / 2), cy = r3((B + T) / 2);
    const n = find(g.id);
    if (!n) return;
    if (g.type === "Window") {
      setProp(n.props, "options.pos", [cx, cy]);
      setProp(n.props, "options.size", [width, height]);
    } else {
      setProp(n.props, "size", [width, height]);
    }
    render();
  }

  function endGizmo() {
    if (!gizmo) return;
    const g = gizmo;
    gizmo = null;
    fieldEditing = false;
    swallowClick = true;
    // The live changes are already applied: record one undo step from before the drag.
    if (JSON.stringify(project) !== g.before) {
      history.record(g.before, null);
      save();
    }
    render();
  }

  function bindGizmo() {
    document.querySelectorAll("#gizmo .gz-h, #gizmo .gz-move").forEach((h) => {
      h.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        startGizmo(e, h.dataset.h);
      });
    });
  }

  // ---- touch (mobile) ------------------------------------------------
  // Tap = left click, long press = right click, slide = drag / gizmo.
  // In edit mode a touch is turned into the mouse events the editor already
  // handles. In preview mode nothing is intercepted, so buttons and sliders
  // keep their native behaviour; a long press still arms a right press, so
  // long press + tap with another finger leaves the preview (the chord).
  const LONG_PRESS_MS = 500;
  const TOUCH_MOVE_PX = 10;
  const TOUCH_UI = "#ctxMenu, #toolbar, #inspector, #addDlg, #codeDlg, #pageDrop, #dlDrop, #settingsDlg";
  let touch = null;                 // the finger being tracked
  let pinch = null;                 // two-finger zoom of the screen (edit mode)
  let twoFingerExitUntil = 0;       // after a two-finger exit, the lifting fingers must not click
  let chordTouch = null;            // identifier of the second finger used for the chord
  let syntheticContext = false;     // the contextmenu we fire ourselves

  function fire(type, target, x, y, button) {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: button || 0 });
    (target || document).dispatchEvent(ev);
    return ev;
  }

  function touchOf(list, id) {
    for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }

  function longPress() {
    if (!touch || touch.moved) return;
    touch.longFired = true;
    const { x, y, target } = touch;
    if (touch.intercept) fire("mouseup", document, x, y, 0);  // cancels a pending drag
    fire("mousedown", target, x, y, 2);                       // right button held until the finger lifts
    syntheticContext = true;
    fire("contextmenu", target, x, y, 2);
    syntheticContext = false;
    swallowClick = true;                                      // the lift must not click
  }

  function bindTouch() {
    window.addEventListener("touchstart", (e) => {
      // Two fingers down together leave the preview.
      if (e.touches.length >= 2 && mode === "preview") {
        e.preventDefault();
        if (touch) { clearTimeout(touch.timer); touch = null; }
        chordTouch = null;
        twoFingerExitUntil = Date.now() + 350;
        setMode("edit");
        return;
      }
      // Two fingers on the screen (edit mode) zoom it; the gesture replaces any single-finger one.
      if (mode === "edit" && e.touches.length === 2 && e.target.closest && e.target.closest("#screen")) {
        if (touch) { clearTimeout(touch.timer); if (touch.intercept) fire("mouseup", document, touch.x, touch.y, 0); touch = null; }
        chordTouch = null;
        swallowClick = true;
        const a = e.touches[0], b = e.touches[1];
        pinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
          c0x: (a.clientX + b.clientX) / 2, c0y: (a.clientY + b.clientY) / 2, z0: view.z, tx0: view.tx, ty0: view.ty };
        e.preventDefault();
        return;
      }
      if (pinch) { e.preventDefault(); return; }
      // A tap on an item of the open menu is a click on that item (never a chord).
      // (the browser sends no click for it while the first finger is down, so the item is clicked here).
      if (menuOpen && e.target && e.target.closest && e.target.closest("#ctxMenu")) {
        const item = e.target.closest(".ctx-item");
        if (item) {
          e.preventDefault();
          swallowClick = false;   // the long press armed it: this click is wanted
          if (!item.disabled) item.click();
        }
        return;
      }
      if (touch) {
        // Long press + tap with a second finger = chord (left pressed while right is held).
        if (touch.longFired && chordTouch === null) {
          const c = e.changedTouches[0];
          chordTouch = c.identifier;
          fire("mousedown", c.target || touch.target, c.clientX, c.clientY, 0);
        }
        return;                                                 // no other gesture while one finger is down
      }
      if (e.touches.length > 1) return;
      const t = e.changedTouches[0];
      // The sidebar is see-through (its empty parts do not catch the pointer): a touch there scrolls
      // its form when dragged, and a tap acts on the element beneath it.
      const insp = $("inspector");
      const ir = insp.getBoundingClientRect();
      if (mode === "edit" && !insp.classList.contains("hidden") &&
          t.clientX >= ir.left && t.clientX <= ir.right && t.clientY >= ir.top && t.clientY <= ir.bottom &&
          !(e.target.closest && e.target.closest("input, textarea, select, button, label, .color-row, #inspResize"))) {
        const body = $("inspBody").getBoundingClientRect();
        const scrollable = t.clientX >= body.left && t.clientX <= body.right && t.clientY >= body.top && t.clientY <= body.bottom;
        const under = document.elementFromPoint(t.clientX, t.clientY);
        touch = { id: t.identifier, x: t.clientX, y: t.clientY, moved: false, longFired: false, panel: true,
          scrollable, top0: scrollable ? $("inspBody").scrollTop : 0, target: under && !insp.contains(under) ? under : document.body, intercept: false, timer: null };
        return;
      }
      const target = e.target;
      if (!target || !target.closest || target.closest(TOUCH_UI)) return;
      if (!target.closest("#screen, #gizmo")) return;
      const intercept = mode === "edit";
      touch = { id: t.identifier, x: t.clientX, y: t.clientY, moved: false, longFired: false, target, intercept, timer: null };
      if (intercept) {
        e.preventDefault();
        fire("mousedown", target, t.clientX, t.clientY, 0);
      }
      touch.timer = setTimeout(longPress, LONG_PRESS_MS);
    }, { capture: true, passive: false });

    window.addEventListener("touchmove", (e) => {
      if (pinch) {
        e.preventDefault();
        if (e.touches.length < 2) return;
        const a = e.touches[0], b = e.touches[1];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
        const cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2;
        const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinch.z0 * d / pinch.d0));
        const k = nz / pinch.z0;
        // The point under the middle of the fingers stays there while they move and spread.
        view = { z: nz, tx: cx - (pinch.c0x - pinch.tx0) * k, ty: cy - (pinch.c0y - pinch.ty0) * k };
        applyView();
        return;
      }
      if (!touch) return;
      const t = touchOf(e.changedTouches, touch.id);
      if (!t) return;
      if (!touch.moved && Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > TOUCH_MOVE_PX) {
        touch.moved = true;
        clearTimeout(touch.timer);
      }
      if (touch.panel) {
        if (touch.moved) {
          e.preventDefault();
          if (touch.scrollable) $("inspBody").scrollTop = touch.top0 - (t.clientY - touch.y);
        }
        return;
      }
      if (touch.intercept) {
        e.preventDefault();
        if (touch.moved && !touch.longFired) fire("mousemove", document, t.clientX, t.clientY, 0);
      }
    }, { capture: true, passive: false });

    window.addEventListener("click", (e) => {
      if (Date.now() < twoFingerExitUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    const endTouch = (e, cancelled) => {
      if (pinch && e.touches.length < 2) {
        pinch = null;
        setTimeout(() => { swallowClick = false; }, 0);
        return;
      }
      if (Date.now() < twoFingerExitUntil) e.preventDefault();
      if (chordTouch !== null) {
        const c = touchOf(e.changedTouches, chordTouch);
        if (c) {
          chordTouch = null;
          fire("mouseup", document, c.clientX, c.clientY, 0);
        }
      }
      if (!touch) return;
      const t = touchOf(e.changedTouches, touch.id);
      if (!t) return;
      const s = touch;
      touch = null;
      chordTouch = null;
      clearTimeout(s.timer);
      if (s.intercept || s.panel) e.preventDefault();
      if (s.panel) {
        // A tap on the see-through sidebar: same events as a tap on the element beneath it.
        if (!s.moved && !cancelled) {
          fire("mousedown", s.target, t.clientX, t.clientY, 0);
          fire("mouseup", document, t.clientX, t.clientY, 0);
          fire("click", s.target, t.clientX, t.clientY, 0);
        }
        return;
      }
      if (s.longFired) {
        fire("mouseup", document, t.clientX, t.clientY, 2);  // release the right button
        setTimeout(() => { swallowClick = false; }, 0);
        return;
      }
      if (s.intercept) {
        fire("mouseup", document, t.clientX, t.clientY, 0);  // ends a drag or a click
        if (!s.moved && !cancelled) fire("click", s.target, t.clientX, t.clientY, 0);
      }
    };
    window.addEventListener("touchend", (e) => endTouch(e, false), { capture: true, passive: false });
    window.addEventListener("touchcancel", (e) => endTouch(e, true), { capture: true, passive: false });
  }

  // ---- toast ------------------------------------------------------
  let toastTimer = null;
  function toast(msg, isErr) {
    const t = $("toast");
    t.textContent = msg;
    t.className = isErr ? "err" : "";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), 2800);
  }

  // ---- files ------------------------------------------------------
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  function safeName() {
    return (project.name || "bloxd-ui").replace(/[^A-Za-z0-9_-]+/g, "-").toLowerCase() || "bloxd-ui";
  }

  // The library files are served next to the editor (lib/), so they are downloaded as-is.
  function downloadFile(kind) {
    if (kind === "json") {
      download(safeName() + ".json", JSON.stringify(project, null, 2), "application/json");
      return toast(T("Projet téléchargé"));
    }
    if (kind === "js") {
      download(safeName() + ".js", CG.generate(project), "text/javascript");
      return toast(T("Script téléchargé"));
    }
  }

  // The library files of the project's engine (uiLib-1.2.1.js, or imgui.js and imguitree.js), served from lib/.
  function downloadLib(src, name) {
    const a = document.createElement("a");
    a.href = src;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(name + T(" téléchargé"));
  }
  function renderDownloadLibs() {
    const box = $("dlBar");
    box.querySelectorAll("[data-dl=\"lib\"]").forEach((b) => b.remove());
    CG.libraryFiles(project).forEach((f) => {
      const b = document.createElement("button");
      b.className = "page-chip";
      b.setAttribute("role", "menuitem");
      b.dataset.dl = "lib";
      b.dataset.src = f.src;
      b.dataset.name = f.name;
      b.textContent = f.name;
      box.appendChild(b);
    });
  }

  function bindDownloadDrop() {
    $("btnDownload").onclick = () => {
      renderDownloadLibs();
      $("dlDrop").classList.toggle("open");
    };
    $("dlBar").addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest("[data-dl]");
      if (!b) return;
      $("dlDrop").classList.remove("open");
      if (b.dataset.dl === "lib") downloadLib(b.dataset.src, b.dataset.name);
      else downloadFile(b.dataset.dl);
    });
    // Any press elsewhere (left or right button) closes the list.
    window.addEventListener("mousedown", (e) => {
      if (!(e.target.closest && e.target.closest("#dlDrop"))) $("dlDrop").classList.remove("open");
    }, true);
  }

  function newProjectAction() {
    if (countNodes(project.root) > 2 && !window.confirm(T("Créer un nouveau projet ? Le projet actuel restera annulable avec Ctrl+Z."))) return;
    commit(() => { project = newProject(); pageId = null; selectedId = null; inspectorOpen = false; PV.reset(); });
    ensurePage();
  }

  function openJsonAction() { $("fileOpen").click(); }

  function onFileChosen(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    file.text().then((txt) => {
      const next = P.normalize(JSON.parse(txt));
      commit(() => {
        project = next;
        pageId = null;
        selectedId = null;
        inspectorOpen = false;
        PV.reset();
      });
      toast(T("Projet ouvert : ") + file.name);
    }).catch((err) => toast(T("Fichier invalide : ") + err.message, true));
  }

  function openCode() {
    $("codeOut").textContent = CG.generate(project);
    $("codeDlg").classList.remove("hidden");
  }
  function closeCode() { releaseFocus($("codeDlg")); $("codeDlg").classList.add("hidden"); }

  function copyCode() {
    const text = CG.generate(project);
    const done = () => toast(T("Code copié"));
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = el("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { toast(T("Copie impossible"), true); }
    ta.remove();
  }

  // ---- pointer & keyboard ----------------------------------------
  // Right + left pressed together (a "chord") leaves Preview.
  const held = { 0: false, 2: false };
  let chordFired = false;

  function onChord() {
    if (chordFired) return;
    chordFired = true;
    suppressCtx = true;
    setTimeout(() => { suppressCtx = false; }, 400);
    closeMenu();
    if (mode === "preview") setMode("edit");
  }

  function nodeIdAt(target) {
    const t = target && target.closest ? target.closest("[data-node-id]") : null;
    return t && $("screen").contains(t) ? t.getAttribute("data-node-id") : null;
  }

  // Right button: a press that slides pans the view (no menu); a press without slide opens the menu.
  let rightPan = null;      // { x, y, tx, ty, moved } of the current right press
  let pendingCtx = null;    // contextmenu fired on the press (macOS, Linux): the menu opens on release if no slide
  const PAN_SLOP = 5;       // px before a press counts as a slide

  function openContextAt(clientX, clientY, target) {
    const id = nodeIdAt(target);
    menuAnchor = id;
    menuDrop = insertionAt(clientX, clientY);
    if (id) selectedId = id;
    openMenu(clientX, clientY);
    render();
  }

  function moveRightPan(e) {
    if (!rightPan || !held[2]) return;
    const dx = e.clientX - rightPan.x, dy = e.clientY - rightPan.y;
    if (!rightPan.moved && Math.hypot(dx, dy) < PAN_SLOP) return;
    rightPan.moved = true;
    view = { z: view.z, tx: rightPan.tx + dx, ty: rightPan.ty + dy };
    applyView();
  }

  function bindEvents() {
    window.addEventListener("mousedown", (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      // The canvas cancels mousedown (so focus never moves): leave a focused field here.
      const af = document.activeElement;
      if (af && /INPUT|TEXTAREA|SELECT/.test(af.tagName) && !af.contains(e.target)) af.blur();
      const other = e.button === 0 ? 2 : 0;
      const chord = held[other];
      held[e.button] = true;
      if (e.button === 2) rightPan = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
      // A press on the open menu is a click on its item, not a chord (the held right button is the long press).
      const onMenu = !!(e.target.closest && e.target.closest("#ctxMenu"));
      if (chord && !onMenu) onChord();
      // Any click outside the open menu closes it (a left click is swallowed).
      // A left press outside the open menu only closes it: it then acts as a normal press
      // (selection or drag). A right press outside closes it and does nothing else.
      if (menuOpen && !(e.target.closest && e.target.closest("#ctxMenu"))) {
        closeMenu();
        if (e.button === 2) { closedByPress = true; setTimeout(() => { closedByPress = false; }, 400); return; }
      }
      if (e.button === 0 && mode === "edit") startDrag(e);
    }, true);

    window.addEventListener("mousemove", (e) => { moveDrag(e); moveGizmo(e); moveRightPan(e); });

    window.addEventListener("mouseup", (e) => {
      if (e.button === 0 || e.button === 2) held[e.button] = false;
      if (!held[0] && !held[2]) chordFired = false;
      if (e.button === 0) { endDrag(); endGizmo(); }
      if (e.button === 2) {
        // A right press that did not slide opens the menu (when the browser fired its contextmenu on the press).
        if (pendingCtx) {
          const c = pendingCtx;
          pendingCtx = null;
          if (!(rightPan && rightPan.moved) && !closedByPress) openContextAt(c.x, c.y, c.target);
        }
        // The contextmenu of a press comes right after its release (Windows): keep the slide state until then.
        setTimeout(() => { rightPan = null; }, 400);
      }
      // A click event follows its mouseup in the same task: reset right after it.
      if (swallowClick) setTimeout(() => { swallowClick = false; }, 0);
    }, true);

    window.addEventListener("click", (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    window.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // Native contextmenu fired by the browser during a touch: the synthetic one replaces it.
      if (!syntheticContext && touch) return;
      if (suppressCtx) { suppressCtx = false; return; }
      // A slide with the right button pans the view: no menu.
      if (!syntheticContext && rightPan && rightPan.moved) return;
      if (mode !== "edit") return;
      // A right click on an open menu closes it (the press already did, or we do it here).
      if (closedByPress) { closedByPress = false; return; }
      if (menuOpen) { closeMenu(); return; }
      // Fired on the press (not the release): wait for the release, the menu opens only if there is no slide.
      if (!syntheticContext && held[2]) { pendingCtx = { x: e.clientX, y: e.clientY, target: e.target }; return; }
      openContextAt(e.clientX, e.clientY, e.target);
    });

    $("undo").onclick = undo;
    $("redo").onclick = redo;
    $("btnNew").onclick = newProjectAction;
    $("btnOpen").onclick = openJsonAction;
    $("fileOpen").onchange = onFileChosen;
    $("btnCode").onclick = openCode;
    $("codeClose").onclick = closeCode;
    $("btnCopy").onclick = copyCode;
    bindDownloadDrop();
    bindSettings();
    $("addClose").onclick = closeAdd;
    $("addSearch").oninput = (e) => renderAddList(e.target.value);
    $("addDlg").addEventListener("mousedown", (e) => { if (e.target.id === "addDlg") closeAdd(); });
    $("codeDlg").addEventListener("mousedown", (e) => { if (e.target.id === "codeDlg") closeCode(); });

    window.addEventListener("keydown", (e) => {
      // Typing = a text field has the focus (checkboxes, colours, buttons and selects do not block shortcuts).
      const af = document.activeElement;
      const typing = !!af && (af.tagName === "TEXTAREA" || (af.tagName === "INPUT" && /^(text|number|search|email|url|password|tel|)$/.test(af.type)));
      if (e.key === "Escape") {
        if (!$("settingsDlg").classList.contains("hidden")) return closeSettings();
        if (!$("addDlg").classList.contains("hidden")) return closeAdd();
        if (!$("codeDlg").classList.contains("hidden")) return closeCode();
        if (menuOpen) return closeMenu();
        if (mode === "preview") return setMode("edit");
        if (document.activeElement && document.activeElement.blur && typing) document.activeElement.blur();
        return onSelect(null);
      }
      const mod = e.ctrlKey || e.metaKey;
      if (typing || mode !== "edit") return;
      if (mod && !e.shiftKey && (e.key === "z" || e.key === "Z")) { e.preventDefault(); return undo(); }
      if (mod && (e.key === "y" || e.key === "Y" || (e.shiftKey && (e.key === "z" || e.key === "Z")))) { e.preventDefault(); return redo(); }
      if (mod && (e.key === "c" || e.key === "C") && selectedNode()) { e.preventDefault(); return copySelected(); }
      if (mod && (e.key === "v" || e.key === "V") && clipboard) { e.preventDefault(); return pasteHere(); }
      if (mod && (e.key === "d" || e.key === "D") && selectedNode()) { e.preventDefault(); return duplicateSelected(); }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNode()) { e.preventDefault(); return deleteSelected(); }
    });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(render, 80);
    });
  }

  // ---- settings (gear, top-left): language -----------------------
  function showSettingsTab(name) {
    document.querySelectorAll("[data-set-tab]").forEach((t) => t.classList.toggle("on", t.dataset.setTab === name));
    document.querySelectorAll("[data-set-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.setPane !== name));
    if (name === "docs") renderDocs();
  }
  // The element reference is written from the widget registry, so it is built again when the language changes.
  function renderDocs() {
    if (window.BUI_DOCS) window.BUI_DOCS.render($("docsElements"));
  }
  function syncGridButtons() {
    document.querySelectorAll("#gridSeg [data-grid]").forEach((b) => b.classList.toggle("on", +b.dataset.grid === viewOpts.grid));
  }
  function openSettings() { syncLangButtons(); syncEngineButtons(); buildThemeList(); buildPalettes(); showSettingsTab("general"); $("settingsDlg").classList.remove("hidden"); }
  function closeSettings() { releaseFocus($("settingsDlg")); $("settingsDlg").classList.add("hidden"); }
  // The interface engine of the project (uiLib by default). Changing it starts a new project after a reload.
  const KEY_ENGINE_BACKUP = "bui_project_before_engine";
  function syncEngineButtons() {
    const cur = project.gui.engine === "imgui" ? "imgui" : "uilib";
    document.querySelectorAll("#engineSeg [data-engine]").forEach((b) => b.classList.toggle("on", b.dataset.engine === cur));
  }
  function setEngine(next) {
    const cur = project.gui.engine === "imgui" ? "imgui" : "uilib";
    if (next === cur) return;
    if (!window.confirm(T("Changer de moteur recharge l'éditeur et commence un nouveau projet. Votre projet actuel est gardé en sauvegarde. Continuer ?"))) { syncEngineButtons(); return; }
    try {
      localStorage.setItem(KEY_ENGINE_BACKUP, JSON.stringify(project));
      const fresh = newProject();
      fresh.gui.engine = next;
      const str = JSON.stringify(fresh);
      localStorage.setItem(KEY, str);
      localStorage.setItem(KEY_BACKUP, str);
    } catch (e) { toast(T("Sauvegarde automatique impossible (stockage plein)"), true); return; }
    window.location.reload();
  }
  function syncLangButtons() {
    const cur = window.BUI_I18N.getLanguage();
    document.querySelectorAll("#langSeg [data-lang]").forEach((b) => b.classList.toggle("on", b.dataset.lang === cur));
  }
  function bindSettings() {
    $("btnSettings").onclick = openSettings;
    $("settingsClose").onclick = closeSettings;
    $("themeReset").onclick = resetTheme;
    // Sidebar: one pane per section (General, Colours...). New sections only need a tab and a pane.
    document.querySelectorAll("[data-set-tab]").forEach((t) => {
      t.onclick = () => showSettingsTab(t.dataset.setTab);
    });
    const box = $("optBorders");
    box.checked = !!viewOpts.borders;
    box.onchange = () => { viewOpts.borders = box.checked; saveViewOpts(); updateSceneHelpers(); };
    syncGridButtons();
    $("palSave").onclick = saveCustomPalette;
    document.querySelectorAll("#gridSeg [data-grid]").forEach((b) => {
      b.onclick = () => { viewOpts.grid = +b.dataset.grid; saveViewOpts(); syncGridButtons(); updateSceneHelpers(); };
    });
    $("settingsDlg").addEventListener("mousedown", (e) => { if (e.target.id === "settingsDlg") closeSettings(); });
    document.querySelectorAll("#engineSeg [data-engine]").forEach((b) => {
      b.onclick = () => setEngine(b.dataset.engine);
    });
    syncEngineButtons();
    document.querySelectorAll("#langSeg [data-lang]").forEach((b) => {
      b.onclick = () => { window.BUI_I18N.setLanguage(b.dataset.lang); syncLangButtons(); };
    });
    window.BUI_I18N.onChange(refreshLanguage);
  }
  // Static text is translated by BUI_I18N.apply; the dynamic parts are rebuilt here.
  function refreshLanguage() {
    closeMenu();
    if (!document.querySelector('[data-set-pane="docs"]').classList.contains("hidden")) renderDocs();
    inspShownId = null;
    render();
    if (!$("addDlg").classList.contains("hidden")) renderAddList($("addSearch").value);
    $("inspResize").title = T("Glisser pour redimensionner ; vers la droite pour masquer");
    $("inspector").setAttribute("aria-label", T("Propriétés"));
    $("pageBtn").title = T("Menus : cliquer pour voir les autres");
  }

  // ---- boot -------------------------------------------------------
  function boot() {
    project = loadProject();
    ensurePage();
    window.BUI_I18N.apply(document.body);
    bindEvents();
    bindTouch();
    bindPageDrop();
    bindSideResize();
    loadSide();
    bindGizmo();
    bindZoom();
    refreshLanguage();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.BUI_APP = { getProject: () => project, setMode, render };
})();
