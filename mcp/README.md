# Bloxd UI Editor — MCP server

An [MCP](https://modelcontextprotocol.io) server that lets an AI assistant (or any MCP client) build, check and export Bloxd interfaces in this repository. It uses the editor's own code: the same element registry, the same placement and validation rules, the same layout and the same script generator as the web editor. Project files are the editor's JSON format, so a project created here opens in the editor with **Open**.

No dependency is needed: it is plain Node.js (the same version as the rest of the repository) talking JSON-RPC over stdio.

## Start it

```bash
npm run mcp                 # or: node mcp/server.js
node mcp/server.js --list-tools
```

Stdout carries the protocol only; logs go to stderr.

### Client configuration

A project-scoped `.mcp.json` is included at the root of the repository (used by clients that read it, such as Claude Code):

```json
{
  "mcpServers": {
    "bloxd-ui-editor": { "command": "node", "args": ["mcp/server.js"] }
  }
}
```

For other clients, add a stdio server whose command is `node` and whose argument is the absolute path to `mcp/server.js`, with this repository as the working directory.

## Rules

- **Files stay in the repository.** Every path is relative to the repository root and must stay inside it. The `.git` folder is never read or written. Projects end with `.json`.
- **Changes are saved** when a tool succeeds. A failed call saves nothing. `batch_apply` applies several operations and saves once.
- **Language**: each tool takes `language` (`en` by default, or `fr`). It changes the labels, the default names and the texts of the generated script, as the editor's language setting does.
- **Ids**: every element has an id. Get them from `element_find`, `project_tree`, or the answer of an add.
- **Placement** follows the editor: a Window always goes in a Menu; an element added at menu level goes into the menu's last Window; a container element takes children only if it is a container (`element_types` tells which).
- **Properties** are the keys listed by `element_describe` (nested keys such as `options.size` are dotted). Unknown keys are refused with the list of valid ones.
- **Code**: `code_generate` produces the Bloxd script (`index.js`) and, with `copyLibrary`, copies uiLib next to it as `ui.js`, the name the script imports. `code_warnings` lists what uiLib cannot draw.

## Typical session

1. `project_create` with `file: "mcp-projects/hud.json"`.
2. `element_types` and `element_describe` to choose elements and their keys.
3. `batch_apply` to add menus and elements in one call, using ids from earlier steps in the same batch when needed.
4. `project_validate` until `valid` is true; `project_tree` to check the structure.
5. `code_generate` with `output: "mcp-exports/index.js"` and `copyLibrary: true`.

Example `batch_apply` call:

```json
{
  "file": "mcp-projects/hud.json",
  "operations": [
    { "op": "menu_create", "args": { "title": "Settings" } },
    { "op": "element_add", "args": { "type": "Text", "props": { "text": "Hello", "widgetId": "hello" } } },
    { "op": "element_add", "args": { "type": "Button", "props": { "label": "Go", "widgetId": "goBtn", "onClick": "hello.textColor = \"red\";" } } }
  ]
}
```

## Resources and prompts

Resources (read-only, generated from the registry, in English or French with `language`):

| URI | Content |
|---|---|
| `bloxd-ui://reference/elements` | Every element, its description and every property (key, kind, values, hint) |
| `bloxd-ui://reference/properties` | How each kind of value is written |
| `bloxd-ui://reference/code` | How the generated script is structured |
| `bloxd-ui://reference/widget-ids` | Widget id rules and changing elements from code |
| `bloxd-ui://reference/workflow` | Suggested order of tool calls |

Prompts: `build_interface` (arguments `file`, `description`) and `review_project` (argument `file`).

## Tools

**Projects**

| Tool | What it does |
|---|---|
| `project_create` | Create a new project file with one menu ('Main menu' in English) and one Window, as the editor does for a new project. |
| `project_read` | Return the whole project (JSON, as saved by the editor). |
| `project_write` | Replace the project file with a project object (normalized and checked like an editor import). Use for bulk edits; prefer the element tools for small changes. |
| `project_summary` | Overview of a project: name, menus with their window and element counts, element counts by type, widget ids, state variables, and the number of errors and warnings. |
| `project_tree` | Readable tree of the project (or of one menu): every element with its id, widget id and state variable. |
| `project_validate` | Check the project like the editor does: invalid values, unknown code, duplicate or invalid widget ids, and what the generated script cannot do. Returns every issue with its element id. |
| `project_list` | List the project (.json) files in a folder of the repository, and whether each one loads. |
| `project_rename` | Rename the project. |
| `project_export` | Export the project: 'json' writes the normalized project file, 'js' writes the Bloxd script (index.js). The output path must be inside the repository. |
| `project_delete` | Delete a project file. Needs confirm: true. |

**Menus**

| Tool | What it does |
|---|---|
| `menu_list` | List the menus of a project, in order, with their windows and element counts. |
| `menu_create` | Add a menu to the project (a menu holds one or more Windows shown together). Default title 'Menu N'. |
| `menu_rename` | Change the title of a menu. |
| `menu_delete` | Delete a menu and everything in it. A project keeps at least one menu. |
| `menu_move` | Move a menu to another position in the menu list. |

**Elements**

| Tool | What it does |
|---|---|
| `element_types` | List the element types the editor offers (uiLib widgets), with their category and description. Filter by category (menus, containers, text, buttons, values, layout) or by words. |
| `element_describe` | Full reference of one element type: description, whether it holds children, and every property with its key, kind, default, enum values, and hint. Use the keys in element_add and element_update. |
| `element_get` | One element with its full properties, its parent, its menu, and its validation issues. |
| `element_find` | Find elements by type, by text (in the text, label or title), by widget id, or by state variable. All filters are optional and combined. |
| `element_add` | Add an element. Without parentId it goes to the last menu (into its last Window, as the editor does). A Window always goes in a Menu. props sets its properties (see element_describe). |
| `element_update` | Set properties of an element, e.g. { "text": "Hello", "textColor": "#ff0000" }. Keys are the ones element_describe lists. |
| `element_delete` | Delete an element and its children (use menu_delete for menus). |
| `element_move` | Move an element before or after another element, or inside a container. |
| `element_duplicate` | Duplicate an element (with its children) right after the original, with new ids. |
| `element_set_window` | Set the position and/or size of a Window (or the size of a Child). |

**Widget ids and state**

| Tool | What it does |
|---|---|
| `widget_ids` | Widget ids of the project: the valid ones the generated script can read and change, the invalid ones (ignored, with the reason), and the duplicates. |
| `state_list` | State variables used by the project (element 'state' property): their names, initial values, and the elements that use them. In the script they are data.<name>. |

**Code**

| Tool | What it does |
|---|---|
| `code_generate` | Generate the Bloxd script (index.js) for the project. Returns the script; with output it also writes it to a file inside the repository, and copyLibrary also copies uiLib next to it as ui.js (the name the script imports). |
| `code_warnings` | What the generated script cannot do exactly as the editor shows it (unsupported options, invalid widget ids...). |
| `uilib_info` | The uiLib library shipped with the editor: file, version, the name the script imports it under, and the screen size used for layout. |

**Batch**

| Tool | What it does |
|---|---|
| `batch_apply` | Apply several mutating operations to one project in order, then save once. Each operation is { "op": <tool name such as element_add or menu_create>, "args": { ... } } with the same arguments as that tool (without file). Use the ids returned by earlier operations. If one fails, nothing is saved. |

## Tests

```bash
npm test
```

The MCP tests run the server as a client does (JSON-RPC over stdin and stdout) and cover the protocol, the build flow, the placement and refusal rules, batch atomicity, widget ids, French output, export and resources. They create files under `mcp-projects/` and remove them afterwards.
