// Loads the browser scripts (which attach to `window`) into Node for tests.
const path = require("path");
global.window = global.window || {};
const root = path.join(__dirname, "..", "assets");
require(path.join(root, "widgets.js"));
require(path.join(root, "project.js"));
require(path.join(root, "uilib-layout.js"));
require(path.join(root, "codegen-shared.js"));
require(path.join(root, "codegen.js"));
require(path.join(root, "codegen-imgui.js"));
module.exports = {
  W: window.BUI_WIDGETS,
  P: window.BUI_PROJECT,
  C: window.BUI_CODEGEN,
};
