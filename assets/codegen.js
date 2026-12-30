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
  // Colour names accepted in a Widget Id colour (the same table is written into the generated script and the preview).
  const NAMED_COLORS = { red: "#ff0000", green: "#00ff00", blue: "#0000ff", white: "#ffffff", black: "#000000",
    yellow: "#ffff00", orange: "#ff8800", purple: "#800080", pink: "#ff69b4", gray: "#808080", grey: "#808080",
    cyan: "#00ffff", magenta: "#ff00ff", brown: "#8b4513" };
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

  // The chat commands. The opening code of a menu runs first (it can return true to stop here); then each
  // menu's command toggles it: a second use closes the ui, like /ui.
  function emitPlayerCommand(pages) {
    const parts = [];
    const seen = new Set();
    pages.forEach((p) => {
      if (!/^[A-Za-z0-9_-]+$/.test(p.command || "") || seen.has(p.command)) return;
      seen.add(p.command);
      parts.push(`  if (command.trim() === ${JSON.stringify(p.command)}) {\n` +
        `    if (uiLib.isOpen(playerId)) uiLib.close(playerId);\n` +
        `    else {\n      resetWindows(playerId);\n      uiLib.open(playerId, ${JSON.stringify(p.id)});\n    }\n` +
        `    return true;\n  }`);
    });
    return `playerCommand = (playerId, command) => {\n${parts.join("\n")}\n};`;
  }

  // Callbacks that the generated script defines itself. Code of a menu may define them too (or others, e.g.
  // onPlayerPressedButton): it is merged with them, the menu's code running first.
  const GENERATED_CALLBACKS = ["playerCommand", "tick", "onPlayerJoin", "onPlayerLeave", "onPlayerClick", "onPlayerClickUp", "onPlayerChat"];
  // The callbacks a piece of code assigns: name = ... (not ==).
  function callbacksOf(code) {
    const names = [];
    const re = /(?:^|[^\w.$])((?:on[A-Z]\w*)|tick|playerCommand)\s*=(?!=)/gm;
    let m;
    while ((m = re.exec(code))) if (!names.includes(m[1])) names.push(m[1]);
    return names;
  }

  // The code of each menu (its Opening code property) runs in its own function, which returns the callbacks
  // it defines. Then every callback is wrapped: the menus' versions run first, then the generated one.
  // For playerCommand, a menu's version returning true stops there (the generated commands are not run).
  function emitMenuCode(pages) {
    const withCode = pages.filter((p) => p.openCode && p.openCode.trim());
    if (!withCode.length) return "";
    const all = [...GENERATED_CALLBACKS];
    const blocks = withCode.map((p, k) => {
      const names = callbacksOf(p.openCode);
      names.forEach((n) => { if (!all.includes(n)) all.push(n); });
      // playerId is the first argument of the callback being run (the player), as in Bloxd's callbacks.
      const declaresPlayer = /\b(let|const|var)\s+playerId\b/.test(p.openCode);
      const exported = [...names];
      return `// Code of menu ${k + 1} (openMenu(playerId) opens it).\n` +
        `const __menu${k} = (function (openMenu) {\n` +
        (declaresPlayer ? "" : `${IND}let playerId;\n`) +
        (names.length ? `${IND}let ${names.join(", ")};\n` : "") +
        `${indentBody(p.openCode, IND)}\n` +
        `${IND}return { ${[...exported, ...(declaresPlayer ? [] : ["__setPlayer: (p) => { playerId = p; }"])].join(", ")} };\n` +
        `})((pid) => { resetWindows(pid); uiLib.open(pid, ${JSON.stringify(p.id)}); });`;
    });
    const lines = [
      "// Code of the menus, merged with the callbacks above.",
      ...blocks,
      `const __menus = [${withCode.map((_, k) => "__menu" + k).join(", ")}];`,
      "function __runMenus(name, args) {",
      "  let stop = false;",
      "  for (const m of __menus) {",
      '    if (typeof m[name] !== "function") continue;',
      "    if (m.__setPlayer) m.__setPlayer(args[0]);",
      '    if (m[name](...args) === true && name === "playerCommand") stop = true;',
      "  }",
      "  return stop;",
      "}",
    ];
    all.forEach((name) => {
      lines.push(`const __prev_${name} = typeof ${name} === "function" ? ${name} : undefined;`,
        `${name} = (...args) => {`,
        `  if (__runMenus(${JSON.stringify(name)}, args)) return true;`,
        `  return __prev_${name} ? __prev_${name}(...args) : undefined;`,
        "};");
    });
    return lines.join("\n");
  }

  // Every page declares each Widget Id as a constant: the code of a widget can then write id.textColor, etc.
  function emitPage(p, ids) {
    const body = p.items.map((it) => emitItem(it, IND + IND)).join("\n");
    const decl = ids.map((id) => `${IND}const ${id} = data.__w.${id};`).join("\n");
    return `uiLib.page(${JSON.stringify(p.id)}, (ui, playerId) => {\n` +
      `${IND}const data = dataOf(playerId);\n${decl ? decl + "\n" : ""}${body}\n});`;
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
      // ${tr("Propriétés changées par le code des widgets (ID widget), par widget.")}
      __w: { ${laid.widgetIds.map((id) => `${id}: {}`).join(", ")} },
    };
  }
  return appState[playerId];
}

// ${tr("Valeurs modifiables des widgets (ID widget) : une couleur peut être un nom (red, blue...) ou #rrggbb.")}
const NAMED_COLORS = ${JSON.stringify(NAMED_COLORS)};
function liveColor(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const s = String(value).trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, s)) return NAMED_COLORS[s];
  return /^#[0-9a-f]{6}$/.test(s) ? s : fallback;
}
function liveText(value, fallback) {
  return value === undefined || value === null ? fallback : String(value);
}
// A number from the code of a widget (bar.fraction = 0.5); anything that is not a finite number keeps the fallback.
function liveNum(value, fallback) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && isFinite(n) ? n : fallback;
}

${laid.pages.map((p) => emitPage(p, laid.widgetIds)).join("\n\n")}

// Windows closed with their cross come back when the ui opens again.
const WINDOW_KEYS = ${JSON.stringify(laid.windowKeys)};
function resetWindows(playerId) {
  const data = dataOf(playerId);
  for (const k of WINDOW_KEYS) data[k] = false;
  // Changes made by the widgets' code go back to the design values (the same objects are kept).
  for (const id in data.__w) for (const p in data.__w[id]) delete data.__w[id][p];
}

${emitPlayerCommand(laid.pages)}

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

${emitMenuCode(laid.pages)}
`;
  }

  // Kept for the editor and the tests: names of the state values a project uses.
  function collectState(root) {
    const laid = layoutProject({ root });
    return new Map(Object.entries(laid.state));
  }

  window.BUI_CODEGEN = { generate, collectState, sanitizeName, warnings: warningsOf, LIB_FILE, SCREEN, NAMED_COLORS };
})();
