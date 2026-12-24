/* Bloxd UI Editor — Canvas view.
 * ImGui lays out widgets in flow, so the only elements with a real position are
 * top-level Windows: options.pos (centre, origin at screen centre, y up) and
 * options.size (world units). This view edits exactly those values.
 *
 * Controller API (returned by create):
 *   render(project, selectedId, readOnly)   redraw from the model
 *   nudge(dx, dy)                           keyboard move of the selected window
 *   destroy()
 * Host callbacks (opts):
 *   onSelect(id)                 user clicked a window
 *   beginEdit()                  start of a geometry change (snapshot for undo)
 *   setGeom(id, {pos, size})     live update of one window (no history yet)
 *   endEdit(coalesceKey)         end of change; key merges repeated nudges
 *   onDrop(type, parentId|null, pos)   palette item dropped on canvas
 *   onAlign(...) handled via beginEdit/setGeom/endEdit by the controller itself
 */
(function () {
  "use strict";
  const BASE_PX = 160;          // pixels per world unit at zoom 1
  const DEFAULT_SIZE = [2.42, 1.8];
  const SNAP_STEPS = [0.01, 0.05, 0.1, 0.25, 0.5];
  const GUIDE_PX = 6;           // alignment snap distance in pixels
  const MIN_SIZE = 0.2;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const fmt = (v) => (Math.round(v * 100) / 100).toFixed(2);
  const snapTo = (v, step) => Math.round(v / step) * step;

  function geomOf(node) {
    const o = (node.props && node.props.options) || {};
    const pos = Array.isArray(o.pos) && o.pos.length === 2 ? o.pos.slice() : [0, 0];
    const size = Array.isArray(o.size) && o.size.length === 2 ? o.size.slice() : DEFAULT_SIZE.slice();
    return { pos, size };
  }

  function create(mount, opts) {
    opts = opts || {};
    const st = {
      zoom: 1,
      panX: 0,
      panY: 0,
      grid: true,
      snapStep: 0.1,
      project: null,
      selectedId: null,
      readOnly: false,
      guides: [],
    };

    // ---- DOM skeleton -------------------------------------------------
    mount.innerHTML = "";
    mount.classList.add("cv");
    const bar = el("div", "cv-bar");
    const btnOut = el("button", "btn sm", "−");
    const btnIn = el("button", "btn sm", "+");
    const zoomLbl = el("span", "cv-zoom", "100 %");
    const btnFit = el("button", "btn sm", "Ajuster");
    const btnCenter = el("button", "btn sm", "⊕ Origine");
    const gridBtn = el("button", "btn sm", "▦ Grille");
    gridBtn.classList.add("on");
    const stepSel = el("select", "cv-step");
    SNAP_STEPS.forEach((s) => {
      const o = el("option", null, "Pas " + s);
      o.value = String(s);
      if (s === st.snapStep) o.selected = true;
      stepSel.appendChild(o);
    });
    const alignH = el("button", "btn sm", "⇆ Centre X");
    const alignV = el("button", "btn sm", "⇅ Centre Y");
    alignH.title = "Centrer la fenêtre sélectionnée horizontalement (x = 0)";
    alignV.title = "Centrer la fenêtre sélectionnée verticalement (y = 0)";
    const info = el("span", "cv-info");
    [btnOut, zoomLbl, btnIn, btnFit, btnCenter, gridBtn, stepSel, alignH, alignV].forEach((n) => bar.appendChild(n));
    bar.appendChild(info);

    const view = el("div", "cv-view");
    const gridCanvas = el("canvas", "cv-grid");
    const world = el("div", "cv-world");
    const guideLayer = el("div", "cv-guides");
    const readout = el("div", "cv-readout");
    const empty = el("div", "cv-empty", "Aucune fenêtre. Ajoutez une Fenêtre depuis la palette ou déposez-la ici.");
    const hint = el("div", "cv-hint",
      "Glisser : déplacer · coin : redimensionner · flèches : déplacer (Maj ×10, Alt précis) · molette : zoom · fond : panoramique");
    view.append(gridCanvas, world, guideLayer, readout, empty, hint);
    mount.append(bar, view);

    // 2D context can be missing (old browsers, disabled canvas): the grid is then skipped.
    const gctx = gridCanvas.getContext ? gridCanvas.getContext("2d") : null;

    // ---- coordinate helpers -------------------------------------------
    const K = () => BASE_PX * st.zoom;
    const cx = () => view.clientWidth / 2 + st.panX;
    const cy = () => view.clientHeight / 2 + st.panY;
    const sx = (x) => cx() + x * K();
    const sy = (y) => cy() - y * K();
    const wx = (px) => (px - cx()) / K();
    const wy = (py) => (cy() - py) / K();
    const relPoint = (e) => {
      const r = view.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    function topWindows() {
      if (!st.project) return [];
      return st.project.root.children.filter((n) => n.type === "Window" && !n.hidden);
    }

    // ---- drawing ----------------------------------------------------------
    function gridStepPx() {
      let step = st.snapStep;
      while (step * K() < 8) step *= 2;
      while (step * K() > 160) step /= 2;
      return step;
    }

    function drawGrid() {
      if (!gctx) return;
      const W = view.clientWidth, H = view.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      gridCanvas.width = Math.max(1, Math.floor(W * dpr));
      gridCanvas.height = Math.max(1, Math.floor(H * dpr));
      gridCanvas.style.width = W + "px";
      gridCanvas.style.height = H + "px";
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gctx.clearRect(0, 0, W, H);
      if (!st.grid) return;
      const step = gridStepPx() ;
      const px = step * K();
      const x0 = cx(), y0 = cy();
      const startX = x0 - Math.ceil(x0 / px) * px;
      const startY = y0 - Math.ceil(y0 / px) * px;
      const major = 5;
      gctx.lineWidth = 1;
      for (let x = startX; x <= W; x += px) {
        const worldIndex = Math.round((x - x0) / px);
        gctx.strokeStyle = worldIndex === 0 ? "rgba(120,170,255,.55)" : (worldIndex % major === 0 ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.05)");
        gctx.beginPath(); gctx.moveTo(Math.round(x) + 0.5, 0); gctx.lineTo(Math.round(x) + 0.5, H); gctx.stroke();
      }
      for (let y = startY; y <= H; y += px) {
        const worldIndex = Math.round((y0 - y) / px);
        gctx.strokeStyle = worldIndex === 0 ? "rgba(120,170,255,.55)" : (worldIndex % major === 0 ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.05)");
        gctx.beginPath(); gctx.moveTo(0, Math.round(y) + 0.5); gctx.lineTo(W, Math.round(y) + 0.5); gctx.stroke();
      }
    }

    function drawWindows() {
      world.innerHTML = "";
      const wins = topWindows();
      empty.style.display = wins.length ? "none" : "block";
      wins.forEach((node) => {
        const g = geomOf(node);
        const w = g.size[0], h = g.size[1];
        const box = el("div", "cv-win");
        box.setAttribute("data-node-id", node.id);
        if (node.id === st.selectedId) box.classList.add("sel");
        if (node.locked) box.classList.add("locked");
        box.style.left = sx(g.pos[0] - w / 2) + "px";
        box.style.top = sy(g.pos[1] + h / 2) + "px";
        box.style.width = w * K() + "px";
        box.style.height = h * K() + "px";
        const shown = node.name || (node.props.title != null && node.props.title !== "" ? String(node.props.title) : "Fenêtre");
        const title = el("div", "cv-win-title", shown + (node.locked ? " 🔒" : ""));
        const dims = el("div", "cv-win-dims", fmt(w) + " × " + fmt(h));
        box.append(title, dims);
        if (!st.readOnly && node.id === st.selectedId && !node.locked) {
          box.appendChild(el("div", "cv-handle"));
        }
        world.appendChild(box);
      });
      // origin marker
      const o = el("div", "cv-origin-mark");
      o.style.left = sx(0) + "px";
      o.style.top = sy(0) + "px";
      world.appendChild(o);
    }

    function drawGuides() {
      guideLayer.innerHTML = "";
      st.guides.forEach((g) => {
        const line = el("div", "cv-guide " + (g.axis === "x" ? "v" : "h"));
        if (g.axis === "x") { line.style.left = sx(g.value) + "px"; }
        else { line.style.top = sy(g.value) + "px"; }
        guideLayer.appendChild(line);
      });
    }

    function updateInfo() {
      const node = st.project && findWin(st.selectedId);
      const zoomPct = Math.round(st.zoom * 100) + " %";
      zoomLbl.textContent = zoomPct;
      if (node) {
        const g = geomOf(node);
        info.textContent = "Position x " + fmt(g.pos[0]) + " · y " + fmt(g.pos[1]) + " — Taille " + fmt(g.size[0]) + " × " + fmt(g.size[1]);
      } else {
        info.textContent = "Grille " + st.snapStep + " unité(s)";
      }
      [alignH, alignV].forEach((b) => (b.disabled = st.readOnly || !node || node.locked));
      gridBtn.classList.toggle("on", st.grid);
    }

    function findWin(id) {
      return topWindows().find((n) => n.id === id) || null;
    }

    function redraw() {
      drawGrid();
      drawWindows();
      drawGuides();
      updateInfo();
      view.classList.toggle("ro", st.readOnly);
    }

    // ---- zoom / pan -------------------------------------------------------
    function zoomAt(factor, px, py) {
      const wxAt = wx(px), wyAt = wy(py);
      st.zoom = Math.min(4, Math.max(0.25, st.zoom * factor));
      // keep the world point under the pointer fixed
      st.panX = px - view.clientWidth / 2 - wxAt * K();
      st.panY = py - view.clientHeight / 2 + wyAt * K();
      redraw();
    }
    function fit() {
      const wins = topWindows();
      if (!wins.length) { st.zoom = 1; st.panX = 0; st.panY = 0; redraw(); return; }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      wins.forEach((n) => {
        const g = geomOf(n);
        x0 = Math.min(x0, g.pos[0] - g.size[0] / 2); x1 = Math.max(x1, g.pos[0] + g.size[0] / 2);
        y0 = Math.min(y0, g.pos[1] - g.size[1] / 2); y1 = Math.max(y1, g.pos[1] + g.size[1] / 2);
      });
      const bw = Math.max(0.5, x1 - x0), bh = Math.max(0.5, y1 - y0);
      const zx = (view.clientWidth * 0.85) / (bw * BASE_PX);
      const zy = (view.clientHeight * 0.85) / (bh * BASE_PX);
      st.zoom = Math.min(4, Math.max(0.25, Math.min(zx, zy)));
      const bcx = (x0 + x1) / 2, bcy = (y0 + y1) / 2;
      st.panX = -bcx * K();
      st.panY = bcy * K();
      redraw();
    }

    // ---- snapping & guides -----------------------------------------------
    // Candidate lines of the moving box vs. other windows and the origin.
    function computeGuides(movingId, pos, size, useGuides) {
      const out = { pos: pos.slice(), guides: [] };
      if (!useGuides) return out;
      const tol = GUIDE_PX / K();
      const others = topWindows().filter((n) => n.id !== movingId).map(geomOf);
      const refsX = [0], refsY = [0];
      others.forEach((g) => {
        refsX.push(g.pos[0] - g.size[0] / 2, g.pos[0], g.pos[0] + g.size[0] / 2);
        refsY.push(g.pos[1] - g.size[1] / 2, g.pos[1], g.pos[1] + g.size[1] / 2);
      });
      const mine = (axis, c) => [c - size[axis === 0 ? 0 : 1] / 2, c, c + size[axis === 0 ? 0 : 1] / 2];
      // X axis
      let bestX = null;
      mine(0, pos[0]).forEach((m) => refsX.forEach((r) => {
        const d = r - m;
        if (Math.abs(d) <= tol && (bestX === null || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, value: r };
      }));
      if (bestX) { out.pos[0] += bestX.d; out.guides.push({ axis: "x", value: bestX.value }); }
      // Y axis
      let bestY = null;
      mine(1, pos[1]).forEach((m) => refsY.forEach((r) => {
        const d = r - m;
        if (Math.abs(d) <= tol && (bestY === null || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, value: r };
      }));
      if (bestY) { out.pos[1] += bestY.d; out.guides.push({ axis: "y", value: bestY.value }); }
      return out;
    }

    // ---- pointer interaction ---------------------------------------------
    let drag = null;

    world.addEventListener("pointerdown", (e) => {
      if (st.readOnly) return;
      const handle = e.target.classList && e.target.classList.contains("cv-handle");
      const box = e.target.closest && e.target.closest(".cv-win");
      if (!box) return;
      const id = box.getAttribute("data-node-id");
      const node = findWin(id);
      if (!node) return;
      e.stopPropagation();
      e.preventDefault();
      if (opts.onSelect && id !== st.selectedId) opts.onSelect(id);
      if (node.locked) return;
      const g = geomOf(node);
      drag = {
        kind: handle ? "resize" : "move",
        id, startX: e.clientX, startY: e.clientY,
        startPos: g.pos, startSize: g.size,
        moved: false,
      };
      view.setPointerCapture(e.pointerId);
      if (opts.beginEdit) opts.beginEdit();
    });

    view.addEventListener("pointerdown", (e) => {
      if (drag) return;
      // pan: drag on background or middle button
      if (e.target.closest && e.target.closest(".cv-win")) return;
      if (e.target.closest && e.target.closest(".cv-hint")) return;
      drag = { kind: "pan", startX: e.clientX, startY: e.clientY, panX: st.panX, panY: st.panY, moved: false };
      view.setPointerCapture(e.pointerId);
      view.classList.add("panning");
    });

    view.addEventListener("pointermove", (e) => {
      const p = relPoint(e);
      readout.textContent = "x " + fmt(wx(p.x)) + "  y " + fmt(wy(p.y));
      if (!drag) return;
      const dxPx = e.clientX - drag.startX, dyPx = e.clientY - drag.startY;
      if (drag.kind === "pan") {
        if (Math.abs(dxPx) + Math.abs(dyPx) > 3) drag.moved = true;
        st.panX = drag.panX + dxPx; st.panY = drag.panY + dyPx;
        redraw();
        return;
      }
      const useGuides = !e.altKey;
      const useSnap = st.grid && !e.altKey;
      const k = K();
      if (drag.kind === "move") {
        if (!drag.moved && Math.abs(dxPx) + Math.abs(dyPx) < 3) return;
        drag.moved = true;
        let pos = [drag.startPos[0] + dxPx / k, drag.startPos[1] - dyPx / k];
        const size = drag.startSize;
        const g = computeGuides(drag.id, pos, size, useGuides);
        pos = g.pos;
        st.guides = g.guides;
        if (useSnap) {
          if (!g.guides.some((x) => x.axis === "x")) pos[0] = snapTo(pos[0], st.snapStep);
          if (!g.guides.some((x) => x.axis === "y")) pos[1] = snapTo(pos[1], st.snapStep);
        }
        opts.setGeom && opts.setGeom(drag.id, { pos, size });
      } else if (drag.kind === "resize") {
        drag.moved = true;
        const tlX = drag.startPos[0] - drag.startSize[0] / 2;
        const tlY = drag.startPos[1] + drag.startSize[1] / 2;
        let w = Math.max(MIN_SIZE, drag.startSize[0] + dxPx / k);
        let h = Math.max(MIN_SIZE, drag.startSize[1] + dyPx / k);
        if (useSnap) {
          w = Math.max(MIN_SIZE, snapTo(w, st.snapStep));
          h = Math.max(MIN_SIZE, snapTo(h, st.snapStep));
        }
        const pos = [tlX + w / 2, tlY - h / 2];
        st.guides = [];
        opts.setGeom && opts.setGeom(drag.id, { pos, size: [w, h] });
        readout.textContent = "Taille " + fmt(w) + " × " + fmt(h);
      }
      redraw();
    });

    function endDrag() {
      if (!drag) return;
      const d = drag;
      drag = null;
      view.classList.remove("panning");
      st.guides = [];
      if (d.kind === "pan") {
        // a click on the background without moving clears the selection
        if (!d.moved && opts.onSelect) opts.onSelect(null);
      } else {
        // endEdit compares snapshots, so a plain click records nothing
        opts.endEdit && opts.endEdit(null);
      }
      redraw();
    }
    view.addEventListener("pointerup", endDrag);
    view.addEventListener("pointercancel", endDrag);

    view.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = relPoint(e);
      zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, p.x, p.y);
    }, { passive: false });

    // drop palette items: Window -> new top-level window; other widgets -> inside window under pointer
    view.addEventListener("dragover", (e) => { if (!st.readOnly) e.preventDefault(); });
    view.addEventListener("drop", (e) => {
      if (st.readOnly) return;
      e.preventDefault();
      const raw = e.dataTransfer.getData("text/plain") || "";
      if (raw.indexOf("widget:") !== 0 || !opts.onDrop) return;
      const type = raw.slice(7);
      const p = relPoint(e);
      const target = e.target.closest && e.target.closest(".cv-win");
      const parentId = target ? target.getAttribute("data-node-id") : null;
      let pos = [wx(p.x), wy(p.y)];
      if (st.grid) pos = [snapTo(pos[0], st.snapStep), snapTo(pos[1], st.snapStep)];
      opts.onDrop(type, parentId, pos);
    });

    // ---- toolbar ----------------------------------------------------------
    btnIn.addEventListener("click", () => zoomAt(1.25, view.clientWidth / 2, view.clientHeight / 2));
    btnOut.addEventListener("click", () => zoomAt(0.8, view.clientWidth / 2, view.clientHeight / 2));
    btnFit.addEventListener("click", fit);
    btnCenter.addEventListener("click", () => { st.zoom = 1; st.panX = 0; st.panY = 0; redraw(); });
    gridBtn.addEventListener("click", () => { st.grid = !st.grid; redraw(); });
    stepSel.addEventListener("change", () => { st.snapStep = Number(stepSel.value); redraw(); });
    zoomLbl.addEventListener("click", () => { st.zoom = 1; redraw(); });

    function centerSelected(axis) {
      const node = findWin(st.selectedId);
      if (!node || node.locked || st.readOnly) return;
      opts.beginEdit && opts.beginEdit();
      const g = geomOf(node);
      g.pos[axis] = 0;
      opts.setGeom && opts.setGeom(node.id, { pos: g.pos, size: g.size });
      opts.endEdit && opts.endEdit(null);
    }
    alignH.addEventListener("click", () => centerSelected(0));
    alignV.addEventListener("click", () => centerSelected(1));

    // ---- keyboard positioning ---------------------------------------------
    function nudge(dx, dy, precise) {
      const node = findWin(st.selectedId);
      if (!node || node.locked || st.readOnly) return false;
      const step = precise ? 0.01 : st.snapStep;
      const g = geomOf(node);
      const pos = [g.pos[0] + dx * step, g.pos[1] + dy * step];
      opts.beginEdit && opts.beginEdit();
      opts.setGeom && opts.setGeom(node.id, { pos, size: g.size });
      opts.endEdit && opts.endEdit("nudge:" + node.id);
      return true;
    }
    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    document.addEventListener("keydown", (e) => {
      const m = ARROWS[e.key];
      if (!m) return;
      if (mount.getClientRects().length === 0) return; // canvas tab not visible
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (!st.selectedId) return;
      e.preventDefault();
      nudge(m[0] * (e.shiftKey ? 10 : 1), m[1] * (e.shiftKey ? 10 : 1), e.altKey);
    });

    const ro = new ResizeObserver(() => redraw());
    ro.observe(view);

    return {
      render(project, selectedId, readOnly) {
        st.project = project;
        st.selectedId = selectedId;
        st.readOnly = !!readOnly;
        redraw();
      },
      nudge,
      fit,
      destroy() { ro.disconnect(); },
      _state: st,
    };
  }

  window.BUI_CANVAS = { create, geomOf, BASE_PX, SNAP_STEPS };
})();
