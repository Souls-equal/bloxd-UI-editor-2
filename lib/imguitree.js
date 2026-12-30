const ImGui = require("./imgui.js");

const ImGuiTree = (() => {
	const Fragment = "Fragment";

	function flatten(input, out = []) {
		for (const item of input) {
			if (Array.isArray(item)) flatten(item, out);
			else if (
				item !== null &&
				item !== undefined &&
				item !== false &&
				item !== true
			)
				out.push(item);
		}
		return out;
	}

	function h(type, props, ...children) {
		if (
			props == null ||
			typeof props !== "object" ||
			Array.isArray(props)
		) {
			children.unshift(props);
			props = {};
		}
		const supplied = children.length
			? children
			: props.children == null
				? []
				: [props.children];
		return { type, props, children: flatten(supplied) };
	}

	function childText(children) {
		return children
			.map((child) => {
				if (typeof child === "string" || typeof child === "number")
					return String(child);
				return "";
			})
			.join("");
	}

	function textValue(props, children) {
		if (props.text !== undefined) return String(props.text);
		if (props.value !== undefined) return String(props.value);
		if (props.label !== undefined) return String(props.label);
		return childText(children);
	}

	function changed(next, current) {
		if (Object.is(next, current)) return false;
		if (Array.isArray(next) && Array.isArray(current)) {
			return (
				next.length !== current.length ||
				next.some((v, i) => !Object.is(v, current[i]))
			);
		}
		return true;
	}

	function emitChange(props, next, current) {
		if (changed(next, current) && typeof props.onChange === "function")
			props.onChange(next);
	}

	function renderChildren(ui, children, context) {
		for (let i = 0; i < children.length; i++)
			renderNode(ui, children[i], context, i);
	}

	function renderNode(ui, node, context, index) {
		if (
			node === null ||
			node === undefined ||
			node === false ||
			node === true
		)
			return;
		if (Array.isArray(node)) {
			renderChildren(ui, node, context);
			return;
		}
		if (typeof node === "string" || typeof node === "number") {
			ui.pushID("text:" + index);
			try {
				ui.text("value", String(node));
			} finally {
				ui.popID();
			}
			return;
		}
		if (typeof node !== "object" || node.type === undefined) {
			throw new TypeError(
				"ImGuiTree: children must be nodes, strings, numbers, arrays, or null.",
			);
		}

		const type = node.type;
		const props = node.props || {};
		const children = node.children || [];
		const name =
			typeof type === "string"
				? type
				: type.displayName || type.name || "Component";
		const nodeKey =
			props.key !== undefined
				? props.key
				: props.id !== undefined
					? props.id
					: name + ":" + index;

		ui.pushID(String(nodeKey));
		try {
			if (type === Fragment || type === "Fragment") {
				renderChildren(ui, children, context);
				return;
			}

			if (typeof type === "function") {
				renderNode(
					ui,
					type(Object.assign({}, props, { children }), context),
					context,
					0,
				);
				return;
			}

			const key = String(
				props.widgetId !== undefined ? props.widgetId : "item",
			);
			const label =
				props.label !== undefined
					? String(props.label)
					: textValue(props, children);

			switch (type) {
				case "Window": {
					if (props.show === false) return;
					const options = Object.assign(
						{},
						props.options || {},
						props,
						{
							id: String(
								props.windowId !== undefined
									? props.windowId
									: props.id !== undefined
										? props.id
										: nodeKey,
							),
						},
					);
					const state = ui.beginWindow(
						props.title !== undefined ? String(props.title) : label,
						options,
					);
					if (!state.open) {
						if (state.closed && typeof props.onClose === "function")
							props.onClose();
						return;
					}
					try {
						if (state.visible)
							renderChildren(ui, children, context);
					} finally {
						ui.endWindow();
					}
					if (state.closed && typeof props.onClose === "function")
						props.onClose();
					return;
				}
				case "Child":
				case "Panel": {
					const size = props.size || props.dimensions || [0, 0.6];
					const options = Object.assign({}, props.options || {});
					if (
						props.bg !== undefined ||
						props.background !== undefined
					)
						options.bg = props.bg || props.background;
					if (ui.beginChild(key, size, options)) {
						try {
							renderChildren(ui, children, context);
						} finally {
							ui.endChild();
						}
					}
					return;
				}
				case "Group":
					ui.beginGroup();
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.endGroup();
					}
					return;
				case "Row":
				case "SameLine":
					for (let i = 0; i < children.length; i++) {
						if (i)
							ui.sameLine(
								props.gap !== undefined ? props.gap : null,
							);
						renderNode(ui, children[i], context, i);
					}
					return;
				case "Spacing":
					ui.spacing(
						props.amount !== undefined ? props.amount : 0.035,
					);
					return;
				case "NewLine":
					ui.newLine();
					return;
				case "Separator":
					ui.separator(key);
					return;
				case "SeparatorText":
					ui.separatorText(key, label);
					return;
				case "Dummy":
					ui.dummy(props.size || [0.1, 0.1]);
					return;
				case "Indent":
					ui.indent(props.width !== undefined ? props.width : null);
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.unindent(
							props.width !== undefined ? props.width : null,
						);
					}
					return;
				case "Disabled":
					ui.beginDisabled(props.disabled !== false);
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.endDisabled();
					}
					return;
				case "ItemWidth":
					ui.pushItemWidth(props.width);
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.popItemWidth();
					}
					return;
				case "StyleColor":
					ui.pushStyleColor(props.name, props.value);
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.popStyleColor();
					}
					return;
				case "StyleVar":
					ui.pushStyleVar(props.name, props.value);
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.popStyleVar();
					}
					return;

				case "Text":
					ui.text(key, textValue(props, children), props);
					return;
				case "TextColored":
					ui.textColored(
						key,
						props.color,
						textValue(props, children),
						props,
					);
					return;
				case "TextDisabled":
					ui.textDisabled(key, textValue(props, children), props);
					return;
				case "TextWrapped":
					ui.textWrapped(key, textValue(props, children), props);
					return;
				case "Bullet":
					ui.bullet(key);
					return;
				case "BulletText":
					ui.bulletText(key, textValue(props, children), props);
					return;
				case "Tooltip":
					ui.setTooltip(textValue(props, children));
					return;

				case "Button":
					if (
						ui.button(key, label, props) &&
						typeof props.onClick === "function"
					)
						props.onClick(context);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				case "SmallButton":
					if (
						ui.smallButton(key, label, props) &&
						typeof props.onClick === "function"
					)
						props.onClick(context);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				case "ArrowButton":
					if (
						ui.arrowButton(
							key,
							props.direction || "right",
							props,
						) &&
						typeof props.onClick === "function"
					)
						props.onClick(context);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				case "InvisibleButton":
					if (
						ui.invisibleButton(key, props.size) &&
						typeof props.onClick === "function"
					)
						props.onClick(context);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				case "ImageButton":
					if (
						ui.imageButton(
							key,
							props.icon,
							Object.assign({}, props, { label }),
						) &&
						typeof props.onClick === "function"
					)
						props.onClick(context);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				case "ColorButton":
					if (
						ui.colorButton(
							key,
							props.color || props.value,
							props,
						) &&
						typeof props.onClick === "function"
					)
						props.onClick(context);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				case "Checkbox": {
					const value =
						props.checked !== undefined
							? !!props.checked
							: !!props.value;
					const next = ui.checkbox(key, label, value);
					emitChange(props, next, value);
					if (props.tooltip) ui.setTooltip(props.tooltip);
					return;
				}
				case "RadioButton": {
					const selected = !!props.selected;
					if (ui.radioButton(key, label, selected)) {
						if (typeof props.onChange === "function")
							props.onChange(
								props.option !== undefined
									? props.option
									: true,
							);
						if (typeof props.onClick === "function")
							props.onClick(context);
					}
					return;
				}
				case "ProgressBar":
					ui.progressBar(
						key,
						props.value !== undefined
							? props.value
							: props.fraction,
						props,
					);
					return;
				case "SliderFloat": {
					const value = Number(props.value) || 0;
					emitChange(
						props,
						ui.sliderFloat(key, props.label || "", value, props),
						value,
					);
					return;
				}
				case "SliderInt": {
					const value = Number(props.value) || 0;
					emitChange(
						props,
						ui.sliderInt(key, props.label || "", value, props),
						value,
					);
					return;
				}
				case "DragFloat": {
					const value = Number(props.value) || 0;
					emitChange(
						props,
						ui.dragFloat(key, props.label || "", value, props),
						value,
					);
					return;
				}
				case "DragInt": {
					const value = Number(props.value) || 0;
					emitChange(
						props,
						ui.dragInt(key, props.label || "", value, props),
						value,
					);
					return;
				}
				case "InputText": {
					const value =
						props.value == null ? "" : String(props.value);
					emitChange(props, ui.inputText(key, value, props), value);
					return;
				}
				case "InputInt": {
					const value = Number(props.value) || 0;
					emitChange(
						props,
						ui.inputInt(key, props.label || "", value, props),
						value,
					);
					return;
				}
				case "InputFloat": {
					const value = Number(props.value) || 0;
					emitChange(
						props,
						ui.inputFloat(key, props.label || "", value, props),
						value,
					);
					return;
				}
				case "ColorEdit3":
				case "ColorEdit4": {
					const value =
						props.value ||
						(type === "ColorEdit3"
							? [255, 255, 255]
							: [255, 255, 255, 1]);
					const next =
						type === "ColorEdit3"
							? ui.colorEdit3(key, props.label || "", value)
							: ui.colorEdit4(key, props.label || "", value);
					emitChange(props, next, value);
					return;
				}
                case "ColorPicker4": {
                    const value = props.value || [255, 255, 255, 1];
                    const next = ui.colorPicker4(key, value, props);
                
                    emitChange(props, next, value);
                    return;
                }
				case "Combo":
				case "Select": {
					const items = props.items || props.options || [];
					const value = Number.isInteger(props.value)
						? props.value
						: 0;
					emitChange(
						props,
						ui.combo(key, props.label || "", items, value, props),
						value,
					);
					return;
				}
				case "ListBox": {
					const items = props.items || props.options || [];
					const value = Number.isInteger(props.value)
						? props.value
						: 0;
					emitChange(
						props,
						ui.listBox(key, items, value, props),
						value,
					);
					return;
				}
				case "Selectable": {
					const selected = !!props.selected;
					if (
						ui.selectable(key, label, selected, props) &&
						typeof props.onChange === "function"
					)
						props.onChange(true);
					return;
				}
				case "PlotLines":
					ui.plotLines(
						key,
						props.label || "",
						props.values || [],
						props,
					);
					return;
				case "PlotHistogram":
					ui.plotHistogram(
						key,
						props.label || "",
						props.values || [],
						props,
					);
					return;
				case "Table":
					ui.table(key, props.columns || [], props.rows || []);
					return;

				case "Section":
				case "CollapsingHeader": {
					const open = !!props.open;
					const next = ui.collapsingHeader(key, label, open);
					emitChange(props, next, open);
					if (next) renderChildren(ui, children, context);
					return;
				}
				case "Tree": {
					const open = ui.treeNode(key, label, !!props.defaultOpen);
					if (open) {
						try {
							renderChildren(ui, children, context);
						} finally {
							ui.treePop();
						}
					}
					return;
				}
				case "TabBar": {
					if (!ui.beginTabBar(key)) return;
					try {
						renderChildren(ui, children, context);
					} finally {
						ui.endTabBar();
					}
					return;
				}
				case "Tab": {
					if (ui.beginTabItem(props.label || label)) {
						try {
							renderChildren(ui, children, context);
						} finally {
							ui.endTabItem();
						}
					}
					return;
				}
				case "MenuBar":
					ui.menuBar(props.menus || []);
					return;
				default:
					throw new Error(
						"ImGuiTree: unknown element type '" +
							String(type) +
							"'.",
					);
			}
		} finally {
			if (TOOLTIP_TYPES.has(name) && props.tooltip) ui.setTooltip(String(props.tooltip));
			ui.popID();
		}
	}

	// Elements that can show a tooltip on hover (their prop "tooltip"): the tooltip is set after the element is drawn.
	const TOOLTIP_TYPES = new Set([
		"Button", "SmallButton", "ArrowButton", "ImageButton", "Checkbox", "RadioButton", "Selectable", "ColorButton",
	]);

	function render(ui, tree, context) {
		if (!ui || typeof ui.beginFrame !== "function")
			throw new TypeError("ImGuiTree.render expected an ImGui instance.");
		ui.beginFrame();
		let error = null;
		try {
			renderNode(ui, tree, context || {}, 0);
		} catch (err) {
			error = err;
		}
		try {
			ui.endFrame();
		} catch (err) {
			if (!error) error = err;
		}
		if (error) throw error;
	}

	// setup({ gui(playerId), state(playerId), app(state, playerId), command }) runs the whole interface.
	// Each player gets an ImGui (options from gui) and a state object (from state); app returns the tree that is
	// drawn at each tick while the interface is open. The command (default "ui") opens and closes it.
	function setup(options = {}) {
		// A reload of the code while a player has the ui open: their camera and position go back to what they were.
		const bloxd = globalThis.api;
		if (bloxd && typeof bloxd.getPlayerIds === "function") {
			for (const playerId of bloxd.getPlayerIds()) ImGui.restoreIfNeeded(playerId);
		}
		const guis = {};
		const states = {};
		const api = {
			gui(playerId) {
				if (!guis[playerId])
					guis[playerId] = new ImGui(
						playerId,
						options.gui ? options.gui(playerId) : {},
					);
				return guis[playerId];
			},
			state(playerId) {
				if (!states[playerId])
					states[playerId] = options.state ? options.state(playerId) : {};
				return states[playerId];
			},
			isOpen(playerId) {
				return Boolean(guis[playerId] && guis[playerId].isOpen);
			},
			open(playerId) {
				api.gui(playerId).open();
			},
			close(playerId) {
				if (guis[playerId]) guis[playerId].close();
			},
		};
		const command = options.command ?? "ui";

		globalThis.tick = () => {
			for (const playerId in guis) {
				const gui = guis[playerId];
				if (!gui.isOpen) continue;
				gui.pinPlayer();
				render(gui, options.app(api.state(playerId), playerId));
			}
		};
		globalThis.onPlayerLeave = (playerId) => {
			if (guis[playerId]) guis[playerId].destroy();
			delete guis[playerId];
			delete states[playerId];
		};
		globalThis.onPlayerClick = (playerId, wasAltClick, x, y, z, block, targetEId) => {
			if (guis[playerId]) guis[playerId].handleClick(targetEId, wasAltClick);
		};
		globalThis.onPlayerClickUp = (playerId) => {
			if (guis[playerId]) guis[playerId].handleClickUp();
		};
		globalThis.onPlayerChat = (playerId, message) => {
			if (guis[playerId] && guis[playerId].submitText(message)) return false;
		};
		globalThis.playerCommand = (playerId, text) => {
			if (String(text).trim() !== command) return;
			if (api.isOpen(playerId)) api.close(playerId);
			else api.open(playerId);
			return true;
		};
		return api;
	}

	return { Fragment, h, createElement: h, render, setup };
})();

module.exports = ImGuiTree;
