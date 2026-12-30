// Colour palettes: 14 presets; the text is always light; a palette colour is used for a text role
// only when the light text reads on it (otherwise the role keeps its current colour).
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
  const { theme } = PAL.themeFromPalette(PAL.PRESETS[0], P.DEFAULT_THEME);
  Object.keys(P.DEFAULT_THEME).forEach((k) => assert.match(theme[k], /^#[0-9a-f]{6}$/, k));
});

test("the text is always light (never dark)", () => {
  PAL.PRESETS.forEach((p) => {
    const { theme } = PAL.themeFromPalette(p, P.DEFAULT_THEME);
    assert.ok(lum(theme.text) > 0.7, "text " + theme.text);
    assert.ok(lum(theme.dim) > 0.5, "dim " + theme.dim);
  });
});

test("a text role takes a palette colour only if the light text reads on it", () => {
  PAL.PRESETS.forEach((p) => {
    const { theme, kept } = PAL.themeFromPalette(p, P.DEFAULT_THEME);
    PAL.TEXT_ROLES.filter((r) => !kept.includes(r)).forEach((r) => {
      assert.ok(PAL.contrast(theme.text, theme[r]) >= PAL.MIN_CONTRAST, r + " " + theme[r]);
    });
  });
});

test("roles without text always take the palette colour", () => {
  PAL.PRESETS.forEach((p) => {
    const { theme } = PAL.themeFromPalette(p, P.DEFAULT_THEME);
    ["fill", "track", "sep"].forEach((r) => assert.equal(theme[r], p[PAL.ROLE_SLOT[r]].toLowerCase(), r));
  });
});

test("a palette must have 5 valid colours", () => {
  assert.throws(() => PAL.themeFromPalette(["#fff"], P.DEFAULT_THEME));
});

test("every palette changes the text roles, and light text stays readable on them", () => {
  PAL.PRESETS.forEach((p) => {
    const { theme, kept } = PAL.themeFromPalette(p, P.DEFAULT_THEME);
    assert.deepEqual(kept, [], "no role keeps its old colour");
    PAL.TEXT_ROLES.forEach((r) => {
      assert.ok(PAL.contrast(PAL.TEXT, theme[r]) >= PAL.MIN_CONTRAST, r + " " + theme[r]);
    });
  });
});
