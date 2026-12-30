/* Bloxd UI Editor — uiLib layout.
 * Turns the editor's widget tree into flat uiLib primitives (ui.box, ui.text,
 * ui.input) placed in uiLib's pixel space: 1600 x 1000, origin at the top-left.
 * Runs in the browser and in Node (tests).
 *
 * Positions are computed once, when the script is generated. Values that change
 * in game (slider values, checkboxes, combo choices...) are kept in `data` and
 * emitted as JS expressions, so the page redraws them without re-layout.
 * Containers grow to contain their children: nothing is ever cut or scrolled.
 */
(function () {
  const { WIDGETS, getProp } = window.BUI_WIDGETS;
  // Texts of the generated script and its warnings follow the interface language (see i18n.js).
  const tr = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);

  const U = 200;                 // px per editor unit (one unit = 20% of the 1000 px screen height)
  const SCREEN = [1600, 1000];   // uiLib canvas
  const FONT = 22;
  const CHAR = 0.6;              // uiLib measures a text as length * size * 0.6
  const LINE = 30, FIELD_H = 34, PAD = 12, GAP = 8, TITLE_H = 40;
  const FIELD_W = 220, BTN_MIN = 120, LABEL_GAP = 10, BOX = 24;
  const MARGIN = 20;             // space kept between a window and the screen edge
  const STEP_W = 34, STEP_GAP = 6, BAR_H = 18, ROW_H = 30, SEP_H = 2;

  // Colours come from the project theme (gui.theme), see project.js: C is set on each layout.
  const DEFAULT_C = {
    win: "#0f1731", title: "#1b274a", panel: "#232a37",
    btn: "#1e69e3", btnHover: "#2f7cf0", field: "#001240", track: "#1f232c",
    fill: "#3481e4", sep: "#4a5160", off: "#3a3f4c",
    text: "#e6eefc", dim: "#8b94a7", sel: "#1e69e3",
  };
  let C = Object.assign({}, DEFAULT_C);
  // Colours of the element being laid out: its own textColor / bgColor, when set (see widgets.js).
  // text roles take textColor, box roles take bgColor; `sel` (selected state) keeps the theme.
  let OV = { text: "", bg: "", title: "", alpha: 1 };
  const TEXT_ROLE = { text: 1, dim: 1 };
  const BOX_ROLE = { win: 1, title: 1, panel: 1, btn: 1, btnHover: 1, field: 1, track: 1, off: 1, sep: 1, fill: 1 };
  function col(role) {
    if (TEXT_ROLE[role] && OV.text) return OV.text;
    // Opacity 0: the box has no fill (null = no colour; a button stays clickable).
    if (BOX_ROLE[role] && OV.alpha === 0) return null;
    if (BOX_ROLE[role] && OV.bg) return OV.bg;
    return C[role];
  }
  // Colour inside a Bloxd expression (a string in code): never null, so the theme colour is used then.
  function colJs(role) { return col(role) || C[role]; }
  function ownColours(n) {
    const ok = (v) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : "");
    const a = Number(val(n, "bgAlpha", 1));
    return { text: ok(val(n, "textColor", "")), bg: ok(val(n, "bgColor", "")), title: ok(val(n, "titleBgColor", "")), fill: ok(val(n, "fillColor", "")),
      alpha: isFinite(a) ? Math.max(0, Math.min(1, a)) : 1 };
  }
  const ARROWS = { up: "▲", down: "▼", left: "◀", right: "▶" };

  // ---- helpers -----------------------------------------------------
  function sanitizeName(raw) {
    if (!raw) return "";
    let s = String(raw).trim().replace(/[^A-Za-z0-9_]/g, "_");
    if (!s) return "";
    if (/^[0-9]/.test(s)) s = "_" + s;
    return s;
  }

  function visible(n) {
    return (n.children || []).filter((c) => !c.hidden);
  }

  // The chat command that opens a menu (without the slash). A project saved before the option: the first menu has /ui.
  function menuCommand(menu, index) {
    const p = menu.props || {};
    const c = p.command !== undefined ? String(p.command) : (index === 0 ? "ui" : "");
    return c.trim().replace(/^\//, "").trim();
  }
  function val(n, key, fallback) {
    const v = getProp(n.props || {}, key);
    if (v !== undefined) return v;
    const meta = WIDGETS[n.type];
    const d = meta ? getProp(meta.defaultProps || {}, key) : undefined;
    return d !== undefined ? d : fallback;
  }

  function hex(c) {
    if (typeof c === "string") return c;
    if (Array.isArray(c)) {
      return "#" + c.slice(0, 3)
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
        .join("");
    }
    return col("text");
  }

  const tw = (s, size) => String(s).length * (size || FONT) * CHAR;

  function wrap(s, maxW) {
    const per = Math.max(3, Math.floor(maxW / (FONT * CHAR)));
    const out = [];
    for (const para of String(s).split("\n")) {
      let line = "";
      for (let word of para.split(" ")) {
        // A word longer than a line is cut, so nothing runs off the screen.
        while (word.length > per) {
          if (line) { out.push(line); line = ""; }
          out.push(word.slice(0, per));
          word = word.slice(per);
        }
        if (line && (line + " " + word).length > per) { out.push(line); line = word; }
        else line = line ? line + " " + word : word;
      }
      out.push(line);
    }
    return out;
  }

  const sub = (ctx, patch) => Object.assign({}, ctx, patch);
  const andCond = (a, b) => (a ? "(" + a + ") && (" + b + ")" : b);

  // ---- live values (Widget Id) --------------------------------------------------------
  // A widget with a Widget Id can be changed by the code of the script, e.g. title.textColor = "red".
  // Its values live in data.__w.<id> (see codegen): a colour/text/visibility read there, else the design value.
  const LIVE_ID = /^[A-Za-z_][A-Za-z0-9_]*$/;
  // Names the generated script already uses, plus JavaScript keywords: they cannot be Widget Ids.
  const RESERVED_IDS = new Set(("ui data playerId uiLib dataOf appState resetWindows WINDOW_KEYS liveColor liveText liveNum " +
    "NAMED_COLORS first tick onPlayerJoin onPlayerLeave onPlayerClick onPlayerClickUp onPlayerChat playerCommand " +
    "break case catch class const continue default delete do else export extends finally for function if import in " +
    "instanceof new return super switch this throw try typeof var void while with yield let static enum await " +
    "implements package protected interface private public null true false undefined NaN Infinity Object Math JSON " +
    "String Number Boolean Array").split(" "));
  function liveId(n) {
    const id = n && n.props && n.props.widgetId;
    return typeof id === "string" && LIVE_ID.test(id) && !RESERVED_IDS.has(id) ? id : null;
  }
  function liveRef(n) { const id = liveId(n); return id ? "data.__w." + id : null; }
  // A colour, text or visibility of a widget: the live value when the code set it, else the design value.
  function liveColor(n, prop, base) {
    const r = liveRef(n);
    return r ? { js: "liveColor(" + r + "." + prop + ", " + JSON.stringify(base) + ")" } : base;
  }
  function liveText(n, text) {
    const r = liveRef(n);
    return r ? { js: "liveText(" + r + ".text, " + JSON.stringify(String(text)) + ")" } : text;
  }
  function liveVisible(n, ctx) {
    const r = liveRef(n);
    return r ? sub(ctx, { cond: andCond(ctx.cond, r + ".visible !== false") }) : ctx;
  }
  // Every Widget Id of the project (usable ones), and a warning for each unusable one.
  function collectLiveIds(root, warnings) {
    const ids = [];
    (function walk(n) {
      const raw = n && n.props && n.props.widgetId;
      if (typeof raw === "string" && raw.trim() !== "") {
        const id = liveId(n);
        if (id) { if (!ids.includes(id)) ids.push(id); }
        else warnings.push(tr("ID widget « ") + raw + tr(" » : lettres, chiffres et _ seulement, pas de mot réservé (ignoré)"));
      }
      (n.children || []).forEach(walk);
    })(root);
    return ids;
  }

  function put(ctx, item) {
    if (ctx.dry) return;
    if (ctx.cond) item.cond = ctx.cond;
    ctx.g.items.push(item);
  }
  const T = (ctx, text, x, y, o) => put(ctx, Object.assign({ t: "text", text, x, y, size: FONT, color: col("text") }, o));
  const B = (ctx, x, y, w, h, o) => put(ctx, Object.assign({ t: "box", x, y, w, h }, o));

  // Click behaviour of a widget: its action code, or a page to open. Nothing when disabled.
  function act(ctx, code, opens) {
    if (ctx.off) return {};
    const o = {};
    if (code && String(code).trim()) o.click = String(code).trim();
    if (opens) o.opens = String(opens);
    return o;
  }

  // Key of the value a widget shows in `data`: its state name, or an automatic one.
  function bind(ctx, n, init) {
    const key = n.props && n.props.state ? sanitizeName(n.props.state) : "_w" + sanitizeName(n.id);
    if (!ctx.g.state.has(key)) ctx.g.state.set(key, init);
    return key;
  }

  function warn(ctx, n, msg) {
    const label = (WIDGETS[n.type] && WIDGETS[n.type].label) || n.type;
    const s = label + " : " + msg;
    if (!ctx.g.warnings.includes(s)) ctx.g.warnings.push(s);
  }

  // Label written to the right of a field. Returns the width it takes.
  function sideLabel(ctx, label, x, y, h) {
    if (!label) return 0;
    T(ctx, label, x, y + h / 2, { color: ctx.off ? col("dim") : col("text") });
    return LABEL_GAP + tw(label);
  }

  // ---- containers --------------------------------------------------
  function stack(kids, x, y, avail, ctx, gap) {
    let cy = y, w = 0, any = false;
    for (const k of kids) {
      const s = layoutNode(k, x, cy, avail, ctx);
      if (s.w <= 0 && s.h <= 0) continue;
      cy += s.h + gap;
      w = Math.max(w, s.w);
      any = true;
    }
    return { w, h: any ? cy - y - gap : 0 };
  }

  function row(kids, x, y, avail, ctx, gap) {
    const probe = kids.map((k) => layoutNode(k, 0, 0, avail, sub(ctx, { dry: true })));
    const H = Math.max(0, ...probe.map((s) => s.h));
    let cx = x;
    kids.forEach((k, i) => {
      const s = layoutNode(k, cx, y + (H - probe[i].h) / 2, avail, ctx);
      cx += s.w + gap;
    });
    return { w: kids.length ? cx - x - gap : 0, h: H };
  }

  // A box that holds its children. Its size is at least `minW x minH` and grows to contain them.
  function panel(n, x, y, avail, ctx, o) {
    const kids = visible(n);
    const top = o.title ? TITLE_H : 0;
    const fixedW = o.minW > 0 ? o.minW : avail;
    const m = stack(kids, 0, 0, fixedW - 2 * PAD, sub(ctx, { dry: true }), GAP);
    const w = Math.max(fixedW, m.w + 2 * PAD);
    const h = Math.max(o.minH, top + m.h + 2 * PAD);
    B(ctx, x, y, w, h, { color: o.bg || col("panel") });
    if (o.title) {
      B(ctx, x, y, w, TITLE_H, { color: col("title") });
      T(ctx, o.title, x + PAD, y + TITLE_H / 2, { align: "left" });
    }
    stack(kids, x + PAD, y + top + PAD, w - 2 * PAD, ctx, GAP);
    return { w, h };
  }

  // ---- widgets -----------------------------------------------------
  function layoutNode(n, x, y, avail, ctx) {
    const prev = OV;
    OV = ownColours(n);
    try { return layoutNodeBody(n, x, y, avail, liveVisible(n, ctx)); } finally { OV = prev; }
  }

  function layoutNodeBody(n, x, y, avail, ctx) {
    const kids = visible(n);
    switch (n.type) {
      /* containers */
      case "Group":
        return stack(kids, x, y, avail, ctx, GAP);
      case "Row":
        return row(kids, x, y, avail, ctx, val(n, "gap", 0.1) * U);
      case "Indent": {
        const d = val(n, "width", 0.2) * U;
        return stack(kids, x + d, y, avail - d, ctx, GAP);
      }
      case "Disabled":
        return stack(kids, x, y, avail, sub(ctx, { off: true }), GAP);
      case "ItemWidth":
        return stack(kids, x, y, avail, sub(ctx, { itemW: val(n, "width", 1) * U }), GAP);
      case "StyleColor":
      case "StyleVar":
        warn(ctx, n, tr("style non appliqué (uiLib a ses propres couleurs)"));
        return stack(kids, x, y, avail, ctx, GAP);
      case "Child": {
        const size = val(n, "size", [0, 0.6]);
        const bg = val(n, "bg", null);
        return panel(n, x, y, avail, ctx, { minW: size[0] * U, minH: size[1] * U, bg: bg ? hex(bg) : null });
      }
      case "Window": {
        const size = val(n, "options.size", [2.42, 1.8]);
        return panel(n, x, y, avail, ctx, { title: String(val(n, "title", "")), minW: size[0] * U, minH: size[1] * U });
      }
      case "Tree":
      case "Section": {
        const label = String(val(n, "label", "Section"));
        const open = !!val(n, n.type === "Tree" ? "defaultOpen" : "open", n.type === "Section");
        const key = bind(ctx, n, open);
        B(ctx, x, y, avail, FIELD_H, Object.assign({ color: col("title") }, act(ctx, `data.${key} = !data.${key};`)));
        T(ctx, { js: `(data.${key} ? "▾ " : "▸ ") + ${JSON.stringify(label)}` }, x + 10, y + FIELD_H / 2, {});
        const body = stack(kids, x, y + FIELD_H + GAP, avail, sub(ctx, { cond: andCond(ctx.cond, `data.${key}`) }), GAP);
        return { w: avail, h: FIELD_H + (body.h ? GAP + body.h : 0) };
      }
      case "TabBar": {
        const key = bind(ctx, n, 0);
        const tabs = kids.filter((c) => c.type === "Tab");
        let bx = x;
        tabs.forEach((t, i) => {
          const label = String(val(t, "label", "Onglet"));
          const w = Math.max(BTN_MIN, tw(label) + 28);
          B(ctx, bx, y, w, FIELD_H, Object.assign({
            color: { js: `(data.${key} === ${i} ? "${colJs("sel")}" : "${colJs("btn")}")` },
          }, act(ctx, `data.${key} = ${i};`)));
          T(ctx, label, bx + w / 2, y + FIELD_H / 2, { align: "center" });
          bx += w + 6;
        });
        // Every tab is laid out from the same place; only the selected one is drawn.
        let cH = 0, cW = 0;
        tabs.forEach((t, i) => {
          const c2 = sub(ctx, { cond: andCond(ctx.cond, `data.${key} === ${i}`) });
          const s = stack(visible(t), x, y + FIELD_H + GAP, avail, c2, GAP);
          cH = Math.max(cH, s.h);
          cW = Math.max(cW, s.w);
        });
        return { w: Math.max(bx - x - 6, cW), h: FIELD_H + (cH ? GAP + cH : 0) };
      }
      case "Tab":
        return stack(kids, x, y, avail, ctx, GAP);
      case "MenuBar": {
        let bx = x;
        (val(n, "menus", []) || []).forEach((m) => {
          const w = Math.max(BTN_MIN, tw(m) + 28);
          B(ctx, bx, y, w, FIELD_H, { color: col("title") });
          T(ctx, String(m), bx + w / 2, y + FIELD_H / 2, { align: "center" });
          bx += w + 6;
        });
        warn(ctx, n, tr("les menus déroulants ne sont pas affichés, seule la barre l'est"));
        return { w: Math.max(0, bx - x - 6), h: FIELD_H };
      }

      /* text */
      case "Text":
      case "TextDisabled":
      case "TextColored":
      case "BulletText":
      case "TextWrapped": {
        let s = String(val(n, "text", ""));
        const color = liveColor(n, "textColor", n.type === "TextDisabled" ? col("dim")
          : n.type === "TextColored" ? hex(val(n, "color", [255, 200, 80])) : col("text"));
        if (n.type === "BulletText") s = "• " + s;
        // uiLib does not wrap text: every text is cut to the width of its container.
        // A text with a Widget Id is one line, so the code can change it (its width stays the design one).
        const live = !!liveRef(n);
        const lines = live ? [s] : wrap(s, avail);
        lines.forEach((l, i) => T(ctx, live ? liveText(n, l) : l, x, y + LINE / 2 + i * LINE, { color }));
        return { w: Math.max(0, ...lines.map((l) => tw(l))), h: lines.length * LINE };
      }
      case "Tooltip":
        warn(ctx, n, tr("pas d'infobulle au survol dans uiLib (ignorée)"));
        return { w: 0, h: 0 };
      case "Bullet":
        B(ctx, x + 4, y + LINE / 2 - 4, 8, 8, { color: col("text") });
        return { w: 16, h: LINE };
      case "Separator":
        B(ctx, x, y + 3, avail, SEP_H, { color: col("sep") });
        return { w: avail, h: 8 };
      case "SeparatorText": {
        const s = String(val(n, "label", ""));
        T(ctx, s, x, y + LINE / 2, { color: col("dim") });
        const tx = tw(s) + LABEL_GAP;
        B(ctx, x + tx, y + LINE / 2 - 1, Math.max(0, avail - tx), SEP_H, { color: col("sep") });
        return { w: avail, h: LINE };
      }
      case "Spacing":
        return { w: 0, h: val(n, "amount", 0.035) * U };
      case "NewLine":
        return { w: 0, h: LINE };
      case "Dummy": {
        const [sw, sh] = val(n, "size", [0.2, 0.2]);
        return { w: sw * U, h: sh * U };
      }

      /* buttons */
      case "Button":
      case "SmallButton":
      case "ArrowButton":
      case "ImageButton": {
        let label;
        if (n.type === "ArrowButton") label = ARROWS[val(n, "direction", "right")] || "▶";
        else if (n.type === "ImageButton") label = String(val(n, "icon", "?"));
        else label = String(val(n, "label", tr("Bouton")));
        const w = n.type === "ArrowButton" ? FIELD_H : Math.max(BTN_MIN, tw(label) + 28);
        const off = !!ctx.off;
        const click = act(ctx, val(n, "onClick", ""), n.type === "Button" ? val(n, "goto", "") : "");
        B(ctx, x, y, w, FIELD_H, Object.assign({ color: off ? col("off") : liveColor(n, "bgColor", col("btn")), hover: off ? undefined : col("btnHover") }, click));
        T(ctx, liveText(n, label), x + w / 2, y + FIELD_H / 2, { align: "center", color: off ? col("dim") : liveColor(n, "textColor", col("text")) });
        return { w, h: FIELD_H };
      }
      case "InvisibleButton": {
        const [sw, sh] = val(n, "size", [0.2, 0.2]);
        B(ctx, x, y, sw * U, sh * U, act(ctx, val(n, "onClick", "")));
        return { w: sw * U, h: sh * U };
      }
      case "ColorButton":
        B(ctx, x, y, FIELD_H, FIELD_H, Object.assign({ color: hex(val(n, "color", [255, 255, 255])) }, act(ctx, val(n, "onClick", ""))));
        return { w: FIELD_H, h: FIELD_H };

      /* toggles */
      case "Checkbox": {
        const label = String(val(n, "label", ""));
        const key = bind(ctx, n, !!val(n, "checked", false));
        B(ctx, x, y + (LINE - BOX) / 2, BOX, BOX, Object.assign({ color: col("field") }, act(ctx, `data.${key} = !data.${key};`)));
        T(ctx, { js: `(data.${key} ? "✓" : "")` }, x + BOX / 2, y + LINE / 2, { align: "center" });
        return { w: BOX + sideLabel(ctx, label, x + BOX + LABEL_GAP, y, LINE), h: LINE };
      }
      case "RadioButton": {
        const label = String(val(n, "label", ""));
        const opt = JSON.stringify(String(val(n, "option", "")));
        const key = bind(ctx, n, val(n, "selected", false) ? JSON.parse(opt) : null);
        B(ctx, x, y + (LINE - BOX) / 2, BOX, BOX, Object.assign({ color: col("field") }, act(ctx, `data.${key} = ${opt};`)));
        T(ctx, { js: `(data.${key} === ${opt} ? "●" : "")` }, x + BOX / 2, y + LINE / 2, { align: "center" });
        return { w: BOX + sideLabel(ctx, label, x + BOX + LABEL_GAP, y, LINE), h: LINE };
      }
      case "Selectable": {
        const label = String(val(n, "label", tr("Élément")));
        const key = bind(ctx, n, !!val(n, "selected", false));
        const w = Math.max(BTN_MIN, tw(label) + 28);
        B(ctx, x, y, w, FIELD_H, Object.assign({
          color: { js: `(data.${key} ? "${colJs("sel")}" : "${colJs("field")}")` },
        }, act(ctx, `data.${key} = !data.${key};`)));
        T(ctx, label, x + w / 2, y + FIELD_H / 2, { align: "center" });
        return { w, h: FIELD_H };
      }

      /* values */
      case "ProgressBar": {
        const key = bind(ctx, n, val(n, "value", 0.4));
        const W = ctx.itemW || FIELD_W;
        const top = y + (LINE - BAR_H) / 2;
        // The code of the widget (bar.fraction = 0.5) wins over the state value; else the design value.
        const r = liveRef(n);
        const frac = r ? `liveNum(${r}.fraction, data.${key})` : `data.${key}`;
        B(ctx, x, top, W, BAR_H, { color: col("track") });
        // The fill takes its own colour (fillColor) or the theme's; the element's bgColor colours the track only.
        const fillHex = ownColours(n).fill;
        B(ctx, x, top, { js: `Math.max(1, Math.round(${W} * Math.max(0, Math.min(1, ${frac}))))` }, BAR_H, { color: fillHex || C.fill });
        return { w: W, h: LINE };
      }
      case "SliderFloat":
      case "SliderInt":
      case "DragFloat":
      case "DragInt": {
        const isInt = /Int$/.test(n.type);
        const isDrag = n.type.indexOf("Drag") === 0;
        const label = String(val(n, "label", ""));
        const min = +val(n, "min", 0) || 0;
        const max = +val(n, "max", isInt ? 100 : 1);
        const step = +(isDrag ? val(n, "speed", 1) : val(n, "step", isInt ? 1 : 0.01)) || (isInt ? 1 : 0.01);
        const key = bind(ctx, n, +val(n, "value", isInt ? 25 : 0.5) || 0);
        const W = ctx.itemW || FIELD_W;
        const TW = W - 2 * (STEP_W + STEP_GAP);
        const dec = isInt ? 0 : Math.min(4, Math.max(0, Math.ceil(-Math.log10(step))));
        const shown = isInt ? `String(Math.round(data.${key}))` : `Number(data.${key}).toFixed(${dec})`;
        const round = (e) => (isInt ? `Math.round(${e})` : `Number((${e}).toFixed(6))`);
        const set = (e) => `data.${key} = Math.max(${min}, Math.min(${max}, ${round(e)}));`;
        const frac = `Math.max(0, Math.min(1, (data.${key} - ${min}) / ${max - min || 1}))`;
        const tx = x + STEP_W + STEP_GAP;
        B(ctx, x, y, STEP_W, FIELD_H, Object.assign({ color: col("btn") }, act(ctx, set(`data.${key} - ${step}`))));
        T(ctx, "−", x + STEP_W / 2, y + FIELD_H / 2, { align: "center" });
        B(ctx, tx, y, TW, FIELD_H, { color: col("track") });
        B(ctx, tx, y, { js: `Math.max(1, Math.round(${TW} * ${frac}))` }, FIELD_H, { color: col("fill") });
        T(ctx, { js: shown }, tx + TW / 2, y + FIELD_H / 2, { align: "center" });
        B(ctx, x + W - STEP_W, y, STEP_W, FIELD_H, Object.assign({ color: col("btn") }, act(ctx, set(`data.${key} + ${step}`))));
        T(ctx, "+", x + W - STEP_W / 2, y + FIELD_H / 2, { align: "center" });
        return { w: W + sideLabel(ctx, label, x + W + LABEL_GAP, y, FIELD_H), h: FIELD_H };
      }
      case "InputText":
      case "InputInt":
      case "InputFloat": {
        const isStr = n.type === "InputText";
        const isInt = n.type === "InputInt";
        const label = String(val(n, "label", ""));
        const init = isStr ? String(val(n, "value", "")) : (+val(n, "value", 0) || 0);
        const key = bind(ctx, n, init);
        const W = ctx.itemW || FIELD_W;
        const body = isStr ? `data.${key} = message;`
          : isInt ? `const v = parseInt(message, 10);\nif (!isNaN(v)) data.${key} = v;`
          : `const v = parseFloat(message);\nif (!isNaN(v)) data.${key} = v;`;
        if (ctx.off) B(ctx, x, y, W, FIELD_H, { color: col("off") });
        else put(ctx, { t: "input", x, y, w: W, h: FIELD_H, color: col("field"), onText: body });
        T(ctx, { js: `String(data.${key})` }, x + 10, y + FIELD_H / 2, { color: ctx.off ? col("dim") : col("text") });
        return { w: W + sideLabel(ctx, label, x + W + LABEL_GAP, y, FIELD_H), h: FIELD_H };
      }
      case "Combo": {
        const items = (val(n, "items", []) || []).map(String);
        const label = String(val(n, "label", ""));
        const key = bind(ctx, n, +val(n, "value", 0) || 0);
        const W = ctx.itemW || FIELD_W;
        const click = items.length ? act(ctx, `data.${key} = (data.${key} + 1) % ${items.length};`) : {};
        B(ctx, x, y, W, FIELD_H, Object.assign({ color: col("field") }, click));
        T(ctx, { js: `String(${JSON.stringify(items)}[data.${key}] ?? "")` }, x + 10, y + FIELD_H / 2, {});
        return { w: W + sideLabel(ctx, label, x + W + LABEL_GAP, y, FIELD_H), h: FIELD_H };
      }
      case "ListBox": {
        const items = (val(n, "items", []) || []).map(String);
        const label = String(val(n, "label", ""));
        const key = bind(ctx, n, +val(n, "value", 0) || 0);
        const W = ctx.itemW || FIELD_W;
        items.forEach((it, i) => {
          const yy = y + i * ROW_H;
          B(ctx, x, yy, W, ROW_H - 2, Object.assign({
            color: { js: `(data.${key} === ${i} ? "${colJs("sel")}" : "${colJs("field")}")` },
          }, act(ctx, `data.${key} = ${i};`)));
          T(ctx, it, x + 10, yy + (ROW_H - 2) / 2, {});
        });
        const H = items.length * ROW_H;
        return { w: W + sideLabel(ctx, label, x + W + LABEL_GAP, y, H), h: H };
      }
      case "ColorEdit3":
      case "ColorEdit4":
      case "ColorPicker4": {
        const label = String(val(n, "label", ""));
        const W = ctx.itemW || FIELD_W;
        B(ctx, x, y, W, FIELD_H, { color: hex(val(n, "value", [255, 255, 255])) });
        warn(ctx, n, tr("couleur affichée, pas de sélecteur de couleur dans uiLib"));
        return { w: W + sideLabel(ctx, label, x + W + LABEL_GAP, y, FIELD_H), h: FIELD_H };
      }
      case "PlotLines":
      case "PlotHistogram": {
        const vals = (val(n, "values", []) || []).map(Number).filter((v) => Number.isFinite(v));
        const label = String(val(n, "label", ""));
        const W = ctx.itemW || FIELD_W, H = 60;
        const mx = Math.max(1e-9, ...vals.map(Math.abs));
        const bw = vals.length ? W / vals.length : 0;
        vals.forEach((v, i) => {
          const bh = Math.max(2, Math.round((Math.abs(v) / mx) * H));
          B(ctx, x + i * bw + 1, y + H - bh, Math.max(1, bw - 2), bh, { color: col("sel") });
        });
        if (n.type === "PlotLines") warn(ctx, n, tr("tracé affiché en barres"));
        return { w: W + sideLabel(ctx, label, x + W + LABEL_GAP, y, H), h: H };
      }

      default:
        warn(ctx, n, tr("non pris en charge par uiLib (ignoré)"));
        return stack(kids, x, y, avail, ctx, GAP);
    }
  }

  // ---- windows and pages -------------------------------------------
  // A top-level Window becomes one uiLib page. It is centred like the editor shows it.
  function layoutWindow(n, g) {
    const prev = OV;
    OV = ownColours(n);
    try { return layoutWindowBody(n, g); } finally { OV = prev; }
  }

  function layoutWindowBody(n, g) {
    const ctx = { g, dry: false, off: false, itemW: null, cond: null };
    const size = val(n, "options.size", [2.42, 1.8]);
    const pos = val(n, "options.pos", [0, 0]);
    const title = String(val(n, "title", "") || n.id);
    const kids = visible(n);
    // Visible off: the window is not drawn at all (nothing in the game).
    if (val(n, "show", true) === false) return { title };
    // Collapsible: a click on the title bar folds the window down to its title bar (state key `_c<id>`).
    const collapsible = val(n, "options.collapsible", true) !== false;
    const ckey = "_c" + sanitizeName(n.id);
    if (collapsible && !g.state.has(ckey)) g.state.set(ckey, false);
    const m = stack(kids, 0, 0, size[0] * U - 2 * PAD, sub(ctx, { dry: true }), GAP);
    const W = Math.min(SCREEN[0] - 2 * MARGIN, Math.max(size[0] * U, m.w + 2 * PAD));
    const H = Math.max(size[1] * U, TITLE_H + m.h + 2 * PAD);
    // Centred on the editor's position, then pushed back inside the screen.
    let x0 = SCREEN[0] / 2 + pos[0] * U - W / 2;
    let y0 = SCREEN[1] / 2 - pos[1] * U - H / 2;
    x0 = Math.max(MARGIN, Math.min(x0, SCREEN[0] - MARGIN - W));
    y0 = Math.max(MARGIN, Math.min(y0, SCREEN[1] - MARGIN - H));
    if (H > SCREEN[1] - 2 * MARGIN) {
      warn(ctx, n, tr("plus haute que l'écran uiLib (1000 px) : réduisez son contenu"));
    }
    // Closable (the default): the cross hides this window only (state key `_x<id>`). Closing the last
    // open window of the menu closes the ui, like a second /ui. Projects saved before the option have no `closable`.
    const closable = val(n, "closable", true) !== false;
    const xkey = "_x" + sanitizeName(n.id);
    if (closable && !g.state.has(xkey)) g.state.set(xkey, false);
    const base = liveVisible(n, ctx);
    const outer = closable ? sub(base, { cond: andCond(base.cond, `!data.${xkey}`) }) : base;
    // The body (its box and its children) is only drawn while the window is not folded.
    const bodyCtx = collapsible ? sub(outer, { cond: andCond(outer.cond, `!data.${ckey}`) }) : outer;
    B(bodyCtx, x0, y0, W, H, { color: liveColor(n, "bgColor", col("win")) });
    // The title bar has its own colour (titleBgColor); the body keeps bgColor.
    B(outer, x0, y0, W, TITLE_H, Object.assign({ color: OV.title || C.title },
      collapsible ? act(outer, `data.${ckey} = !data.${ckey};`) : {}));
    // Close cross (on by default; projects saved before this option have no `closable`, so only `false` hides it).
    if (closable) {
      const bs = TITLE_H;
      const bx = x0 + W - bs;
      const others = g.pageWins || [];
      // Closing the last open window of the menu closes the ui; otherwise only this window goes.
      const allClosable = others.length > 0 && others.every((w) => w.closable);
      const code = `data.${xkey} = true;` + (allClosable ? ` if (${others.map((w) => `data.${w.key}`).join(" && ")}) uiLib.close(playerId);` : "");
      B(outer, bx, y0, bs, TITLE_H, Object.assign({ color: OV.title || C.title, hover: col("btnHover") }, act(outer, code)));
      T(outer, "×", bx + bs / 2, y0 + TITLE_H / 2, { align: "center" });
    }
    T(outer, liveText(n, title), x0 + PAD, y0 + TITLE_H / 2, { align: "left", color: liveColor(n, "textColor", col("text")) });
    stack(kids, x0 + PAD, y0 + TITLE_H + PAD, W - 2 * PAD, bodyCtx, GAP);
    return { title };
  }

  // Lays out the whole project. Returns the pages (one per menu), the initial value of
  // every `data` key, and the warnings about unsupported parts.
  function layoutProject(project) {
    const theme = (project.gui && project.gui.theme) || {};
    C = Object.assign({}, DEFAULT_C);
    Object.keys(DEFAULT_C).forEach((k) => {
      if (typeof theme[k] === "string" && /^#[0-9a-fA-F]{6}$/.test(theme[k])) C[k] = theme[k];
    });
    const root = project.root || { children: [] };
    // Menus are the top-level nodes. A legacy top-level window counts as a menu of its own.
    const menus = visible(root).map((m) => (m.type === "Menu" ? m
      : { id: m.id, type: "Menu", props: { title: "" }, children: [m] }));

    const state = new Map();
    const warnings = [];
    const windowKeys = [];
    const pages = menus.map((menu, pageIndex) => {
      const g = { items: [], state, warnings };
      const kids = visible(menu);
      const wins = kids.filter((c) => c.type === "Window");
      const loose = kids.filter((c) => c.type !== "Window");
      // Elements that are not in a window are drawn in an "interface" window of the menu.
      const looseWin = loose.length || !wins.length
        ? { id: "interface-" + menu.id, type: "Window", props: { title: tr("Interface") }, children: loose } : null;
      // The shown windows of the menu: closing the last of them closes the ui.
      g.pageWins = [].concat(looseWin ? [looseWin] : [], wins)
        .filter((w) => val(w, "show", true) !== false)
        .map((w) => ({ key: "_x" + sanitizeName(w.id), closable: val(w, "closable", true) !== false }));
      g.pageWins.forEach((w) => { if (w.closable && !windowKeys.includes(w.key)) windowKeys.push(w.key); });
      if (looseWin) layoutWindow(looseWin, g);
      wins.forEach((w) => layoutWindow(w, g));
      return { id: String(menu.id), title: String((menu.props && menu.props.title) || ""), items: g.items,
        command: menuCommand(menu, pageIndex), openCode: String((menu.props && menu.props.openCode) || "") };
    });
    // Chat commands: letters, digits, _ and -, each used by one menu only.
    const usedCommands = {};
    pages.forEach((pg) => {
      if (!pg.command) return;
      if (!/^[A-Za-z0-9_-]+$/.test(pg.command)) warnings.push(tr("commande « ") + pg.command + tr(" » : lettres, chiffres, _ et - seulement (ignorée)"));
      else if (usedCommands[pg.command]) warnings.push(tr("commande « ") + pg.command + tr(" » déjà utilisée par un autre menu (ignorée pour « ") + pg.title + tr(" »)"));
      else usedCommands[pg.command] = true;
    });
    const widgetIds = collectLiveIds(root, warnings);
    return { pages, state: Object.fromEntries(state), warnings, windowKeys, widgetIds };
  }

  window.BUI_UILIB_LAYOUT = { layoutProject, sanitizeName, SCREEN, U, DEFAULT_C, liveId, collectLiveIds };
})();
