"use strict";
// Read-only documentation for the MCP client: generated from the editor's registry, so it stays exact.

const { engine } = require("./engine");
const { KIND_MEANING } = require("./tools");

const URIS = {
  elements: "bloxd-ui://reference/elements",
  properties: "bloxd-ui://reference/properties",
  code: "bloxd-ui://reference/code",
  widgetIds: "bloxd-ui://reference/widget-ids",
  workflow: "bloxd-ui://reference/workflow",
};

function elementsMarkdown(E) {
  const out = ["# Elements", "", "Generated from the editor's registry (widgets.js). Use the keys in element_add and element_update.", ""];
  const groups = [{ id: "menus", label: "Menus" }].concat(E.W.CATEGORIES);
  groups.forEach((g) => {
    const types = Object.keys(E.W.WIDGETS).filter((t) => E.W.WIDGETS[t].category === g.id);
    if (!types.length) return;
    out.push("## " + g.label, "");
    types.forEach((t) => {
      const m = E.W.WIDGETS[t];
      out.push("### " + t + " (" + E.T(m.label) + ")" + (m.container ? " — container" : ""));
      if (E.W.DESCRIPTIONS[t]) out.push("", E.W.DESCRIPTIONS[t]);
      out.push("");
      if (m.props.length) {
        out.push("| key | label | kind | notes |", "|---|---|---|---|");
        m.props.forEach((p) => {
          const notes = [KIND_MEANING[p.kind] || p.kind];
          if (p.default !== undefined) notes.push("default " + JSON.stringify(p.default));
          if (p.options) notes.push("values: " + p.options.map((o) => o.value).join(", "));
          if (p.hint) notes.push(p.hint);
          out.push("| `" + p.key + "` | " + E.T(p.label) + " | " + p.kind + " | " + notes.join("; ") + " |");
        });
        out.push("");
      }
    });
  });
  return out.join("\n");
}

const PROPERTIES = `# Property kinds

| kind | value | example |
|---|---|---|
| str | text | \`"Hello"\` |
| num | number | \`12\` |
| bool | true or false | \`true\` |
| code | JavaScript run on click, with \`data\` and the widget ids in scope | \`"data.count = 1;"\` |
| arr | list | \`["One", "Two"]\` |
| enum | one of the listed values | \`"right"\` |
| vec2 | [x, y] | \`[0, 0]\` |
| color3 | [r, g, b], 0-255 | \`[255, 0, 0]\` |
| color4 | [r, g, b, a], a from 0 to 1 | \`[255, 0, 0, 1]\` |
| hexopt | "#rrggbb", or "" for the theme colour | \`"#1e69e3"\` |
| page | name of the menu to open | \`"Settings"\` |

Nested keys such as \`options.size\` are written as a dotted key in element_update: \`{ "options.size": [2.4, 1.8] }\`.
Window positions are relative to the screen centre, y pointing up.
`;

const CODE = `# The generated script

- The Code output is a Bloxd World Code entry file (index.js). It imports the uiLib library (ui.js, next to it).
- Each menu is one page of the interface. Player values live in appState, one object per player (dataOf).
- A property with a state variable (state) is read and written as data.<name>.
- A button's onClick code runs with data in scope. Widget ids are constants bound to data.__w.<id>.
- Changing an element from code: \`hello.textColor = "red";\`, \`hello.text = "Hi";\`, \`panel1.visible = false;\`.
- Opening: by default /ui opens the first menu, and /ui again closes it. Each menu has an open command (property command, without /; empty = none) and open code (property openCode).
- Open code: callbacks defined there (e.g. onPlayerPressedButton, onPlayerJoin) are merged with the generated ones and run before them. playerId is the first argument of the callback; openMenu(playerId) opens this menu; in playerCommand, return true skips the generated commands.
- Another menu: uiLib.open(playerId, \"<menu id>\"); the id is in the generated script (uiLib.page).
- Closing the last open window closes the interface.
- Anything uiLib cannot draw (tooltips, colour pickers...) is skipped and listed by code_warnings.
`;

const WIDGET_IDS = `# Widget ids

A widget id (property widgetId) names an element so that code can change it.

- Allowed: letters, digits and _, starting with a letter or _.
- Not allowed: reserved words (data, ui, uiLib, liveColor, liveText, appState, JavaScript keywords such as if, for, return...).
- Readable and writable from code: text, textColor, bgColor, visible. A ProgressBar also takes fraction (0 to 1, e.g. \`bar.fraction = data.counter / 5;\`).
- Colours accept a name (red, green, blue, white, black, yellow, orange, purple, pink, gray, grey, cyan, magenta, brown) or #rrggbb. An unknown value keeps the design colour.
- Invalid or duplicate ids are reported by widget_ids and project_validate; invalid ones are ignored in the script.
`;

const WORKFLOW = `# Building an interface with these tools

1. project_create (or project_list to find an existing file).
2. element_types / element_describe to choose elements and their keys.
3. menu_create, then element_add (Windows go in a menu; other elements go in the menu's last Window unless parentId is given).
4. element_update to set text, colours, code, widget ids and state variables. Several changes at once: batch_apply.
5. project_validate until valid; project_tree to check the structure.
6. code_generate with output (and copyLibrary) to write the script; the editor can open the project file as well.
`;

function listResources() {
  return [
    { uri: URIS.elements, name: "Element reference", description: "Every element, its properties, kinds and hints.", mimeType: "text/markdown" },
    { uri: URIS.properties, name: "Property kinds", description: "How each property value is written.", mimeType: "text/markdown" },
    { uri: URIS.code, name: "Generated script", description: "How the Bloxd script is structured.", mimeType: "text/markdown" },
    { uri: URIS.widgetIds, name: "Widget ids", description: "Rules for widget ids and changing elements from code.", mimeType: "text/markdown" },
    { uri: URIS.workflow, name: "Workflow", description: "Suggested order of tool calls.", mimeType: "text/markdown" },
  ];
}

function readResource(uri, lang) {
  const E = engine(lang);
  const text = {
    [URIS.elements]: () => elementsMarkdown(E),
    [URIS.properties]: () => PROPERTIES,
    [URIS.code]: () => CODE,
    [URIS.widgetIds]: () => WIDGET_IDS,
    [URIS.workflow]: () => WORKFLOW,
  }[uri];
  if (!text) return null;
  return { uri, mimeType: "text/markdown", text: text() };
}

const PROMPTS = [
  {
    name: "build_interface",
    description: "Build a Bloxd interface from a description, step by step with the tools.",
    arguments: [
      { name: "file", description: "Project file to create or edit (e.g. mcp-projects/hud.json).", required: true },
      { name: "description", description: "What the interface must show and do.", required: true },
    ],
    text: (a) => `Build a Bloxd interface in the project file ${a.file}.\n\nWhat it must do:\n${a.description}\n\nUse the bloxd-ui-editor tools: check element_describe for the exact property keys, build with batch_apply where possible, then run project_validate and fix every error. Finish with code_generate (output mcp-exports/index.js, copyLibrary true) and tell me what the script cannot do (code_warnings).`,
  },
  {
    name: "review_project",
    description: "Review a project: structure, widget ids, state variables, and what the script cannot do.",
    arguments: [{ name: "file", description: "Project file to review.", required: true }],
    text: (a) => `Review the project ${a.file}. Use project_summary, project_tree, project_validate, widget_ids, state_list and code_warnings. Report the problems first (errors, then warnings), each with its element id, then suggest the fixes and apply them only if I agree.`,
  },
];

function getPrompt(name, args) {
  const p = PROMPTS.find((x) => x.name === name);
  if (!p) return null;
  const missing = p.arguments.filter((a) => a.required && !(args && args[a.name])).map((a) => a.name);
  if (missing.length) throw new Error("Missing prompt argument(s): " + missing.join(", ") + ".");
  return { description: p.description, messages: [{ role: "user", content: { type: "text", text: p.text(args) } }] };
}

module.exports = { listResources, readResource, PROMPTS, getPrompt, URIS };
