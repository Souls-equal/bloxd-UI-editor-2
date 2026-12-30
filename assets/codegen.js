/* Bloxd UI Editor — Code generator.
 * Turns the editor's UI tree into a Bloxd World Code entry file (index.js) that
 * uses the uiLib library (ui.js, next to it: the uiLib file). Layout comes from
 * uilib-layout.js; this file only writes the calls.
 */
(function () {
  const { layoutProject, sanitizeName, SCREEN } = window.BUI_UILIB_LAYOUT;
  // Name the generated script imports the library under (the file is named ui.js in the game).
  const LIB_FILE = "ui.js";
  const LIB_VERSION = "1.2.1";
  const IND = "  ";
  // Texts of the generated script follow the interface language (see i18n.js).
  const tr = (s) => (window.BUI_I18N ? window.BUI_I18N.T(s) : s);

  const num = (v) => String(Math.round(v * 10) / 10);

  // A value is a literal, or { js } for an expression read from `data` at each redraw.
  function expr(v) {
    if (v && typeof v === "object" && "js" in v) return v.js;
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number") return num(v);
    return "undefined";
  }

  function indentBody(code, pad) {
    return String(code).split("\n").map((l) => pad + l).join("\n");
  }

  function emitItem(it, pad) {
    const pre = it.cond ? `if (${it.cond}) ` : "";
    const inner = pad + IND;
    if (it.t === "text") {
      const o = [`x: ${num(it.x)}`, `y: ${num(it.y)}`, `size: ${it.size}`, `color: ${expr(it.color)}`];
      if (it.align) o.push(`align: ${JSON.stringify(it.align)}`);
      return `${pad}${pre}ui.text(${expr(it.text)}, { ${o.join(", ")} });`;
    }
    if (it.t === "box") {
      const o = [`x: ${num(it.x)}`, `y: ${num(it.y)}`, `width: ${expr(it.w)}`, `height: ${num(it.h)}`];
      if (it.color) o.push(`color: ${expr(it.color)}`);
      if (it.hover) o.push(`hover: ${JSON.stringify(it.hover)}`);
      if (it.click) o.push(`onClick: () => {\n${indentBody(it.click, inner + IND)}\n${inner}}`);
      if (it.opens) o.push(`opens: ${JSON.stringify(it.opens)}`);
      return `${pad}${pre}ui.box({\n${o.map((l) => inner + l).join(",\n")}\n${pad}});`;
    }
    if (it.t === "input") {
      return `${pad}${pre}ui.input({\n` +
        `${inner}x: ${num(it.x)}, y: ${num(it.y)}, width: ${num(it.w)}, height: ${num(it.h)}, color: ${expr(it.color)},\n` +
        `${inner}onText: (message) => {\n${indentBody(it.onText, inner + IND)}\n${inner}}\n${pad}});`;
    }
    return "";
  }

  function emitPage(p) {
    const body = p.items.map((it) => emitItem(it, IND + IND)).join("\n");
    return `uiLib.page(${JSON.stringify(p.id)}, (ui, playerId) => {\n` +
      `${IND}const data = dataOf(playerId);\n${body}\n});`;
  }

  function quality(project) {
    const q = project.gui && project.gui.quality;
    return Number.isInteger(q) && q >= 1 && q <= 10 ? q : 3;
  }

  // Warnings about editor widgets that uiLib cannot show, for the script header.
  function warningsOf(project) {
    return layoutProject(project).warnings;
  }

  function generate(project) {
    const name = project.name || tr("Mon interface Bloxd");
    const laid = layoutProject(project);
    const first = laid.pages[0].id;

    const init = Object.keys(laid.state)
      .map((k) => `    ${k}: ${JSON.stringify(laid.state[k] === undefined ? null : laid.state[k])},`)
      .join("\n");
    const notes = laid.warnings.map((w) => `//  - ${w}`).join("\n");

    return `// ============================================================
//  ${name}
//  ${tr("Généré par Bloxd UI Editor")} (uiLib ${LIB_VERSION})
//  ${tr("Fichier requis :")} ${LIB_FILE} ${tr("à côté de ce fichier (World Code, plusieurs fichiers).")}
//  ${tr("Colle ce script dans index.js, puis tape /ui en jeu.")}
${notes ? "//\n//  " + tr("Non pris en charge par uiLib :") + "\n" + notes + "\n" : ""}// ============================================================

import { uiLib } from "./${LIB_FILE}";

uiLib.setup({ quality: ${quality(project)} });

// ${tr("Valeurs affichées et modifiées par l'interface, un jeu par joueur.")}
const appState = {};
function dataOf(playerId) {
  if (!appState[playerId]) {
    appState[playerId] = {
${init}
    };
  }
  return appState[playerId];
}

${laid.pages.map(emitPage).join("\n\n")}

// Windows closed with their cross come back when the ui opens again.
const WINDOW_KEYS = ${JSON.stringify(laid.windowKeys)};
function resetWindows(playerId) {
  const data = dataOf(playerId);
  for (const k of WINDOW_KEYS) data[k] = false;
}

playerCommand = (playerId, command) => {
  if (command.trim() !== "ui") return;
  if (uiLib.isOpen(playerId)) uiLib.close(playerId);
  else {
    resetWindows(playerId);
    uiLib.open(playerId, ${JSON.stringify(first)});
  }
  return true;
};

tick = () => {
  uiLib.tick();
};

onPlayerJoin = (playerId) => {
  uiLib.onPlayerJoin(playerId);
};

onPlayerLeave = (playerId) => {
  uiLib.onPlayerLeave(playerId);
  delete appState[playerId];
};

onPlayerClick = (playerId, wasAltClick) => {
  uiLib.onPlayerClick(playerId, wasAltClick);
};

onPlayerClickUp = (playerId) => {
  uiLib.onPlayerClickUp(playerId);
};

onPlayerChat = (playerId, message) => {
  if (uiLib.onPlayerChat(playerId, message)) return false;
};
`;
  }

  // Kept for the editor and the tests: names of the state values a project uses.
  function collectState(root) {
    const laid = layoutProject({ root });
    return new Map(Object.entries(laid.state));
  }

  window.BUI_CODEGEN = { generate, collectState, sanitizeName, warnings: warningsOf, LIB_FILE, SCREEN };
})();
