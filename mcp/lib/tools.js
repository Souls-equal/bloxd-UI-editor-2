"use strict";
// The MCP tools. Each tool works on a project file of the repository (the editor's JSON format),
// through the editor's own modules (see engine.js). Mutating tools save the file when they succeed.

const fs = require("fs");
const path = require("path");
const { engine, REPO, ASSETS } = require("./engine");
const { readProject, writeProject, writeFileSafe, resolveInRepo, relOf } = require("./store");
const { helpers } = require("./ops");
const { S, schemaOf, check } = require("./schema");

const LANG = S.language;
const FILE = S.str("Project file, relative to the repository, ending in .json (e.g. mcp-projects/hud.json).");
const ID = S.str("Element id (from element_find, project_tree or a previous add).");

// What each property kind means in the generated code (English).
const KIND_MEANING = {
  str: "text", num: "number", bool: "true / false", code: "JavaScript code, run on click",
  arr: "list", enum: "one value from a list", color3: "RGB colour [r, g, b], 0-255",
  color4: "RGBA colour [r, g, b, a], a from 0 to 1", vec2: "two numbers [x, y]",
  vec3: "three numbers [x, y, z]", vec4: "four numbers [x, y, z, w]",
  hexopt: "colour #rrggbb (empty = theme colour)", page: "menu to open",
};

// ---- tool plumbing ----------------------------------------------------------

// Loads the project, runs fn(project, E, H), saves the file, returns fn's result.
function mutate(args, fn) {
  const E = engine(args.language);
  const H = helpers(E);
  const project = readProject(E, args.file);
  const result = fn(project, E, H);
  writeProject(args.file, project);
  return Object.assign({ file: args.file, saved: true }, result);
}

function read(args, fn) {
  const E = engine(args.language);
  const H = helpers(E);
  return fn(readProject(E, args.file), E, H);
}

function treeLines(H, E, node, depth, out) {
  const p = node.props || {};
  const extras = [];
  if (p.widgetId) extras.push("widgetId=" + p.widgetId);
  if (p.state) extras.push("state=" + p.state);
  if (node.hidden) extras.push("hidden");
  const issues = E.P.validateNode(node).filter((i) => i.level === "error").length;
  out.push("  ".repeat(depth) + "- " + node.type + " \"" + H.labelOf(node) + "\" [" + node.id + "]"
    + (extras.length ? " (" + extras.join(", ") + ")" : "") + (issues ? " !" + issues + " error(s)" : ""));
  (node.children || []).forEach((c) => treeLines(H, E, c, depth + 1, out));
}

function allNodes(project, E) {
  const list = [];
  E.P.walk(project.root, (n, parent) => { if (n !== project.root) list.push({ node: n, parent }); });
  return list;
}

function layoutOf(E, project) {
  try { return { laid: E.L.layoutProject(project), error: null }; } catch (e) { return { laid: null, error: e.message }; }
}

function menuIdOf(H, project, node) {
  const m = H.pageOf(project, node.id);
  return m ? m.id : null;
}

// ---- operations (shared with batch_apply) -----------------------------------

const OP_SCHEMAS = {
  project_rename: { name: S.str("New project name.") },
  menu_create: { title: S.str("Menu title. Default: 'Menu N'."), withWindow: S.bool("Add one empty Window to the menu. Default true.") },
  menu_rename: { menuId: ID, title: S.str("New title.") },
  menu_delete: { menuId: ID },
  menu_move: { menuId: ID, index: S.int("New position (0 = first).") },
  element_add: {
    type: S.str("Element type, e.g. Window, Text, Button. See element_types."),
    parentId: S.str("Id of the container to add into (a Menu, or a Child, Group, Tree...). Omit to use the last menu."),
    menuId: S.str("Menu to use when parentId is omitted. Default: the last menu."),
    index: S.int("Position among the siblings. Default: last."),
    props: S.obj("Properties to set, as { \"key\": value }. Keys: element_describe."),
  },
  element_update: { id: ID, props: S.obj("Properties to set, as { \"key\": value }. Keys: element_describe.") },
  element_delete: { id: ID },
  element_move: { id: ID, targetId: S.str("Id of the element to move next to, or of the container to move into."),
    position: S.enm("before, after, or inside (inside = into a container).", ["before", "after", "inside"]) },
  element_duplicate: { id: ID },
  element_set_window: { id: ID, x: S.num("Window centre x (origin at the screen centre)."), y: S.num("Window centre y (y up)."),
    width: S.num("Width in ImGui units."), height: S.num("Height in ImGui units.") },
};

function opTool(name, description, extra = {}) {
  const props = Object.assign({ file: FILE, language: LANG }, OP_SCHEMAS[name]);
  return {
    name,
    description,
    inputSchema: schemaOf(props, ["file"].concat(extra.required || [])),
    annotations: { readOnlyHint: false, destructiveHint: /delete/.test(name) },
    run: (args) => {
      const { language, file, ...op } = args;
      return mutate(args, (project, E, H) => H.ops[name](project, op, E));
    },
  };
}

// ---- tools ------------------------------------------------------------------

const tools = [];
const add = (t) => tools.push(t);

// Project files
add({
  name: "project_create",
  description: "Create a new project file with one menu ('Main menu' in English) and one Window, as the editor does for a new project.",
  inputSchema: schemaOf({ file: FILE, name: S.str("Project name. Default: 'My Bloxd interface' (in English)."), overwrite: S.bool("Replace the file if it exists. Default false."), language: LANG }, ["file"]),
  annotations: { readOnlyHint: false },
  run(args) {
    const E = engine(args.language);
    const H = helpers(E);
    const abs = resolveInRepo(args.file);
    if (!/\.json$/i.test(args.file)) throw new Error("A project file must end with .json.");
    if (require("fs").existsSync(abs) && !args.overwrite) throw new Error("File exists: " + args.file + " (set overwrite to replace it).");
    const project = { version: E.P.SCHEMA_VERSION, name: args.name || E.T("Mon interface Bloxd"), gui: E.P.defaultGui(), root: { type: "Root", children: [] } };
    const menuTitle = E.T("Menu principal");
    const m = H.ops.menu_create(project, { title: menuTitle });
    const menu = project.root.children.find((c) => c.id === m.id);
    menu.children[0].props.title = menuTitle;
    writeProject(args.file, project);
    return { file: args.file, name: project.name, menuId: menu.id, windowId: menu.children[0].id };
  },
});

add({
  name: "project_read",
  description: "Return the whole project (JSON, as saved by the editor).",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (p) => p),
});

add({
  name: "project_write",
  description: "Replace the project file with a project object (normalized and checked like an editor import). Use for bulk edits; prefer the element tools for small changes.",
  inputSchema: schemaOf({ file: FILE, project: S.obj("The whole project object (version, name, gui, root)."), language: LANG }, ["file", "project"]),
  annotations: { readOnlyHint: false, destructiveHint: true },
  run(args) {
    const E = engine(args.language);
    const project = E.P.normalize(args.project);
    writeProject(args.file, project);
    return { file: args.file, name: project.name, menus: project.root.children.length };
  },
});

add({
  name: "project_summary",
  description: "Overview of a project: name, menus with their window and element counts, element counts by type, widget ids, state variables, and the number of errors and warnings.",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => {
    const counts = {};
    const nodes = allNodes(project, E);
    nodes.forEach(({ node }) => { counts[node.type] = (counts[node.type] || 0) + 1; });
    const menus = project.root.children.map((m) => ({
      id: m.id, title: H.labelOf(m),
      windows: m.children.filter((c) => c.type === "Window").length,
      elements: nodes.filter(({ node }) => menuIdOf(H, project, node) === m.id).length,
    }));
    const issues = E.P.validateProject(project);
    const issueCount = E.P.countIssues(issues);
    const { laid } = layoutOf(E, project);
    return {
      name: project.name, menus, elementCount: nodes.length, countsByType: counts,
      widgetIds: laid ? laid.widgetIds : [], stateVariables: laid ? Object.keys(laid.state) : [],
      errors: issueCount.errors, warnings: issueCount.warnings + (laid ? laid.warnings.length : 0),
    };
  }),
});

add({
  name: "project_tree",
  description: "Readable tree of the project (or of one menu): every element with its id, widget id and state variable.",
  inputSchema: schemaOf({ file: FILE, menuId: S.str("Only this menu."), language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => {
    const out = [];
    const menus = args.menuId ? [H.findMenu(project, args.menuId)] : project.root.children;
    menus.forEach((m) => treeLines(H, E, m, 0, out));
    return out.length ? out.join("\n") : "(empty project)";
  }),
});

add({
  name: "project_validate",
  description: "Check the project like the editor does: invalid values, unknown code, duplicate or invalid widget ids, and what the generated script cannot do. Returns every issue with its element id.",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => {
    const byId = {};
    allNodes(project, E).forEach(({ node }) => { byId[node.id] = node; });
    const items = [];
    const map = E.P.validateProject(project);
    Object.keys(map).forEach((id) => map[id].forEach((i) => items.push({ id, type: byId[id] ? byId[id].type : null, level: i.level, key: i.key, message: i.msg })));
    const { laid, error } = layoutOf(E, project);
    const generatorWarnings = laid ? laid.warnings : [];
    const errors = items.filter((i) => i.level === "error").length;
    return {
      valid: errors === 0 && generatorWarnings.length === 0,
      errors, warnings: items.length - errors + generatorWarnings.length,
      items, generatorWarnings, layoutError: error,
    };
  }),
});

add({
  name: "project_list",
  description: "List the project (.json) files in a folder of the repository, and whether each one loads.",
  inputSchema: schemaOf({ directory: S.str("Folder inside the repository. Default: mcp-projects.") , language: LANG }),
  annotations: { readOnlyHint: true },
  run(args) {
    const E = engine(args.language);
    const dir = resolveInRepo(args.directory || "mcp-projects");
    if (!fs.existsSync(dir)) return { directory: relOf(dir), files: [], note: "Folder does not exist yet: project_create creates it." };
    const files = [];
    (function walk(d, depth) {
      if (depth > 3) return;
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && e.name !== ".git" && e.name !== "node_modules") walk(full, depth + 1);
        else if (e.isFile() && /\.json$/i.test(e.name)) {
          const rel = relOf(full);
          try {
            const p = E.P.normalize(JSON.parse(fs.readFileSync(full, "utf8")));
            files.push({ file: rel, valid: true, name: p.name, menus: p.root.children.length });
          } catch (err) { files.push({ file: rel, valid: false, error: err.message }); }
        }
      }
    })(dir, 0);
    return { directory: relOf(dir), files };
  },
});

add({
  name: "project_rename",
  description: "Rename the project.",
  inputSchema: schemaOf({ file: FILE, name: S.str("New name."), language: LANG }, ["file", "name"]),
  annotations: { readOnlyHint: false },
  run: (args) => mutate(args, (project, E, H) => H.ops.project_rename(project, { name: args.name }, E)),
});

add({
  name: "project_export",
  description: "Export the project: 'json' writes the normalized project file, 'js' writes the Bloxd script (index.js). The output path must be inside the repository.",
  inputSchema: schemaOf({ file: FILE, out: S.str("Output file, inside the repository (e.g. exports/index.js)."), format: S.enm("json or js.", ["json", "js"]), language: LANG }, ["file", "out", "format"]),
  annotations: { readOnlyHint: false },
  run: (args) => read(args, (project, E) => {
    const text = args.format === "js" ? E.C.generate(project) : JSON.stringify(project, null, 2) + "\n";
    const written = writeFileSafe(args.out, text);
    return { written, format: args.format, bytes: Buffer.byteLength(text) };
  }),
});

add({
  name: "project_delete",
  description: "Delete a project file. Needs confirm: true.",
  inputSchema: schemaOf({ file: FILE, confirm: S.bool("Must be true."), language: LANG }, ["file", "confirm"]),
  annotations: { readOnlyHint: false, destructiveHint: true },
  run(args) {
    if (args.confirm !== true) throw new Error("Set confirm to true to delete the file.");
    const abs = require("./store").requireJson(args.file);
    if (!fs.existsSync(abs)) throw new Error("File not found: " + args.file);
    fs.unlinkSync(abs);
    return { deleted: args.file };
  },
});

// Menus
add({
  name: "menu_list",
  description: "List the menus of a project, in order, with their windows and element counts.",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => ({
    menus: project.root.children.map((m, i) => ({
      index: i, id: m.id, title: H.labelOf(m),
      windows: m.children.filter((c) => c.type === "Window").map((w) => ({ id: w.id, title: H.labelOf(w) })),
      elements: m.children.length,
    })),
  })),
});

add(opTool("menu_create", "Add a menu to the project (a menu holds one or more Windows shown together). Default title 'Menu N'."));
add(opTool("menu_rename", "Change the title of a menu."));
add(opTool("menu_delete", "Delete a menu and everything in it. A project keeps at least one menu."));
add(opTool("menu_move", "Move a menu to another position in the menu list."));

// Elements
add({
  name: "element_types",
  description: "List the element types the editor offers (uiLib widgets), with their category and description. Filter by category (menus, containers, text, buttons, values, layout) or by words.",
  inputSchema: schemaOf({ category: S.str("menus, containers, text, buttons, values or layout."), search: S.str("Words to look for in the type, label or description."), language: LANG }),
  annotations: { readOnlyHint: true },
  run(args) {
    const E = engine(args.language);
    const needle = args.search ? String(args.search).toLowerCase() : null;
    const types = Object.keys(E.W.WIDGETS).filter((t) => {
      const m = E.W.WIDGETS[t];
      if (args.category && m.category !== args.category) return false;
      if (needle) return [t, m.label, E.W.DESCRIPTIONS[t] || ""].join(" ").toLowerCase().includes(needle);
      return true;
    });
    return types.map((t) => {
      const m = E.W.WIDGETS[t];
      return { type: t, label: E.T(m.label), category: m.category, container: !!m.container, description: E.W.DESCRIPTIONS[t] || "" };
    });
  },
});

add({
  name: "element_describe",
  description: "Full reference of one element type: description, whether it holds children, and every property with its key, kind, default, enum values, and hint. Use the keys in element_add and element_update.",
  inputSchema: schemaOf({ type: S.str("Element type, e.g. Button."), language: LANG }, ["type"]),
  annotations: { readOnlyHint: true },
  run(args) {
    const E = engine(args.language);
    const m = E.W.WIDGETS[args.type];
    if (!m) throw new Error("Unknown element type \"" + args.type + "\". Use element_types.");
    return {
      type: args.type, label: E.T(m.label), category: m.category, container: !!m.container,
      description: E.W.DESCRIPTIONS[args.type] || "", defaultProps: m.defaultProps || {},
      props: m.props.map((p) => {
        const out = { key: p.key, label: E.T(p.label), kind: p.kind, meaning: KIND_MEANING[p.kind] || p.kind };
        if (p.default !== undefined) out.default = p.default;
        if (p.options) out.values = p.options.map((o) => o.value);
        if (p.hint) out.hint = E.T(p.hint);
        return out;
      }),
      codeProperties: m.props.filter((p) => p.kind === "code").map((p) => p.key),
    };
  },
});

add({
  name: "element_get",
  description: "One element with its full properties, its parent, its menu, and its validation issues.",
  inputSchema: schemaOf({ file: FILE, id: ID, language: LANG }, ["file", "id"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => {
    const node = H.find(project, args.id);
    const loc = E.P.findParent(project.root, node.id);
    return {
      node, parentId: loc && loc.parent !== project.root ? loc.parent.id : null,
      menuId: menuIdOf(H, project, node), issues: H.issuesOf(node),
    };
  }),
});

add({
  name: "element_find",
  description: "Find elements by type, by text (in the text, label or title), by widget id, or by state variable. All filters are optional and combined.",
  inputSchema: schemaOf({ file: FILE, type: S.str("Element type."), text: S.str("Text contained in the text, label or title (case-insensitive)."), widgetId: S.str("Exact widget id."), state: S.str("State variable name."), language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => {
    const text = args.text ? args.text.toLowerCase() : null;
    return allNodes(project, E).filter(({ node }) => {
      const p = node.props || {};
      if (args.type && node.type !== args.type) return false;
      if (args.widgetId && p.widgetId !== args.widgetId) return false;
      if (args.state && p.state !== args.state) return false;
      if (text && ![p.text, p.label, p.title].some((v) => v && String(v).toLowerCase().includes(text))) return false;
      return true;
    }).map(({ node }) => ({ id: node.id, type: node.type, label: H.labelOf(node), menuId: menuIdOf(H, project, node), widgetId: node.props.widgetId || null, state: node.props.state || null }));
  }),
});

add(opTool("element_add", "Add an element. Without parentId it goes to the last menu (into its last Window, as the editor does). A Window always goes in a Menu. props sets its properties (see element_describe)."));
add(opTool("element_update", "Set properties of an element, e.g. { \"text\": \"Hello\", \"textColor\": \"#ff0000\" }. Keys are the ones element_describe lists."));
add(opTool("element_delete", "Delete an element and its children (use menu_delete for menus)."));
add(opTool("element_move", "Move an element before or after another element, or inside a container."));
add(opTool("element_duplicate", "Duplicate an element (with its children) right after the original, with new ids."));
add(opTool("element_set_window", "Set the position and/or size of a Window (or the size of a Child)."));

// Widget ids and state
add({
  name: "widget_ids",
  description: "Widget ids of the project: the valid ones the generated script can read and change, the invalid ones (ignored, with the reason), and the duplicates.",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E, H) => {
    const nodes = allNodes(project, E).filter(({ node }) => node.props && node.props.widgetId);
    const seen = {};
    nodes.forEach(({ node }) => { seen[node.props.widgetId] = (seen[node.props.widgetId] || 0) + 1; });
    const list = nodes.map(({ node }) => {
      const valid = !!E.L.liveId(node);
      return { id: node.id, type: node.type, widgetId: node.props.widgetId, valid, duplicate: seen[node.props.widgetId] > 1, menuId: menuIdOf(H, project, node) };
    });
    return { widgetIds: list.filter((x) => x.valid).map((x) => x.widgetId), elements: list,
      invalid: list.filter((x) => !x.valid).map((x) => x.widgetId + " (letters, digits and _ only; not a reserved word)") };
  }),
});

add({
  name: "state_list",
  description: "State variables used by the project (element 'state' property): their names, initial values, and the elements that use them. In the script they are data.<name>.",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E) => {
    const { laid } = layoutOf(E, project);
    const users = {};
    allNodes(project, E).forEach(({ node }) => {
      if (node.props && node.props.state) (users[node.props.state] = users[node.props.state] || []).push({ id: node.id, type: node.type });
    });
    const names = laid ? Object.keys(laid.state) : [];
    return names.map((n) => ({ name: n, initial: laid.state[n], usedBy: users[n] || [] }));
  }),
});

// Code
add({
  name: "code_generate",
  description: "Generate the Bloxd script (index.js) for the project. Returns the script; with output it also writes it to a file inside the repository, and copyLibrary also copies uiLib next to it as ui.js (the name the script imports).",
  inputSchema: schemaOf({ file: FILE, output: S.str("Write the script here (inside the repository, e.g. exports/index.js)."), copyLibrary: S.bool("Also copy the engine library files (uiLib, or imgui.js and imguitree.js) next to the output. Default false."), includeScript: S.bool("Return the script text in the answer. Default true."), language: LANG }, ["file"]),
  annotations: { readOnlyHint: false },
  run: (args) => read(args, (project, E) => {
    const script = E.C.generate(project);
    const result = { bytes: Buffer.byteLength(script), warnings: E.C.warnings(project) };
    if (args.output) {
      result.written = writeFileSafe(args.output, script);
      if (args.copyLibrary) {
        const dir = path.dirname(resolveInRepo(args.output));
        result.library = E.C.libraryFiles(project).map((f) => {
          const src = path.join(REPO, f.src);
          if (!fs.existsSync(src)) throw new Error(`${f.src} not found.`);
          const dest = path.join(dir, f.name);
          fs.copyFileSync(src, dest);
          return relOf(dest);
        });
      }
    }
    if (args.includeScript !== false) result.script = script;
    return result;
  }),
});

add({
  name: "code_warnings",
  description: "What the generated script cannot do exactly as the editor shows it (unsupported options, invalid widget ids...).",
  inputSchema: schemaOf({ file: FILE, language: LANG }, ["file"]),
  annotations: { readOnlyHint: true },
  run: (args) => read(args, (project, E) => ({ warnings: E.C.warnings(project) })),
});

add({
  name: "uilib_info",
  description: "The uiLib library shipped with the editor: file, version, the name the script imports it under, and the screen size used for layout.",
  inputSchema: schemaOf({ language: LANG }),
  annotations: { readOnlyHint: true },
  run(args) {
    const E = engine(args.language);
    const lib = path.join(REPO, "lib", "uiLib-1.2.1.js");
    const exists = fs.existsSync(lib);
    return { file: "lib/uiLib-1.2.1.js", exists, bytes: exists ? fs.statSync(lib).size : 0, importedAs: E.C.LIB_FILE, screen: E.C.SCREEN };
  },
});

// Batch
add({
  name: "batch_apply",
  description: "Apply several mutating operations to one project in order, then save once. Each operation is { \"op\": <tool name such as element_add or menu_create>, \"args\": { ... } } with the same arguments as that tool (without file). Use the ids returned by earlier operations. If one fails, nothing is saved.",
  inputSchema: schemaOf({
    file: FILE,
    operations: S.arr("Operations to apply, in order.", {
      type: "object",
      properties: { op: S.enm("Operation name.", Object.keys(OP_SCHEMAS)), args: S.obj("Arguments of that operation.") },
      required: ["op"],
    }),
    language: LANG,
  }, ["file", "operations"]),
  annotations: { readOnlyHint: false },
  run(args) {
    if (!Array.isArray(args.operations) || !args.operations.length) throw new Error("operations must be a non-empty list.");
    const E = engine(args.language);
    const H = helpers(E);
    const project = readProject(E, args.file);
    const results = [];
    args.operations.forEach((step, i) => {
      if (!step || !H.ops[step.op]) throw new Error("Operation " + i + ": unknown op \"" + (step && step.op) + "\". Allowed: " + Object.keys(OP_SCHEMAS).join(", ") + ".");
      try {
        results.push({ op: step.op, result: H.ops[step.op](project, step.args || {}, E) });
      } catch (e) {
        throw new Error("Operation " + i + " (" + step.op + ") failed, nothing was saved: " + e.message);
      }
    });
    writeProject(args.file, project);
    return { file: args.file, saved: true, results };
  },
});

// Operations as their own tools (same schema as the batch version)
for (const name of Object.keys(OP_SCHEMAS)) {
  if (tools.some((t) => t.name === name)) continue;
  add(opTool(name, "Operation " + name + " (see batch_apply)."));
}

const byName = new Map(tools.map((t) => [t.name, t]));

function listTools() {
  return tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }));
}

function callTool(name, args) {
  const t = byName.get(name);
  if (!t) return { error: "Unknown tool: " + name + ". Use tools/list." };
  const problem = check(t.inputSchema, args);
  if (problem) return { error: problem };
  try {
    const value = t.run(args || {});
    return { value };
  } catch (e) {
    return { error: e.message || String(e) };
  }
}

module.exports = { listTools, callTool, tools, KIND_MEANING };
