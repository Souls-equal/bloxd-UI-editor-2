"use strict";
// Mutating operations on an in-memory project. Each one follows the editor's own rules
// (where an element goes, window positions, property names). The MCP tools call them one by one,
// and batch_apply calls several of them on the same project before saving once.

function helpers(E) {
  const { P, W, T } = E;
  const WIDGETS = W.WIDGETS;

  const menus = (project) => project.root.children;
  const find = (project, id) => {
    const n = id ? P.findNode(project.root, id) : null;
    if (!n) throw new Error("No element with id \"" + id + "\". Use element_find or project_tree to get ids.");
    return n;
  };
  const findMenu = (project, id) => {
    const n = find(project, id);
    if (n.type !== "Menu") throw new Error("\"" + id + "\" is a " + n.type + ", not a Menu.");
    return n;
  };
  const pageOf = (project, id) => {
    let cur = id;
    for (;;) {
      const loc = P.findParent(project.root, cur);
      if (!loc) return null;
      if (loc.parent === project.root) return loc.parent.children[loc.index];
      cur = loc.parent.id;
    }
  };
  const lastWindow = (menu) => (menu.children || []).filter((c) => c.type === "Window").pop() || null;
  const labelOf = (n) => {
    const p = n.props || {};
    return String(p.title || p.label || p.text || n.type);
  };
  // Properties accepted for a type: the registry's list (nested keys such as "options.size").
  const allowedKeys = (type) => WIDGETS[type].props.map((p) => p.key);

  function applyProps(node, props) {
    if (!props) return;
    if (typeof props !== "object" || Array.isArray(props)) throw new Error("props must be an object: { \"key\": value }.");
    const allowed = allowedKeys(node.type);
    for (const key of Object.keys(props)) {
      if (!allowed.includes(key)) {
        throw new Error("\"" + key + "\" is not a property of " + node.type + ". Allowed: " + allowed.join(", ") + ". (element_describe lists them with their kinds.)");
      }
      W.setProp(node.props, key, props[key]);
    }
  }

  function issuesOf(node) {
    return P.validateNode(node).map((i) => ({ level: i.level, key: i.key, message: i.msg }));
  }

  // Where a new element goes, same rules as "Add element" in the editor.
  function destinationFor(project, type, parentId, menuId) {
    if (type === "Menu") throw new Error("Use menu_create to add a menu.");
    if (!WIDGETS[type]) throw new Error("Unknown element type \"" + type + "\". Use element_types to list them.");
    let parent;
    if (parentId) {
      parent = find(project, parentId);
    } else {
      parent = menuId ? findMenu(project, menuId) : menus(project)[menus(project).length - 1];
      if (!parent) parent = null;
    }
    if (!parent) return null; // no menu yet: the caller creates one
    if (parent.type === "Menu") {
      if (type === "Window") return { parent, index: parent.children.length };
      const w = lastWindow(parent);
      return w ? { parent: w, index: w.children.length } : { parent, index: parent.children.length };
    }
    if (type === "Window") throw new Error("A Window goes in a Menu: give the id of a Menu as parentId.");
    if (!P.isContainer(parent)) throw new Error(parent.type + " cannot hold other elements (its children must be in a container).");
    return { parent, index: parent.children.length };
  }

  function freeWindowPos(node, menu) {
    const base = W.getProp(node.props, "options.pos") || [0, 0];
    const same = (a, b) => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
    const taken = (p) => (menu.children || []).some((c) => c !== node && c.type === "Window"
      && same(W.getProp(c.props, "options.pos") || [0, 0], p));
    let pos = [base[0], base[1]];
    for (let n = 1; n <= 20 && taken(pos); n++) pos = [base[0] + 0.3 * n, base[1] - 0.3 * n];
    W.setProp(node.props, "options.pos", pos);
  }

  function newMenu(project, title, withWindow) {
    const m = W.createNode("Menu");
    m.props.title = title || T("Menu") + " " + (menus(project).length + 1);
    m.props.command = ""; // a new menu has no chat command until one is set (/ui stays with the first menu)
    m.children = withWindow === false ? [] : [W.createNode("Window")];
    return m;
  }

  const ops = {
    project_rename(project, a) {
      if (typeof a.name !== "string" || !a.name.trim()) throw new Error("name must be a non-empty string.");
      project.name = a.name.trim();
      return { name: project.name };
    },

    menu_create(project, a) {
      const m = newMenu(project, a.title, a.withWindow);
      project.root.children.push(m);
      return { id: m.id, title: m.props.title, windows: m.children.length };
    },

    menu_rename(project, a) {
      const m = findMenu(project, a.menuId);
      if (typeof a.title !== "string") throw new Error("title must be a string.");
      m.props.title = a.title;
      return { id: m.id, title: m.props.title };
    },

    menu_delete(project, a) {
      const m = findMenu(project, a.menuId);
      if (menus(project).length <= 1) throw new Error("A project keeps at least one menu.");
      project.root.children.splice(project.root.children.indexOf(m), 1);
      return { deleted: m.id, remainingMenus: menus(project).length };
    },

    menu_move(project, a) {
      const m = findMenu(project, a.menuId);
      const list = project.root.children;
      const from = list.indexOf(m);
      list.splice(from, 1);
      const to = Math.max(0, Math.min(list.length, Number.isInteger(a.index) ? a.index : list.length));
      list.splice(to, 0, m);
      return { id: m.id, index: to };
    },

    element_add(project, a) {
      let dest = destinationFor(project, a.type, a.parentId, a.menuId);
      if (!dest) {
        const m = newMenu(project, null, true);
        project.root.children.push(m);
        dest = destinationFor(project, a.type, m.id, null);
      }
      const node = W.createNode(a.type);
      applyProps(node, a.props);
      if (a.type === "Window" && dest.parent.type === "Menu") freeWindowPos(node, dest.parent);
      const list = dest.parent.children || (dest.parent.children = []);
      const at = Number.isInteger(a.index) ? Math.max(0, Math.min(list.length, a.index)) : dest.index;
      list.splice(at, 0, node);
      const menu = pageOf(project, node.id);
      return { id: node.id, type: node.type, parentId: dest.parent.id, menuId: menu ? menu.id : null, issues: issuesOf(node) };
    },

    element_update(project, a) {
      const node = find(project, a.id);
      if (node.type === "Menu") throw new Error("Use menu_rename to change a menu.");
      applyProps(node, a.props);
      return { id: node.id, type: node.type, issues: issuesOf(node) };
    },

    element_delete(project, a) {
      const node = find(project, a.id);
      if (node.type === "Menu") throw new Error("Use menu_delete to delete a menu.");
      P.removeNode(project.root, node.id);
      return { deleted: node.id, type: node.type };
    },

    element_move(project, a) {
      const node = find(project, a.id);
      if (node.type === "Menu") throw new Error("Use menu_move to reorder menus.");
      const where = a.position || "inside";
      if (!["before", "after", "inside"].includes(where)) throw new Error("position must be before, after or inside.");
      const target = find(project, a.targetId);
      if (where === "inside" && target.type === "Window" && node.type === "Window") throw new Error("A Window cannot go inside a Window.");
      if (node.type === "Window" && where !== "inside" && target.type !== "Window") throw new Error("A Window goes next to another Window or inside a Menu.");
      if (node.type === "Window" && where === "inside" && target.type !== "Menu") throw new Error("A Window goes inside a Menu.");
      if (!P.moveNode(project.root, node.id, target.id, where)) throw new Error("Move refused (the target is inside the element, or cannot hold it).");
      return { id: node.id, targetId: target.id, position: where };
    },

    element_duplicate(project, a) {
      const node = find(project, a.id);
      const loc = P.findParent(project.root, node.id);
      if (!loc) throw new Error("Cannot duplicate this element.");
      const copy = P.cloneWithNewIds(node);
      loc.parent.children.splice(loc.index + 1, 0, copy);
      return { id: copy.id, type: copy.type, after: node.id };
    },

    element_set_window(project, a) {
      const node = find(project, a.id);
      if (node.type !== "Window" && node.type !== "Child") throw new Error("Only Window and Child have a position and size.");
      const numbers = ["x", "y", "width", "height"].filter((k) => a[k] !== undefined);
      if (!numbers.length) throw new Error("Give at least one of x, y, width, height.");
      if (node.type === "Window" && (a.x !== undefined || a.y !== undefined)) {
        const cur = W.getProp(node.props, "options.pos") || [0, 0];
        W.setProp(node.props, "options.pos", [a.x !== undefined ? a.x : cur[0], a.y !== undefined ? a.y : cur[1]]);
      }
      if (a.width !== undefined || a.height !== undefined) {
        const key = node.type === "Window" ? "options.size" : "size";
        const cur = W.getProp(node.props, key) || [1, 1];
        W.setProp(node.props, key, [a.width !== undefined ? a.width : cur[0], a.height !== undefined ? a.height : cur[1]]);
      }
      return { id: node.id, position: W.getProp(node.props, "options.pos") || null, size: W.getProp(node.props, node.type === "Window" ? "options.size" : "size") || null, issues: issuesOf(node) };
    },
  };

  return { ops, find, findMenu, pageOf, lastWindow, labelOf, applyProps, issuesOf, menus, allowedKeys };
}

module.exports = { helpers };
