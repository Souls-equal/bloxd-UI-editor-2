// Colour palettes: 14 presets, and a palette sets every theme key with a readable text colour.
const test = require("node:test");
const assert = require("node:assert/strict");
const { P } = require("./helpers");
const PAL = require("../assets/palettes.js");

test("there are 14 presets of 5 colours", () => {
  assert.equal(PAL.PRESETS.length, 14);
  PAL.PRESETS.forEach((p) => assert.equal(p.length, 5));
});

test("a palette gives every theme key a valid colour", () => {
  const theme = PAL.themeFromPalette(PAL.PRESETS[0]);
  Object.keys(P.DEFAULT_THEME).forEach((k) => assert.match(theme[k], /^#[0-9a-f]{6}$/, k));
});

test("the text colour is one of the two readable choices and differs from the window", () => {
  PAL.PRESETS.forEach((p) => {
    const t = PAL.themeFromPalette(p);
    assert.ok(["#e6eefc", "#111827"].includes(t.text));
    assert.notEqual(t.text, t.win);
  });
});

test("a palette must have 5 valid colours", () => {
  assert.throws(() => PAL.themeFromPalette(["#fff"]));
});
