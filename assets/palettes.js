/* Bloxd UI Editor — colour palettes (pure logic, no DOM).
 * A palette is 5 colours, from the lightest to the darkest. Applying one sets the theme roles
 * (gui.theme). The text is always light; a text role keeps its colour when the palette colour is
 * too light for it. Every colour stays editable afterwards in Settings > Colours.
 * Exposes window.BUI_PALETTES (and module.exports when loaded by Node tests).
 */
(function (root) {
  "use strict";

  // The predefined palettes, in the order of the list.
  const PRESETS = [
    ["#D3DDF1", "#B0BDD5", "#93A8BD", "#6B90A3", "#52767D"],
    ["#CBEFFB", "#B3D9ED", "#9FBDDC", "#8EA8CD", "#7183B6"],
    ["#C7E7EE", "#ADC9DA", "#8BA9BF", "#65809A", "#4E627D"],
    ["#D2DCF5", "#AEC1DA", "#859DB8", "#6392A7", "#4C7B83"],
    ["#2D77B0", "#2B468F", "#312370", "#2F114F", "#340533"],
    ["#C0C2FF", "#8688ED", "#5368D2", "#2438A8", "#1A217C"],
    ["#B240A5", "#5E248B", "#281878", "#0D125E", "#00223A"],
    ["#D2DAEA", "#B3BFD0", "#92A6B7", "#748999", "#54757B"],
    ["#73D2F3", "#58D5E8", "#47D5D8", "#2DB9A8", "#159577"],
    ["#1E79BD", "#1F338F", "#2B1B73", "#320B59", "#34003A"],
    ["#D0EEF7", "#B8D4E6", "#A1BCD5", "#8FA5C8", "#7789B6"],
    ["#D4E5E8", "#BAC9D0", "#9AA7B4", "#728293", "#5B6276"],
    ["#914F93", "#573984", "#3B2B69", "#1A1E4D", "#002538"],
    ["#70CAEF", "#53D3E8", "#49DAD8", "#22AFA1", "#0B9074"],
  ];

  // Which palette colour (index 0 = lightest) each theme role takes.
  const ROLE_SLOT = {
    win: 4, title: 3, panel: 3, btn: 2, btnHover: 1, sel: 1, field: 3,
    fill: 1, track: 3, sep: 2, off: 3,
  };
  // Roles that carry text: they take a palette colour only when the light text reads on it.
  const TEXT_ROLES = ["win", "title", "panel", "btn", "btnHover", "sel", "field", "off"];
  // The text is always light, so it stays readable in Bloxd (dark text becomes unreadable there).
  const TEXT = "#e6eefc";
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

  // The theme (every key of gui.theme) for a 5-colour palette. `base` is the current theme: a text
  // role whose palette colour is too light for the light text keeps its base colour.
  // Returns the theme and the list of roles that kept their base colour.
  // A colour that the light text can be read on: the colour is darkened step by step until the contrast
  // reaches MIN_CONTRAST (it keeps its hue, so the palette still shows).
  function readableFor(hex) {
    let c = hex;
    for (let i = 0; i < 60 && contrast(TEXT, c) < MIN_CONTRAST; i++) {
      c = "#" + [1, 3, 5].map((k) => Math.round(parseInt(c.substr(k, 2), 16) * 0.92).toString(16).padStart(2, "0")).join("");
    }
    return c;
  }
  function themeFromPalette(colours, base) {
    if (!Array.isArray(colours) || colours.length !== 5 || !colours.every((c) => HEX.test(c))) {
      throw new Error("a palette has 5 colours (#rrggbb)");
    }
    const low = colours.map((c) => c.toLowerCase());
    const theme = {};
    const kept = [];
    Object.keys(ROLE_SLOT).forEach((role) => {
      const c = low[ROLE_SLOT[role]];
      theme[role] = TEXT_ROLES.includes(role) ? readableFor(c) : c;
    });
    theme.text = TEXT;
    theme.dim = DIM;
    return { theme, kept };
  }

  const api = { PRESETS, ROLE_SLOT, TEXT_ROLES, TEXT, MIN_CONTRAST, themeFromPalette, contrast };
  root.BUI_PALETTES = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
