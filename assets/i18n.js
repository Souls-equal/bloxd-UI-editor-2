/* Interface language: French (default) or English.
 * Keys are the French source texts; EN gives their English. T(text) translates a string built in code;
 * apply(root) translates the static text and attributes of the page. The choice is kept in localStorage. */
(function (root) {
  "use strict";
  const EN = {
 " : nombre attendu": " : number expected",
 " : nombres attendus": " : numbers expected",
 " : valeurs RGB entre 0 et 255": " : RGB values between 0 and 255",
 " nombres attendus": " numbers expected",
 " nombres séparés par des virgules": " numbers separated by commas",
 " téléchargé": " downloaded",
 " » dans le code": " » in the code",
 " » dupliqué": " » duplicated",
 " » et ses ": " » and its ",
 " » inconnue": " » unknown",
 " élément(s)": " element(s)",
 "Action (code)": "Action (code)",
 "Afficher ce menu (ou y déposer un élément)": "Show this menu (or drop an element on it)",
 "Annuler (Ctrl+Z)": "Undo (Ctrl+Z)",
 "Aperçu": "Preview",
 "Aperçu · clic droit + clic gauche pour quitter": "Preview · right + left click to exit",
 "Aperçu · deux doigts posés ensemble pour quitter": "Preview · place two fingers together to exit",
 "Apparence": "Appearance",
 "Appui long : menu · Glisser : déplacer · Deux doigts : quitter l'aperçu": "Long press: menu · Drag: move · Two fingers: exit preview",
 "Arbre": "Tree",
 "Aucun autre menu.": "No other menu.",
 "Aucun emplacement pour cet élément": "No place for this element",
 "Aucun élément ne correspond.": "No element matches.",
 "Avancé": "Advanced",
 "Barre d'onglets": "Tab bar",
 "Barre de menu": "Menu bar",
 "Barre de menus en haut de la fenêtre": "Menu bar at the top of the window",
 "Barre de progression": "Progress bar",
 "Bouton": "Button",
 "Bouton avec icône": "Image button",
 "Bouton cliquable": "Clickable button",
 "Bouton couleur": "Color button",
 "Bouton flèche": "Arrow button",
 "Bouton image": "Image button",
 "Bouton invisible": "Invisible button",
 "Bouton radio": "Radio button",
 "Boutons": "Buttons",
 "Boîte de liste": "List box",
 "Case à cocher": "Checkbox",
 "Case à cocher liée à une variable": "Checkbox bound to a variable",
 "Centre de la fenêtre, origine au centre de l'écran (y vers le haut)": "Window center, origin at the screen center (y up)",
 "Champ de saisie décimal": "Decimal input field",
 "Champ de saisie entier": "Integer input field",
 "Champ de saisie texte": "Text input field",
 "Champ à glisser (décimal)": "Drag field (decimal)",
 "Champ à glisser (entier)": "Drag field (integer)",
 "Change de page au clic. Remplace le code du clic.": "Changes page on click. Replaces the click code.",
 "Change une couleur de l'interface": "Changes an interface color",
 "Change une variable de style (arrondis, marges)": "Changes a style variable (rounding, margins)",
 "Cible": "Target",
 "Clic droit : menu · Clic gauche : propriétés · Ctrl+Z : annuler": "Right click: menu · Left click: properties · Ctrl+Z: undo",
 "Cliquer": "Click",
 "Coché": "Checked",
 "Code": "Code",
 "Code Bloxd": "Bloxd code",
 "Code JavaScript invalide : ": "Invalid JavaScript code: ",
 "Code copié": "Code copied",
 "Comportement": "Behavior",
 "Conteneur d'onglets": "Tab container",
 "Conteneurs": "Containers",
 "Copie impossible": "Copy failed",
 "Copier": "Copy",
 "Copié : ": "Copied: ",
 "Couleur": "Color",
 "Couleur RGB": "RGB color",
 "Couleur RGBA": "RGBA color",
 "Couleur de style": "Style color",
 "Courbe": "Line plot",
 "Créer un nouveau projet ? Le projet actuel restera annulable avec Ctrl+Z.": "Create a new project? The current project can still be undone with Ctrl+Z.",
 "Curseur à valeurs décimales": "Slider with decimal values",
 "Curseur à valeurs entières": "Slider with integer values",
 "Direction": "Direction",
 "Drag (float)": "Drag (float)",
 "Drag (int)": "Drag (int)",
 "Décale les enfants vers la droite": "Indents children to the right",
 "Déplacement impossible ici": "Cannot move here",
 "Déplacer": "Move",
 "Déplaçable": "Movable",
 "Désactivé": "Disabled",
 "En unités monde (ex: 2.42 x 1.8)": "In world units (e.g. 2.42 x 1.8)",
 "English": "English",
 "Espace de taille fixe": "Fixed-size space",
 "Espace entre éléments": "Space between elements",
 "Espace vertical": "Vertical space",
 "Espacement": "Spacing",
 "Espaceur": "Spacer",
 "Ex: ['Fichier','Edition']": "e.g. ['File','Edit']",
 "Fenêtre": "Window",
 "Fenêtre avec titre et contenu": "Window with title and content",
 "Fenêtre principale déplaçable et redimensionnable": "Main window, movable and resizable",
 "Fermer (Échap)": "Close (Esc)",
 "Fichier invalide : ": "Invalid file: ",
 "Fichier projet invalide": "Invalid project file",
 "Fixe la largeur des champs suivants": "Sets the width of the following fields",
 "Fond [r,g,b,a]": "Background [r,g,b,a]",
 "Fraction (0-1)": "Fraction (0-1)",
 "Français": "Français",
 "Glisser pour redimensionner ; vers la droite pour masquer": "Drag to resize; to the right to hide",
 "Graphique en barres": "Bar chart",
 "Graphique en courbe": "Line chart",
 "Grise et désactive les enfants": "Greys out and disables children",
 "Grisé": "Greyed out",
 "Groupe": "Group",
 "Général": "General",
 "Hauteur": "Height",
 "Histogramme": "Histogram",
 "ID widget": "Widget ID",
 "ID « ": "ID « ",
 "Icône (texte)": "Icon (text)",
 "Identifiant unique (sinon auto)": "Unique ID (otherwise automatic)",
 "Imports : imgui.js et imguitree.js dans le même dossier": "Imports: imgui.js and imguitree.js in the same folder",
 "Index sélection": "Selected index",
 "Indice": "Hint",
 "Infobulle": "Tooltip",
 "Infobulle au survol": "Tooltip on hover",
 "JS exécuté au clic. 'data' = état du joueur.": "JS run on click. 'data' = player state.",
 "L'éditeur s'utilise en mode paysage (horizontal).": "The editor works in landscape mode.",
 "Lancer l'aperçu (ou clic droit → Preview)": "Start preview (or right click → Preview)",
 "Langue": "Language",
 "Largeur": "Width",
 "Largeur items": "Item width",
 "Largeur retrait": "Indent width",
 "Libellé": "Label",
 "Ligne (SameLine)": "Line (SameLine)",
 "Ligne de séparation": "Separator line",
 "Liste de choix visible": "Visible choice list",
 "Liste déroulante": "Dropdown",
 "Max": "Max",
 "Max doit être ≥ Min": "Max must be ≥ Min",
 "Menus": "Menus",
 "Menus : cliquer pour voir les autres": "Menus: click to see the others",
 "Min": "Min",
 "Mode édition": "Edit mode",
 "Mon interface Bloxd": "Mon interface Bloxd",
 "Ouvrir le menu": "Open menu",
 " élément(s) enfant(s) ?": " child element(s)?",
 "Nom dans l'état data[]. Vide = valeur fixe.": "Name in the data[] state. Empty = fixed value.",
 "Nom de variable corrigé en « ": "Variable name corrected to « ",
 "Nouveau": "New",
 "Nouveau projet": "New project",
 "Nœud repliable avec enfants": "Collapsible node with children",
 "Onglet": "Tab",
 "Opacité 0 à 1": "Opacity 0 to 1",
 "Optionnel": "Optional",
 "Options": "Options",
 "Options de fenêtre manquantes": "Window options missing",
 "Ouvert par défaut": "Open by default",
 "Ouverte": "Open",
 "Ouvrir": "Open",
 "Ouvrir la page": "Open page",
 "Ouvrir le menu": "Open menu",
 "Ouvrir un projet JSON": "Open a JSON project",
 "Panneau enfant": "Child panel",
 "Paramètres": "Settings",
 "Réinitialiser le zoom": "Reset zoom",
 "Pas": "Step",
 "Pastille de couleur cliquable": "Clickable color swatch",
 "Petit bouton": "Small button",
 "Petit bouton compact": "Compact small button",
 "Pipette couleur": "Color picker",
 "Pipette de couleur": "Color picker",
 "Place les enfants sur une même ligne": "Places children on the same line",
 "Position [x, y]": "Position [x, y]",
 "Projet (.json)": "Project (.json)",
 "Projet ouvert : ": "Project opened: ",
 "Projet téléchargé": "Project downloaded",
 "Propriétés": "Properties",
 "Puce": "Bullet",
 "RGB": "RGB",
 "RGBA": "RGBA",
 "Rechercher…": "Search…",
 "Redimensionnable": "Resizable",
 "Regroupe des éléments sans mise en forme": "Groups elements without styling",
 "Repliable": "Collapsible",
 "Retour ligne": "Line break",
 "Retrait": "Indent",
 "Rien à coller : utilisez Copy d'abord": "Nothing to paste: use Copy first",
 "Rétablir (Ctrl+Y)": "Redo (Ctrl+Y)",
 "Saisie (float)": "Input (float)",
 "Saisie (int)": "Input (int)",
 "Saisie texte": "Text input",
 "Sans bordure": "No border",
 "Saut de ligne": "New line",
 "Sauvegarde automatique impossible (stockage plein)": "Automatic save failed (storage full)",
 "Script Bloxd": "Bloxd script",
 "Script Bloxd (.js)": "Bloxd script (.js)",
 "Script téléchargé": "Script downloaded",
 "Section repliable": "Collapsing section",
 "Section repliable (CollapsingHeader)": "Collapsing section (CollapsingHeader)",
 "Simple puce": "Simple bullet",
 "Slider (float)": "Slider (float)",
 "Slider (int)": "Slider (int)",
 "Suppr": "Del",
 "Supprimer": "Delete",
 "Supprimer « ": "Delete « ",
 "Survolez un élément pour voir sa description.": "Hover an element to see its description.",
 "Sélecteur de couleur RGB": "RGB color picker",
 "Sélecteur de couleur RGBA": "RGBA color picker",
 "Sélectionnable": "Selectable",
 "Sélectionnez un élément à copier": "Select an element to copy",
 "Sélectionnez un élément à dupliquer": "Select an element to duplicate",
 "Sélectionné": "Selected",
 "Séparateur": "Separator",
 "Séparateur avec titre": "Separator with title",
 "Séparateur texte": "Text separator",
 "Taille : largeur et hauteur doivent être > 0": "Size: width and height must be > 0",
 "Taille [w, h]": "Size [w, h]",
 "Texte": "Text",
 "Texte affiché": "Displayed text",
 "Texte coloré": "Colored text",
 "Texte de couleur personnalisée": "Custom-colored text",
 "Texte grisé": "Greyed-out text",
 "Texte précédé d'une puce": "Text preceded by a bullet",
 "Texte qui revient à la ligne": "Text that wraps",
 "Texte simple": "Plain text",
 "Texte wrappé": "Wrapped text",
 "Texte à puce": "Bullet text",
 "Texte…": "Text…",
 "Titre": "Title",
 "Tournez votre appareil": "Rotate your device",
 "Type de widget inconnu : ": "Unknown widget type: ",
 "Télécharger : projet JSON, script JS, imgui.js ou imguitree.js": "Download: JSON project, JS script, imgui.js or imguitree.js",
 "Télécharger ▾": "Download ▾",
 "Un onglet d'une barre d'onglets": "A tab of a tab bar",
 "Valeur": "Value",
 "Valeur option": "Option value",
 "Valeurs": "Values",
 "Valeurs & saisie": "Values & input",
 "Variable": "Variable",
 "Variable d'état": "State variable",
 "Variable de style": "Style variable",
 "Visible": "Visible",
 "Vitesse": "Speed",
 "Voir le script Bloxd": "View the Bloxd script",
 "Zone cliquable invisible": "Invisible clickable area",
 "Zone à fond optionnel, taille fixe": "Optional background area, fixed size",
 "code JavaScript invalide : ": "invalid JavaScript code: ",
 "data.counter++": "data.counter++",
 "ex: vitesse": "e.g. speed",
 "nombre attendu": "number expected",
 "nombres attendus": "numbers expected",
 "valeur « ": "value « ",
 "» dans le code": "» in the code",
 "Édition": "Edit",
 "Élément sélectionnable de liste": "Selectable list item",
 "élément(s) enfant(s)": "child element(s)",
 "— aucun (utiliser le code) —": "— none (use code) —",
 "↑ avant « ": "↑ before « ",
 "→ dans « ": "→ inside « ",
 "→ menu « ": "→ menu « ",
 "↓ après « ": "↓ after « "
};
  const KEY = "bui_lang";
  const SKIP = "#screen, #pageBtn, #pageBar, #inspector, #ctxMenu, #addList, #addPeek, #codeOut, #toast, #dragGhost, script, style";
  let lang = "fr";
  try { if (localStorage.getItem(KEY) === "en") lang = "en"; } catch (e) { /* storage unavailable */ }
  const listeners = [];
  const textOrig = new WeakMap();
  const attrOrig = new WeakMap();
  const ATTRS = ["title", "placeholder", "aria-label"];

  function T(s) {
    return lang === "en" && Object.prototype.hasOwnProperty.call(EN, s) ? EN[s] : s;
  }
  function skipped(node) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !!(el && el.closest && el.closest(SKIP));
  }
  function apply(top) {
    const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const node of texts) {
      if (skipped(node)) continue;
      const orig = textOrig.has(node) ? textOrig.get(node) : node.nodeValue;
      textOrig.set(node, orig);
      const trimmed = orig.trim();
      if (!trimmed) continue;
      const next = lang === "en" && Object.prototype.hasOwnProperty.call(EN, trimmed) ? EN[trimmed] : trimmed;
      node.nodeValue = orig.replace(trimmed, next);
    }
    top.querySelectorAll("[title], [placeholder], [aria-label]").forEach((el) => {
      if (el.closest && el.closest(SKIP)) return;
      const saved = attrOrig.get(el) || {};
      ATTRS.forEach((a) => {
        if (!el.hasAttribute(a)) return;
        if (!(a in saved)) saved[a] = el.getAttribute(a);
        const trimmed = saved[a].trim();
        const next = lang === "en" && Object.prototype.hasOwnProperty.call(EN, trimmed) ? EN[trimmed] : saved[a];
        el.setAttribute(a, next);
      });
      attrOrig.set(el, saved);
    });
    document.documentElement.lang = lang;
  }
  function getLanguage() { return lang; }
  function setLanguage(next) {
    if (next !== "fr" && next !== "en") return;
    if (next === lang) return;
    lang = next;
    try { localStorage.setItem(KEY, lang); } catch (e) { /* storage unavailable */ }
    apply(document.body);
    listeners.forEach((fn) => fn(lang));
  }
  function onChange(fn) { listeners.push(fn); }

  root.BUI_I18N = { T, apply, getLanguage, setLanguage, onChange };
})(typeof window !== "undefined" ? window : globalThis);
