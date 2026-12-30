// Colour palettes: 14 presets; every role takes its palette colour unchanged; the text is light,
// or white when the light text is too dark for a text role.
const test = require("node:test");
const assert = require("node:assert/strict");
const { P } = require("./helpers");
const PAL = require("../assets/palettes.js");

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

test("there are 14 presets of 5 colours", () => {
  assert.equal(PAL.PRESETS.length, 14);
  PAL.PRESETS.forEach((p) => assert.equal(p.length, 5));
});

test("a palette gives every theme key a valid colour", () => {
  const theme = PAL.themeFromPalette(PAL.PRESETS[0]);
  Object.keys(P.DEFAULT_THEME).forEach((k) => assert.match(theme[k], /^#[0-9a-f]{6}$/, k));
});

test("every palette applies its colours to all roles, unchanged", () => {
  PAL.PRESETS.forEach((p) => {
    const theme = PAL.themeFromPalette(p);
    Object.keys(PAL.ROLE_SLOT).forEach((r) => {
      assert.equal(theme[r], p[PAL.ROLE_SLOT[r]].toLowerCase(), r);
    });
  });
});

test("the text is light (TEXT), or white when TEXT is too dark for a text role", () => {
  PAL.PRESETS.forEach((p) => {
    const theme = PAL.themeFromPalette(p);
    const tooDark = PAL.TEXT_ROLES.some((r) => PAL.contrast(PAL.TEXT, theme[r]) < PAL.MIN_CONTRAST);
    assert.equal(theme.text, tooDark ? "#ffffff" : PAL.TEXT, "text " + theme.text);
    assert.ok(lum(theme.dim) > 0.5, "dim " + theme.dim);
  });
});

test("a palette must have 5 valid colours", () => {
  assert.throws(() => PAL.themeFromPalette(["#fff"]));
});
