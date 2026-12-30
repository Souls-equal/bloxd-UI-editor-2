/* Bloxd UI Editor — Code shared by the script generators (uiLib and ImGui).
 * The opening code of a menu and the global callbacks it can define. Pure functions, no DOM.
 * Exposes window.BUI_CODEGEN_SHARED (and module.exports when loaded by Node tests).
 */
(function (root) {
  "use strict";

  const IND = "  ";

  // Colour names accepted in a Widget Id colour (the same table is written into the generated script and the preview).
  const NAMED_COLORS = { red: "#ff0000", green: "#00ff00", blue: "#0000ff", white: "#ffffff", black: "#000000",
    yellow: "#ffff00", orange: "#ff8800", purple: "#800080", pink: "#ff69b4", gray: "#808080", grey: "#808080",
    cyan: "#00ffff", magenta: "#ff00ff", brown: "#8b4513" };

  // Helpers of the generated scripts that read the values written by the code of a widget (Widget Id).
  const LIVE_HELPERS = `const NAMED_COLORS = ${JSON.stringify(NAMED_COLORS)};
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
}`;

  function indentBody(code, pad) {
    return String(code).split("\n").map((l) => pad + l).join("\n");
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
  // openCall(playerIdExpr, menuIdLiteral) returns the JavaScript that opens a menu for a player.
  function emitMenuCode(pages, openCall) {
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
        `})((pid) => { ${openCall("pid", JSON.stringify(p.id))}; });`;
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

  const api = { indentBody, NAMED_COLORS, LIVE_HELPERS, GENERATED_CALLBACKS, callbacksOf, emitMenuCode };
  root.BUI_CODEGEN_SHARED = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
