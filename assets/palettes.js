/* Bloxd UI Editor — colour palettes (pure logic, no DOM).
 * A palette is 5 colours, from the lightest to the darkest. Applying one sets the theme roles
 * (gui.theme). Every role keeps its palette colour; only the text turns white when it is too dark
 * for the palette colour. Every colour stays editable afterwards in Settings > Colours.
 * Exposes window.BUI_PALETTES (and module.exports when loaded by Node tests).
 */
(function (root) {
  "use strict";

  // The predefined palettes, from the lightest to the darkest colour, in the order of the list.
  // Palettes that look 90% alike or more were left out.
  const PRESETS = [
    ["#d1dbe4", "#a3b7ca", "#7593af", "#476f95", "#194a7a"],
    ["#f50538", "#b6042a", "#79021c", "#3d010e", "#000000"],
    ["#e88bb3", "#b17aa2", "#7b6992", "#445881", "#0d4771"],
    ["#5e87f5", "#4e69c3", "#3d4b91", "#2d2c5e", "#1d0e2c"],
    ["#af92b5", "#8b7991", "#6f597a", "#624b6e", "#503d5c"],
    ["#f29f05", "#f28705", "#bf5b04", "#8c4820", "#592c1c"],
    ["#f68aa2", "#cf6d93", "#a85183", "#813474", "#5a1765"],
    ["#e9fc19", "#c4e21a", "#a0c81c", "#7bad1d", "#56931f"],
    ["#ffffff", "#bdc2cd", "#7e879e", "#3f4c6e", "#00113e"],
  ];

  // Which palette colour (index 0 = lightest) each theme role takes.
  const ROLE_SLOT = {
    win: 4, title: 3, panel: 3, btn: 2, btnHover: 1, sel: 1, field: 3,
    fill: 1, track: 3, sep: 2, off: 3,
  };
  // Roles that carry text (their colour decides whether the text turns white).
  const TEXT_ROLES = ["win", "title", "panel", "btn", "btnHover", "sel", "field", "off"];
  // The text is always light, so it stays readable in Bloxd (dark text becomes unreadable there).
  const TEXT = "#e6eefc";
  const WHITE = "#ffffff";
  const DIM = "#c4cbd9";
  const MIN_CONTRAST = 4.5;

  const HEX = /^#[0-9a-fA-F]{6}$/;
  function lum(hex) {
    const c = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  // The theme (every key of gui.theme) for a 5-colour palette. Every role takes its palette colour, as it is.
  // Only the text changes: it is white when the light text (TEXT) is too dark for a text role's colour
  // (contrast below MIN_CONTRAST), otherwise it stays light (TEXT).
  function themeFromPalette(colours) {
    if (!Array.isArray(colours) || colours.length !== 5 || !colours.every((c) => HEX.test(c))) {
      throw new Error("a palette has 5 colours (#rrggbb)");
    }
    const low = colours.map((c) => c.toLowerCase());
    const theme = {};
    Object.keys(ROLE_SLOT).forEach((role) => {
      theme[role] = low[ROLE_SLOT[role]];
    });
    const tooDark = TEXT_ROLES.some((r) => contrast(TEXT, theme[r]) < MIN_CONTRAST);
    theme.text = tooDark ? WHITE : TEXT;
    theme.dim = DIM;
    return theme;
  }

  const api = { PRESETS, ROLE_SLOT, TEXT_ROLES, TEXT, WHITE, MIN_CONTRAST, themeFromPalette, contrast };
  root.BUI_PALETTES = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
