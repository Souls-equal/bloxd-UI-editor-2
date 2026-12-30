/* Bloxd UI Editor — Docs: the element reference of Settings > Docs.
 * Built from the widget registry (widgets.js), so it always matches the editor: every element,
 * its description and each of its properties with the kind of value the code receives.
 */
(function () {
  const { CATEGORIES, WIDGETS, DESCRIPTIONS } = window.BUI_WIDGETS;
  const T = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);

  // What each property kind means in the generated code.
  const KIND = {
    str: "texte",
    num: "nombre",
    bool: "oui / non",
    code: "code JavaScript exécuté au clic",
    arr: "liste",
    enum: "choix dans une liste",
    color3: "couleur RGB [r, g, b], de 0 à 255",
    color4: "couleur RGBA [r, g, b, a], a de 0 à 1",
    vec2: "deux nombres [x, y]",
    vec3: "trois nombres [x, y, z]",
    vec4: "quatre nombres [x, y, z, w]",
    hexopt: "couleur #rrggbb (vide = thème)",
    page: "menu à ouvrir",
  };
  const GROUPS = [{ id: "menus", label: "Menus" }].concat(CATEGORIES);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // Every French sentence this reference writes (checked against the English dictionary by the tests).
  function strings() {
    const out = new Set(Object.values(KIND).concat(["Valeurs"]));
    GROUPS.forEach((g) => out.add(g.label));
    Object.keys(WIDGETS).forEach((t) => {
      const m = WIDGETS[t];
      out.add(m.label);
      if (DESCRIPTIONS[t]) out.add(DESCRIPTIONS[t]);
      (m.props || []).forEach((p) => {
        out.add(p.label);
        if (p.hint) out.add(p.hint);
      });
    });
    return [...out];
  }

  function propItem(p) {
    const li = el("li");
    const parts = [T(KIND[p.kind] || p.kind)];
    if (p.kind === "enum" && Array.isArray(p.options)) {
      parts.push(T("Valeurs") + " : " + p.options.map((o) => o.value).join(", "));
    }
    if (p.hint) parts.push(T(p.hint));
    li.appendChild(el("b", null, T(p.label)));
    li.appendChild(document.createTextNode(" · " + parts.join(" · ")));
    return li;
  }

  function elementBox(type) {
    const m = WIDGETS[type];
    const box = el("div", "doc-el");
    // The heading shows the editor name, then the type name used in the code (when it differs).
    const h = el("h4");
    h.appendChild(document.createTextNode(T(m.label)));
    if (T(m.label) !== type) {
      h.appendChild(document.createTextNode(" "));
      h.appendChild(el("code", null, type));
    }
    box.appendChild(h);
    if (DESCRIPTIONS[type]) box.appendChild(el("p", null, T(DESCRIPTIONS[type])));
    const props = (m.props || []).filter((p) => p.label);
    if (props.length) {
      const ul = el("ul", "doc-props");
      props.forEach((p) => ul.appendChild(propItem(p)));
      box.appendChild(ul);
    }
    return box;
  }

  // Fills `root` with one block per group, in the order of the editor's Add element list.
  function render(root) {
    if (!root) return;
    root.innerHTML = "";
    GROUPS.forEach((g) => {
      const types = Object.keys(WIDGETS).filter((t) => WIDGETS[t].category === g.id);
      if (!types.length) return;
      root.appendChild(el("h3", null, T(g.label)));
      types.forEach((t) => root.appendChild(elementBox(t)));
    });
  }

  window.BUI_DOCS = { render, strings };
})();
