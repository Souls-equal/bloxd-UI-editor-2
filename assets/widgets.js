/* Bloxd UI Editor — Widget registry.
 * Single source of truth describing every widget the ImGuiTree library supports.
 * Each widget declares its editable properties so the editor can render an
 * inspector and the code generator can emit valid Bloxd game script.
 *
 * Property "kind" tells the code generator how to serialize the value:
 *   str     -> "string"
 *   num     -> number
 *   bool    -> true/false
 *   code    -> raw JS snippet (no quotes) — used for handlers
 *   arr     -> [a, b, c]
 *   enum    -> "value" (pick from options)
 *   color3  -> [r, g, b]      (0-255)
 *   color4  -> [r, g, b, a]   (0-255, a 0-1)
 *   vec2/3/4-> [x, y, ...]
 */

const CATEGORIES = [
  { id: "containers", label: "Conteneurs", icon: "🗂️" },
  { id: "text",       label: "Texte",       icon: "🅣" },
  { id: "buttons",    label: "Boutons",     icon: "🔘" },
  { id: "values",     label: "Valeurs & saisie", icon: "🎚️" },
  { id: "layout",     label: "Espacement",  icon: "↔️" },
];

// Common shared property snippets --------------------------------
const P_LABEL   = { key: "label",  label: "Libellé",   kind: "str", placeholder: "Texte affiché" };
const P_TOOLTIP = { key: "tooltip", label: "Infobulle au survol", kind: "str", hint: "Texte affiché au survol (bouton, case, sélection, bouton couleur)" };
const P_ID      = { key: "widgetId", label: "ID widget", kind: "str", hint: "Identifiant unique (sinon auto)" };
// Appearance, added to the widgets that draw text or a box (see the loop below).
// Empty = the theme colour of the element's main role (`fallback`), shown in the swatch until one is chosen.
const P_TEXTCOLOR = { key: "textColor", label: "Couleur du texte", kind: "hexopt", hint: "Vide = couleur du thème" };
const P_BGCOLOR   = { key: "bgColor", label: "Couleur de fond", kind: "hexopt", hint: "Vide = couleur du thème" };
// Opacity of the box colour: 0 = no background (the element floats). uiLib has no partial transparency:
// values between 0 and 1 are drawn opaque in game, and the editor warns about it.
const P_BGALPHA   = { key: "bgAlpha", label: "Opacité du fond (0 = transparent)", kind: "num", min: 0, max: 1, step: 0.05, default: 1,
  hint: "0 : pas de fond, les boutons flottent. Entre 0 et 1 : le jeu affiche la couleur opaque." };
const P_TITLEBG   = { key: "titleBgColor", label: "Couleur de la barre de titre", kind: "hexopt", fallback: "title", hint: "Vide = couleur du thème" };
const P_STATE   = { key: "state", label: "Variable d'état", kind: "str",
  placeholder: "ex: vitesse", hint: "Nom dans l'état data[]. Vide = valeur fixe." };

const WIDGETS = {
  /* ---------------- Menus ---------------- */
  // A menu holds one or more Windows shown together. It is created with the "+" of the menu list,
  // so its category is not in CATEGORIES (it is not offered by "Add element").
  Menu: {
    category: "menus", label: "Menu", icon: "📑", container: true,
    defaultProps: { title: "Menu" },
    props: [
      { key: "title", label: "Nom", kind: "str" },
      { key: "command", label: "Commande d'ouverture", kind: "str", default: "ui", hint: "Tapée dans le chat, sans /. Vide = pas de commande. Par défaut le premier menu s'ouvre avec /ui." },
      { key: "openCode", label: "Code d'ouverture", kind: "code", hint: "Callbacks du menu (ex. onPlayerJoin, onPlayerPressedButton), fusionnés avec ceux du script. Ils s'exécutent avant les génériques. playerId = premier argument du callback (le joueur). openMenu(playerId) ouvre ce menu. Dans playerCommand, return true = la commande générée n'est pas appelée." },
    ],
  },

  /* ---------------- Containers ---------------- */
  Window: {
    category: "containers", label: "Fenêtre", icon: "🪟", container: true,
    defaultProps: { title: "Mon interface", options: { size: [2.42, 1.8], pos: [0, 0], collapsible: true, draggable: true, resizable: true } },
    props: [
      { key: "title", label: "Titre", kind: "str" },
      { key: "options.pos", label: "Position [x, y]", kind: "vec2", hint: "Centre de la fenêtre, origine au centre de l'écran (y vers le haut)" },
      { key: "options.size", label: "Taille [w, h]", kind: "vec2", hint: "En unités monde (ex: 2.42 x 1.8)" },
      { key: "options.collapsible", label: "Repliable", kind: "bool", default: true, hint: "Un clic sur la barre de titre replie la fenêtre dans le jeu" },
      { key: "options.draggable", label: "Déplaçable", kind: "bool", default: true, imguiOnly: true, hint: "Moteur ImGui : la fenêtre se déplace dans le jeu par sa barre de titre" },
      { key: "options.priority", label: "Priorité", kind: "num", default: 0, imguiOnly: true, hint: "Moteur ImGui : la fenêtre de priorité la plus haute reste toujours au-dessus ; à priorité égale, la dernière cliquée passe devant" },
      { key: "options.resizable", label: "Redimensionnable", kind: "bool", default: true, imguiOnly: true, hint: "Moteur ImGui : la fenêtre change de taille dans le jeu par son coin" },
      { key: "closable", label: "Croix pour fermer", kind: "bool", default: true, hint: "Une croix × dans la barre de titre ferme la fenêtre dans le jeu" },
      { key: "show", label: "Visible", kind: "bool", default: true },
      P_ID,
    ],
  },
  Child: {
    category: "containers", label: "Panneau enfant", icon: "▫️", container: true, alias: "Panel",
    defaultProps: { size: [0, 0.6] },
    props: [
      { key: "size", label: "Taille [w, h]", kind: "vec2" },
      { key: "bg", label: "Fond [r,g,b,a]", kind: "color4", hint: "Optionnel" },
      { key: "options.noBorder", label: "Sans bordure", kind: "bool" },
      P_ID,
    ],
  },
  Group: {
    category: "containers", label: "Groupe", icon: "📦", container: true,
    defaultProps: {}, props: [P_ID],
  },
  Row: {
    category: "containers", label: "Ligne (SameLine)", icon: "➡️", container: true, alias: "SameLine",
    defaultProps: { gap: 0.1 }, props: [
      { key: "gap", label: "Espacement", kind: "num", hint: "Espace entre éléments" },
    ],
  },
  Indent: {
    category: "containers", label: "Retrait", icon: "⏩", container: true,
    defaultProps: { width: 0.2 }, props: [
      { key: "width", label: "Largeur retrait", kind: "num" },
    ],
  },
  Disabled: {
    category: "containers", label: "Désactivé", icon: "🚫", container: true,
    defaultProps: {}, props: [],
  },
  ItemWidth: {
    category: "containers", label: "Largeur items", icon: "↔️", container: true,
    defaultProps: { width: 1.0 }, props: [
      { key: "width", label: "Largeur", kind: "num" },
    ],
  },
  StyleColor: {
    category: "containers", label: "Couleur de style", icon: "🎨", container: true,
    defaultProps: { name: "Text", value: [255, 255, 255] },
    props: [
      { key: "name", label: "Cible", kind: "enum", options: [
        { value: "Text" }, { value: "TextDisabled" }, { value: "WindowBg" },
        { value: "Border" }, { value: "Button" }, { value: "ButtonHovered" },
        { value: "ButtonActive" }, { value: "FrameBg" }, { value: "SliderGrab" },
        { value: "Header" }, { value: "CheckMark" },
      ] },
      { key: "value", label: "Couleur", kind: "color3" },
    ],
  },
  StyleVar: {
    category: "containers", label: "Variable de style", icon: "📐", container: true,
    defaultProps: { name: "FrameRounding", value: 0.02 },
    props: [
      { key: "name", label: "Variable", kind: "enum", options: [
        { value: "Alpha" }, { value: "FrameRounding" }, { value: "GrabRounding" },
        { value: "WindowRounding" }, { value: "FramePadding" }, { value: "ItemSpacing" },
      ] },
      { key: "value", label: "Valeur", kind: "num" },
    ],
  },
  Tree: {
    category: "containers", label: "Arbre", icon: "🌳", container: true,
    defaultProps: { label: "Dossier", defaultOpen: false }, props: [P_LABEL,
      { key: "defaultOpen", label: "Ouvert par défaut", kind: "bool" } ],
  },
  Section: {
    category: "containers", label: "Section repliable", icon: "📂", container: true, alias: "CollapsingHeader",
    defaultProps: { label: "Section", open: true }, props: [P_LABEL,
      { key: "open", label: "Ouverte", kind: "bool", default: true } ],
  },
  TabBar: {
    category: "containers", label: "Barre d'onglets", icon: "🗃️", container: true,
    defaultProps: {}, props: [P_ID],
  },
  Tab: {
    category: "containers", label: "Onglet", icon: "🏷️", container: true,
    defaultProps: { label: "Onglet" }, props: [P_LABEL],
  },
  MenuBar: {
    category: "containers", label: "Barre de menu", icon: "🍱", container: false,
    defaultProps: { menus: [] }, props: [
      { key: "menus", label: "Menus", kind: "arr", hint: "Ex: ['Fichier','Edition']" },
    ],
  },

  /* ---------------- Text ---------------- */
  Text: {
    category: "text", label: "Texte", icon: "📝", container: false,
    defaultProps: { text: "Bonjour Bloxd !" }, props: [
      { key: "text", label: "Texte", kind: "str" },
      P_ID,
    ],
  },
  TextColored: {
    category: "text", label: "Texte coloré", icon: "🌈", container: false,
    defaultProps: { text: "Attention", color: [255, 200, 80] }, props: [
      { key: "text", label: "Texte", kind: "str" },
      { key: "color", label: "Couleur", kind: "color3" },
      P_ID,
    ],
  },
  TextDisabled: {
    category: "text", label: "Texte grisé", icon: "🔘", container: false,
    defaultProps: { text: "Information secondaire" }, props: [
      { key: "text", label: "Texte", kind: "str" }, P_ID,
    ],
  },
  TextWrapped: {
    category: "text", label: "Texte wrappé", icon: "📜", container: false,
    defaultProps: { text: "Un long texte qui revient à la ligne automatiquement." }, props: [
      { key: "text", label: "Texte", kind: "str" }, P_ID,
    ],
  },
  BulletText: {
    category: "text", label: "Texte à puce", icon: "•", container: false,
    defaultProps: { text: "Élément de liste" }, props: [
      { key: "text", label: "Texte", kind: "str" }, P_ID,
    ],
  },
  Bullet: {
    category: "text", label: "Puce", icon: "⚫", container: false,
    defaultProps: {}, props: [],
  },
  Tooltip: {
    category: "text", label: "Infobulle", icon: "💬", container: false,
    defaultProps: { text: "Astuce affichée au survol" }, props: [
      { key: "text", label: "Texte", kind: "str" },
    ],
  },

  /* ---------------- Buttons ---------------- */
  Button: {
    category: "buttons", label: "Bouton", icon: "🔲", container: false,
    defaultProps: { label: "Cliquer", onClick: "" }, stateful: false,
    props: [P_LABEL, { key: "onClick", label: "Action (code)", kind: "code",
      placeholder: "data.counter++", hint: "JS exécuté au clic. 'data' = état du joueur." },
      { key: "goto", label: "Ouvrir la page", kind: "page", hint: "Change de page au clic. Remplace le code du clic." },
      P_TOOLTIP, P_ID],
  },
  SmallButton: {
    category: "buttons", label: "Petit bouton", icon: "▪️", container: false,
    defaultProps: { label: "Ok", onClick: "" },
    props: [P_LABEL, { key: "onClick", label: "Action (code)", kind: "code" }, P_TOOLTIP, P_ID],
  },
  ArrowButton: {
    category: "buttons", label: "Bouton flèche", icon: "➤", container: false,
    defaultProps: { direction: "right", onClick: "" },
    props: [
      { key: "direction", label: "Direction", kind: "enum", options: [
        { value: "up" }, { value: "down" }, { value: "left" }, { value: "right" } ] },
      { key: "onClick", label: "Action (code)", kind: "code" }, P_TOOLTIP, P_ID,
    ],
  },
  InvisibleButton: {
    category: "buttons", label: "Bouton invisible", icon: "◻️", container: false,
    defaultProps: { size: [0.5, 0.2], onClick: "" },
    props: [ { key: "size", label: "Taille [w, h]", kind: "vec2" },
      { key: "onClick", label: "Action (code)", kind: "code" }, P_ID ],
  },
  ImageButton: {
    category: "buttons", label: "Bouton image", icon: "🖼️", container: false,
    defaultProps: { icon: "e", onClick: "" },
    props: [ { key: "icon", label: "Icône (texte)", kind: "str" },
      { key: "onClick", label: "Action (code)", kind: "code" }, P_TOOLTIP, P_ID ],
  },
  ColorButton: {
    category: "buttons", label: "Bouton couleur", icon: "🟥", container: false,
    defaultProps: { color: [255, 80, 80], onClick: "" },
    props: [ { key: "color", label: "Couleur", kind: "color3" },
      { key: "onClick", label: "Action (code)", kind: "code" }, P_TOOLTIP, P_ID ],
  },

  /* ---------------- Values & inputs ---------------- */
  Checkbox: {
    category: "values", label: "Case à cocher", icon: "☑️", container: false,
    defaultProps: { label: "Activé", checked: false }, valueKey: "checked", stateful: true,
    props: [P_LABEL, { key: "checked", label: "Coché", kind: "bool", default: false },
      P_STATE, P_TOOLTIP, P_ID],
  },
  RadioButton: {
    category: "values", label: "Bouton radio", icon: "🔘", container: false,
    defaultProps: { label: "Option", option: "opt", selected: false }, valueKey: "selected",
    props: [P_LABEL, { key: "option", label: "Valeur option", kind: "str" },
      { key: "selected", label: "Sélectionné", kind: "bool", default: false }, P_TOOLTIP, P_ID],
  },
  ProgressBar: {
    category: "values", label: "Barre de progression", icon: "📊", container: false,
    defaultProps: { value: 0.4 }, valueKey: "value",
    props: [ { key: "value", label: "Fraction (0-1)", kind: "num", default: 0.4 },
      { key: "fillColor", label: "Couleur du remplissage", kind: "hexopt", hint: "Vide = couleur du thème", fallback: "fill" }, P_ID ],
  },
  SliderFloat: {
    category: "values", label: "Slider (float)", icon: "🎚️", container: false,
    defaultProps: { label: "Valeur", value: 0.5, min: 0, max: 1, step: 0.01 }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Valeur", kind: "num", default: 0.5 },
      { key: "min", label: "Min", kind: "num", default: 0 },
      { key: "max", label: "Max", kind: "num", default: 1 },
      { key: "step", label: "Pas", kind: "num", default: 0.01 },
      P_STATE, P_ID],
  },
  SliderInt: {
    category: "values", label: "Slider (int)", icon: "🎚️", container: false,
    defaultProps: { label: "Quantité", value: 25, min: 0, max: 100, step: 1 }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Valeur", kind: "num", default: 25 },
      { key: "min", label: "Min", kind: "num", default: 0 },
      { key: "max", label: "Max", kind: "num", default: 100 },
      { key: "step", label: "Pas", kind: "num", default: 1 },
      P_STATE, P_ID],
  },
  DragFloat: {
    category: "values", label: "Drag (float)", icon: "✋", container: false,
    defaultProps: { label: "Vitesse", value: 0.25, min: 0, max: 10, speed: 0.01 }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Valeur", kind: "num", default: 0.25 },
      { key: "min", label: "Min", kind: "num", default: 0 },
      { key: "max", label: "Max", kind: "num", default: 10 },
      { key: "speed", label: "Vitesse", kind: "num", default: 0.01 },
      P_STATE, P_ID],
  },
  DragInt: {
    category: "values", label: "Drag (int)", icon: "✋", container: false,
    defaultProps: { label: "Niveau", value: 10, min: 0, max: 100 }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Valeur", kind: "num", default: 10 },
      { key: "min", label: "Min", kind: "num", default: 0 },
      { key: "max", label: "Max", kind: "num", default: 100 },
      P_STATE, P_ID],
  },
  InputText: {
    category: "values", label: "Saisie texte", icon: "⌨️", container: false,
    defaultProps: { label: "Nom", value: "Joueur", hint: "Entrez du texte" }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Texte", kind: "str", default: "" },
      P_STATE, P_ID],
  },
  InputInt: {
    category: "values", label: "Saisie (int)", icon: "🔢", container: false,
    defaultProps: { label: "Nombre", value: 42 }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Valeur", kind: "num", default: 0 },
      P_STATE, P_ID],
  },
  InputFloat: {
    category: "values", label: "Saisie (float)", icon: "🔢", container: false,
    defaultProps: { label: "Prix", value: 3.14, step: 0.1 }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "Valeur", kind: "num", default: 0 },
      { key: "step", label: "Pas", kind: "num", default: 0.1 },
      P_STATE, P_ID],
  },
  ColorEdit3: {
    category: "values", label: "Couleur RGB", icon: "🟥", container: false,
    defaultProps: { label: "Couleur", value: [255, 100, 80] }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "RGB", kind: "color3", default: [255,100,80] },
      P_STATE, P_ID],
  },
  ColorEdit4: {
    category: "values", label: "Couleur RGBA", icon: "🟪", container: false,
    defaultProps: { label: "Couleur", value: [80, 160, 255, 1] }, valueKey: "value",
    props: [P_LABEL, { key: "value", label: "RGBA", kind: "color4", default: [80,160,255,1] },
      P_STATE, P_ID],
  },
  ColorPicker4: {
    category: "values", label: "Pipette couleur", icon: "🎨", container: false,
    defaultProps: { value: [100, 200, 120, 1] }, valueKey: "value",
    props: [ { key: "value", label: "RGBA", kind: "color4", default: [100,200,120,1] },
      P_STATE, P_ID],
  },
  Combo: {
    category: "values", label: "Liste déroulante", icon: "🔽", container: false, alias: "Select",
    defaultProps: { label: "Choix", items: ["Pomme", "Banane", "Cerise"], value: 0 }, valueKey: "value",
    props: [P_LABEL, { key: "items", label: "Options", kind: "arr", default: ["A","B","C"] },
      { key: "value", label: "Index sélection", kind: "num", default: 0 },
      P_STATE, P_ID],
  },
  ListBox: {
    category: "values", label: "Boîte de liste", icon: "📋", container: false,
    defaultProps: { items: ["Un", "Deux", "Trois"], value: 0 }, valueKey: "value",
    props: [ { key: "items", label: "Options", kind: "arr", default: ["Un","Deux","Trois"] },
      { key: "value", label: "Index sélection", kind: "num", default: 0 },
      P_STATE, P_ID],
  },
  Selectable: {
    category: "values", label: "Sélectionnable", icon: "👆", container: false,
    defaultProps: { label: "Élément", selected: false }, valueKey: "selected",
    props: [P_LABEL, { key: "selected", label: "Sélectionné", kind: "bool", default: false }, P_TOOLTIP, P_ID],
  },
  PlotLines: {
    category: "values", label: "Courbe", icon: "📈", container: false,
    defaultProps: { label: "Signal", values: [0.2, 0.6, 0.3, 0.9, 0.4, 0.7] }, valueKey: "values",
    props: [P_LABEL, { key: "values", label: "Valeurs", kind: "arr", default: [0.2,0.6,0.3] }, P_ID],
  },
  PlotHistogram: {
    category: "values", label: "Histogramme", icon: "📊", container: false,
    defaultProps: { label: "Stats", values: [3, 7, 2, 5, 9, 1] }, valueKey: "values",
    props: [P_LABEL, { key: "values", label: "Valeurs", kind: "arr", default: [3,7,2] }, P_ID],
  },

  /* ---------------- Spacing ---------------- */
  Separator: {
    category: "layout", label: "Séparateur", icon: "―", container: false,
    defaultProps: {}, props: [],
  },
  SeparatorText: {
    category: "layout", label: "Séparateur texte", icon: "―", container: false,
    defaultProps: { label: "Titre" }, props: [P_LABEL],
  },
  Spacing: {
    category: "layout", label: "Espacement", icon: "↕️", container: false,
    defaultProps: { amount: 0.035 }, props: [
      { key: "amount", label: "Hauteur", kind: "num", default: 0.035 },
    ],
  },
  NewLine: {
    category: "layout", label: "Retour ligne", icon: "⏎", container: false,
    defaultProps: {}, props: [],
  },
  Dummy: {
    category: "layout", label: "Espaceur", icon: "⬜", container: false,
    defaultProps: { size: [0.2, 0.2] }, props: [
      { key: "size", label: "Taille [w, h]", kind: "vec2", default: [0.2, 0.2] },
    ],
  },
};

// Shared "bind to state" property is declared above as P_STATE.
function widgetMeta(type) {
  return WIDGETS[type];
}

function deepClone(o) {
  return o === undefined ? undefined : JSON.parse(JSON.stringify(o));
}

// Create a fresh node instance for a given widget type.
let _idCounter = 0;
function uid(prefix) {
  _idCounter += 1;
  return (prefix || "n") + "_" + Date.now().toString(36) + "_" + _idCounter.toString(36);
}

function createNode(type) {
  const meta = WIDGETS[type];
  if (!meta) throw new Error("Unknown widget type: " + type);
  const props = {};
  // Nested keys ("options.size") must be stored nested, so getProp/setProp agree.
  for (const p of meta.props) {
    const d = getProp(meta.defaultProps, p.key);
    let v;
    if (d !== undefined) v = deepClone(d);
    else if (p.default !== undefined) v = deepClone(p.default);
    else v = defaultForKind(p.kind);
    setProp(props, p.key, v);
  }
  // also include state if declared
  if (meta.props.some(p => p.key === "state")) {
    props.state = "";
  }
  // Default texts follow the interface language (only the defaults: a text typed later is kept as typed).
  translateDefaults(props);
  return {
    id: uid(type.toLowerCase()),
    type,
    props,
    children: meta.container ? [] : undefined,
  };
}

// Replaces the French default texts of a new node by their translation (see i18n.js).
function translateDefaults(value) {
  const tr = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      if (typeof v === "string") value[i] = tr(v);
      else if (v && typeof v === "object") translateDefaults(v);
    });
  } else if (value && typeof value === "object") {
    Object.keys(value).forEach((k) => {
      const v = value[k];
      if (typeof v === "string") value[k] = tr(v);
      else if (v && typeof v === "object") translateDefaults(v);
    });
  }
  return value;
}

function defaultForKind(kind) {
  switch (kind) {
    case "str": return "";
    case "num": return 0;
    case "bool": return false;
    case "arr": return [];
    case "color3": return [255, 255, 255];
    case "color4": return [255, 255, 255, 1];
    case "vec2": return [0, 0];
    case "vec3": return [0, 0, 0];
    case "vec4": return [0, 0, 0, 0];
    case "code": return "";
    case "enum": return undefined;
    default: return "";
  }
}

// Resolve a possibly-nested prop key ("options.size") on a props object.
function getProp(props, key) {
  if (key.indexOf(".") === -1) return props[key];
  return key.split(".").reduce((o, k) => (o == null ? o : o[k]), props);
}
function setProp(props, key, value) {
  if (key.indexOf(".") === -1) { props[key] = value; return; }
  const parts = key.split(".");
  let o = props;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof o[parts[i]] !== "object" || o[parts[i]] === null) o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}

// Short French descriptions shown in the palette (tooltip + search).
const DESCRIPTIONS = {
  Window: "Fenêtre principale déplaçable et redimensionnable", Child: "Zone à fond optionnel, taille fixe",
  Group: "Regroupe des éléments sans mise en forme", Row: "Place les enfants sur une même ligne",
  Indent: "Décale les enfants vers la droite", Disabled: "Grise et désactive les enfants",
  ItemWidth: "Fixe la largeur des champs suivants", StyleColor: "Change une couleur de l'interface",
  StyleVar: "Change une variable de style (arrondis, marges)", Tree: "Nœud repliable avec enfants",
  Section: "Section repliable (CollapsingHeader)", TabBar: "Conteneur d'onglets", Tab: "Un onglet d'une barre d'onglets",
  MenuBar: "Barre de menus en haut de la fenêtre", Text: "Texte simple", TextColored: "Texte de couleur personnalisée",
  TextDisabled: "Texte grisé", TextWrapped: "Texte qui revient à la ligne", BulletText: "Texte précédé d'une puce",
  Bullet: "Simple puce", Tooltip: "Infobulle au survol", Button: "Bouton cliquable",
  SmallButton: "Petit bouton compact", ArrowButton: "Bouton flèche", InvisibleButton: "Zone cliquable invisible",
  ImageButton: "Bouton avec icône", ColorButton: "Pastille de couleur cliquable", Checkbox: "Case à cocher liée à une variable",
  RadioButton: "Bouton radio", ProgressBar: "Barre de progression", SliderFloat: "Curseur à valeurs décimales",
  SliderInt: "Curseur à valeurs entières", DragFloat: "Champ à glisser (décimal)", DragInt: "Champ à glisser (entier)",
  InputText: "Champ de saisie texte", InputInt: "Champ de saisie entier", InputFloat: "Champ de saisie décimal",
  ColorEdit3: "Sélecteur de couleur RGB", ColorEdit4: "Sélecteur de couleur RGBA", ColorPicker4: "Pipette de couleur",
  Combo: "Liste déroulante", ListBox: "Liste de choix visible", Selectable: "Élément sélectionnable de liste",
  PlotLines: "Graphique en courbe", PlotHistogram: "Graphique en barres", Separator: "Ligne de séparation",
  SeparatorText: "Séparateur avec titre", Spacing: "Espace vertical", NewLine: "Saut de ligne", Dummy: "Espace de taille fixe",
};

// Which widgets get which colour. Text: the element draws text. Box: the element draws a box or a bar.
// Invisible elements (Spacing, NewLine, Dummy, InvisibleButton, Group, Row...) have no colour to change.
const TEXT_TYPES = new Set(["Window", "Section", "Tree", "Tab", "MenuBar", "Text", "TextDisabled", "TextWrapped",
  "BulletText", "Bullet", "Tooltip", "Button", "SmallButton", "ArrowButton", "ImageButton", "Checkbox", "RadioButton",
  "SliderFloat", "SliderInt", "DragFloat", "DragInt", "InputText", "InputInt", "InputFloat", "Combo", "ListBox",
  "ColorEdit3", "ColorEdit4", "ColorPicker4", "Selectable", "PlotLines", "PlotHistogram", "SeparatorText"]);
const BOX_TYPES = new Set(["Window", "Child", "Section", "Tree", "Tab", "MenuBar", "Button", "SmallButton", "ArrowButton",
  "ImageButton", "Checkbox", "RadioButton", "SliderFloat", "SliderInt", "DragFloat", "DragInt", "InputText", "InputInt",
  "InputFloat", "Combo", "ListBox", "ColorEdit3", "ColorEdit4", "ColorPicker4", "Selectable", "ProgressBar",
  "PlotLines", "PlotHistogram", "Separator", "SeparatorText"]);
// Main theme role of the box and of the text of each element: what the swatch shows when no colour is set.
const BOX_ROLE = {
  Window: "win", Child: "panel", Section: "title", Tree: "title", Tab: "title", MenuBar: "title",
  Separator: "sep", SeparatorText: "sep", ProgressBar: "track", PlotLines: "track", PlotHistogram: "track",
  Button: "btn", SmallButton: "btn", ArrowButton: "btn", ImageButton: "btn",
  Selectable: "field", Checkbox: "field", RadioButton: "field", InputText: "field", InputInt: "field",
  InputFloat: "field", Combo: "field", ListBox: "field", ColorEdit3: "field", ColorEdit4: "field",
  ColorPicker4: "field", SliderFloat: "field", SliderInt: "field", DragFloat: "field", DragInt: "field",
};
for (const t of Object.keys(WIDGETS)) {
  const add = [];
  if (TEXT_TYPES.has(t)) add.push(Object.assign({}, P_TEXTCOLOR, { fallback: t === "TextDisabled" ? "dim" : "text" }));
  if (BOX_TYPES.has(t)) {
    const bg = Object.assign({}, P_BGCOLOR, { fallback: BOX_ROLE[t] || "win" });
    // A window has two zones: its body (bgColor) and its title bar (titleBgColor).
    if (t === "Window") bg.label = "Couleur du corps";
    add.push(bg, P_BGALPHA);
  }
  if (t === "Window") add.push(P_TITLEBG);
  // Keep the element's own props first; add the colour options only where they are missing.
  if (add.length) WIDGETS[t].props = WIDGETS[t].props.concat(add.filter((p) => !WIDGETS[t].props.some((q) => q.key === p.key)));
}

window.BUI_WIDGETS = { CATEGORIES, WIDGETS, DESCRIPTIONS, widgetMeta, createNode, getProp, setProp, uid };
