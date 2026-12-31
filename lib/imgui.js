/* ImGui for Bloxd.io
   Uses rendering tech from uiLib 1.1.0 by _Xenon_ (tech discovered by MangoIsSleepy). */

const L = Object.freeze({
	BORDER: 0,
	HIT: 0.4,
	BODY: 1,
	CHROME: 2,
	FRAME: 2.5,
	WIDGET: 3,
	DECOR: 3.5,
	TEXT: 4,
	TOP: 5,
	DBG: 6,
});
const G = {
	down: "\u25BC",
	right: "\u25B6",
	left: "\u25C0",
	up: "\u25B2",
	close: "\u00D7",
	check: "\u2713",
	grip: "\u25E2",
	bullet: "\u2022",
	dotOn: "\u25CF",
	dotOff: "\u25CB",
};
const FITS = [
	[1.148, -26.87],
	[1.169, -26.02],
	[1.258, -30.04],
];
const FONTS = {
	sans: { A: 0x1d5a0, a: 0x1d5ba, d: 0x1d7e2, lw: 0.58 },
	mono: { A: 0x1d670, a: 0x1d68a, d: 0x1d7f6, lw: 0.6 },
	default: { nat: 1, lw: 0.6 },
};


const PLACE_DEFAULT = [16, 8008, 8];
const SLOT_GAP = 64;
const SCREEN_W = 1600;
const SCREEN_H = 1000;
const DISTANCE = 14;
const HALF_HEIGHT = 5.1;
const TEXT_DISTANCE = 6;
const MOST_PLANES = 4;
const PLANE_GAP = 0.5;
const PIXEL = 0.2 / 64;
const LETTER_WIDTH = 0.6;
const LETTER_DROP = 0.365;
const LINE_LETTERS = 31;
const PART_LETTERS = 18;
const BOX_BUDGET = 1250;
const LINE_GAP = 30;
const MAX_PITCH = 230;
const PART_WIDTH = 320;
const BAND_MARGIN = 0.6;
const END_PITCH = 58;
const GLOW = 0.55;
const MIN_CARRIERS = 3;
const CARRIER_SIZE = 0.0001;
const REPEAT_TICKS = 20;
const REPEAT_TICKS_NEW = 4;
const REPEATS_NEW = 3;
const REPEATS_PER_TICK = 4;
const REFRESH_TICKS = 10;
const SHOW_TICKS = [4, 8, 24, 64, 144];
const WORLD_SCALE = 2.2;
// Calibrage mesuré sur Bloxd (docs/calibration-texte.js, variante C retenue) :
// l'ancre Y du texte est rendue à 0,8232 fois la valeur demandée.
const TEXT_Y_MUL = 0.8232;
const RETURN_KEY = "uilib_return";
const MARK = "#0a1b2f";
const NODES = [
	["TorsoNode", 0, 0.75],
	["HeadMesh", 0, 1.438],
	["ArmLeftMesh", 0.312, 1.312],
	["ArmRightMesh", -0.312, 1.312],
	["LegLeftMesh", 0.125, 0.75],
	["LegRightMesh", -0.125, 0.75],
];
const COL_STARTS = [0, 320, 640, 960, 1280];
const activeSlots = new Map();
const blanks = Object.create(null);

const safe = (fn) => {
	try {
		return fn();
	} catch {
		return undefined;
	}
};
const cp = (n) =>
	n <= 0xffff
		? String.fromCharCode(n)
		: String.fromCharCode(
				0xd800 + ((n - 0x10000) >> 10),
				0xdc00 + ((n - 0x10000) & 0x3ff),
			);
const xyz = (v) =>
	Array.isArray(v)
		? [v[0] || 0, v[1] || 0, v[2] || 0]
		: [v.x || 0, v.y || 0, v.z || 0];
const xy = (v) =>
	Array.isArray(v) ? [v[0] || 0, v[1] || 0] : [v.x || 0, v.y || 0];

const unit = () => (2 * HALF_HEIGHT) / SCREEN_H;
const toX = (px) => (px - SCREEN_W / 2) * unit();
const planeZ = (plane) => TEXT_DISTANCE - plane * PLANE_GAP;
const pixelUnits = (plane) => (PIXEL * DISTANCE) / planeZ(plane);
const bandHeight = (bands) => (2 * HALF_HEIGHT) / bands;
const boxHeight = (area) =>
	Math.ceil((BAND_MARGIN + bandHeight(area.bands)) / area.units) +
	14 +
	END_PITCH +
	22.5;
const boxZ = (plane, step) =>
	plane
		? planeZ(plane - 1) - 0.05 - Math.min(step, 40) * 0.01
		: DISTANCE - Math.min(step, 380) * 0.02;
const overlaps = (a, b) =>
	a.left < b.right &&
	b.left < a.right &&
	a.bottom < b.top &&
	b.bottom < a.top;
const isSame = (a, b, gap) =>
	Math.abs(a[0] - b[0]) < gap &&
	Math.abs(a[1] - b[1]) < gap &&
	Math.abs(a[2] - b[2]) < gap;
const gapLetters = (gap, height) =>
	gap < 0.5 ? 0 : Math.ceil(gap / (height * LETTER_WIDTH) - 0.001);
const spaces = (width, count) => ({
	str: " ".repeat(count),
	style: { fontSize: (width / count / LETTER_WIDTH).toFixed(2) + "px" },
});

function splitDrop(drop, font = 0) {
	let count = Math.max(1, Math.ceil(drop / MAX_PITCH));
	while (count > 1 && drop / count - LINE_GAP < font) count--;
	return [count, drop / count - LINE_GAP];
}

function parseCol(c) {
	if (Array.isArray(c))
		return [c[0] ?? 255, c[1] ?? 255, c[2] ?? 255, c[3] ?? 1];
	if (typeof c === "string" && c.startsWith("#")) {
		let h = c.slice(1);
		if (h.length === 3 || h.length === 4)
			h = h
				.split("")
				.map((x) => x + x)
				.join("");
		const n = parseInt(h.slice(0, 6), 16);
		return [
			(n >> 16) & 255,
			(n >> 8) & 255,
			n & 255,
			h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
		];
	}
	return [c?.r ?? 255, c?.g ?? 255, c?.b ?? 255, c?.a ?? 1];
}
const toHex = (c, a = false) => {
	const [r, g, b, al] = parseCol(c),
		h = (n) =>
			Math.round(Math.max(0, Math.min(255, n)))
				.toString(16)
				.padStart(2, "0");
	return `#${h(r)}${h(g)}${h(b)}${a ? h(al * 255) : ""}`;
};
const toRgb = (c, bg) => {
	const [r, g, b, a] = parseCol(c);
	if (a >= 0.995 || !bg)
		return [
			Math.round(Math.max(0, Math.min(255, r))),
			Math.round(Math.max(0, Math.min(255, g))),
			Math.round(Math.max(0, Math.min(255, b))),
		];
	const [br, bg0, bb] = parseCol(bg);
	return [
		Math.round(r * a + br * (1 - a)),
		Math.round(g * a + bg0 * (1 - a)),
		Math.round(b * a + bb * (1 - a)),
	];
};
const toBloxd = (c) =>
	parseCol(c)
		.slice(0, 3)
		.map((t, i) =>
			Math.round(
				Math.max(0, Math.min(255, (t - FITS[i][1]) / FITS[i][0])),
			),
		);
const toHsv = (c) => {
	const [r, g, b] = parseCol(c).map((v) => v / 255),
		mx = Math.max(r, g, b),
		d = mx - Math.min(r, g, b);
	let h = 0;
	if (d)
		h =
			mx === r
				? ((g - b) / d + 6) % 6
				: mx === g
					? (b - r) / d + 2
					: (r - g) / d + 4;
	return { h: h / 6, s: mx ? d / mx : 0, v: mx };
};
const fromHsv = (h, s, v, a = 1) => {
	const f = (n) => {
		const k = (n + h * 6) % 6;
		return Math.round(
			(v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255,
		);
	};
	return [f(5), f(3), f(1), a];
};

function columnAreas(bands, plane = 0) {
	const areas = [];
	for (let i = 0; i < COL_STARTS.length; i++) {
		const x = COL_STARTS[i];
		const next = i + 1 < COL_STARTS.length ? COL_STARTS[i + 1] : SCREEN_W;
		for (let band = 0; band < bands; band++) {
			areas.push({
				id: `${x}|${bands}|${band}${plane ? "|" + plane : ""}`,
				bands,
				plane,
				units: pixelUnits(plane),
				left: toX(x),
				right: toX(Math.min(SCREEN_W, next + PART_WIDTH)),
				top: HALF_HEIGHT - band * bandHeight(bands) + BAND_MARGIN,
				count: 0,
			});
		}
	}
	return areas;
}

function tryAddPart(area, box, part, isEmpty) {
	const last = box.lines[box.lines.length - 1];
	const drop = (box.bottom - part.bottom) / area.units;
	const partLen = Array.from(part.text).length;
	let cost = JSON.stringify(part.text).length + 66;
	if (last && Math.abs(drop) < 3) {
		const gap = (part.left - last.right) / area.units;
		const need = gapLetters(gap, last.height);
		if (need) cost += 46 + need;
		if (
			gap < -1 ||
			part.font > last.height ||
			part.right > area.right ||
			box.cost + cost > BOX_BUDGET
		)
			return false;
		if (last.letters + need + partLen > LINE_LETTERS) return false;
		last.letters += need + partLen;
		last.right = part.right;
		last.parts.push(part);
	} else {
		const [count, height] = splitDrop(drop, part.font);
		const need = gapLetters((part.left - area.left) / area.units, height);
		cost += 46 + (need ? 46 + need : 0);
		const letters = need + partLen;
		if (
			!isEmpty &&
			(height < part.font ||
				letters > LINE_LETTERS ||
				box.cost + cost > BOX_BUDGET)
		)
			return false;
		box.lines.push({
			right: part.right,
			count,
			height,
			letters,
			parts: [part],
		});
		box.bottom = part.bottom;
	}
	box.cost += cost;
	return true;
}

function splitTexts(texts, areas) {
	const { bands, units } = areas[0];
	const lists = areas.map(() => []);
	for (const t of texts) {
		const font = t.fontH / units;
		const lw = t.lw ?? LETTER_WIDTH;
		const letter = font * lw * units;
		const chars = Array.from(t.text);
		const start = t.x - 0.5 * chars.length * letter;
		const bottom = t.y * TEXT_Y_MUL - LETTER_DROP * font * units;
		const most = Math.max(
			1,
			Math.min(PART_LETTERS, Math.floor((PART_WIDTH * unit()) / letter)),
		);
		const band = Math.max(
			0,
			Math.min(
				bands - 1,
				Math.floor((HALF_HEIGHT - bottom) / bandHeight(bands)),
			),
		);
		let next = 0;
		for (let i = 0; i < chars.length; i = next) {
			let space = -1;
			const lim = Math.min(chars.length - 1, i + most - 1);
			for (let j = lim; j >= i; j--)
				if (chars[j] === " ") {
					space = j;
					break;
				}
			next =
				chars.length - i <= most
					? chars.length
					: space > i
						? space + 1
						: i + most;
			const text = chars.slice(i, next).join("");
			const left = start + i * letter;
			let index = 0;
			while (
				index + bands < areas.length &&
				areas[index + bands].left <= left + 0.001
			)
				index += bands;
			lists[index + band].push({
				text,
				font,
				bottom,
				left,
				right: left + (next - i) * letter,
				color: t.color,
			});
		}
	}
	return lists;
}

function packParts(area, parts) {
	parts.sort((a, b) =>
		Math.abs(a.bottom - b.bottom) < 3 * area.units
			? a.left - b.left
			: b.bottom - a.bottom,
	);
	const boxes = [];
	const addBox = () => {
		const box = { lines: [], bottom: area.top + 14 * area.units, cost: 0 };
		boxes.push(box);
		return box;
	};
	for (const part of parts)
		if (!boxes.some((box) => tryAddPart(area, box, part, false)))
			tryAddPart(area, addBox(), part, true);
	while (boxes.length < area.count) addBox();
	return boxes;
}

function shapeBox(area, box, index, place) {
	const content = [];
	let isNewLine = false;
	const add = (item) => {
		content.push(
			isNewLine ? { str: "\n" + item.str, style: item.style } : item,
		);
		isNewLine = false;
	};
	const addEmptyLines = (count, height) => {
		for (let i = 0; i < count; i++) {
			add(spaces(height * LETTER_WIDTH, 1));
			isNewLine = true;
		}
	};
	let used = 0;
	for (const line of box.lines) {
		addEmptyLines(line.count - 1, line.height);
		let at = area.left;
		for (const part of line.parts) {
			const gap = (part.left - at) / area.units;
			const count = gapLetters(gap, line.height);
			if (count) add(spaces(gap, count));
			add({
				str: part.text,
				style: {
					fontSize: part.font.toFixed(2) + "px",
					color: part.color,
				},
			});
			at = part.right;
		}
		addEmptyLines(1, line.height);
		used += line.count * (line.height + LINE_GAP);
	}
	const rest = Math.max(END_PITCH, boxHeight(area) - 22 - used);
	const [count, height] = splitDrop(rest);
	const width =
		Math.ceil(
			(area.right - area.left) / area.units + MAX_PITCH * LETTER_WIDTH,
		) + 0.5;
	addEmptyLines(count - 1, height);
	add(spaces(width - height * LETTER_WIDTH, 60));
	add(spaces(height * LETTER_WIDTH, 1));
	const half = ((width + 90) * PIXEL) / 2;
	const depth = planeZ(area.plane);
	const ratio = depth / DISTANCE;
	const middle = area.left * ratio - 15 * PIXEL + half;
	const side = 0.6 + half;
	const denom = Math.max(1e-6, middle * middle + depth * depth - side * side);
	const turn = side / Math.sqrt(denom);
	const pos = [
		place[0] + (middle - turn * depth) / (1 + turn * turn),
		area.top * ratio - 2.1,
		place[2] + (depth + turn * middle) / (1 + turn * turn),
	];
	const look = JSON.stringify(content);
	const shape = {
		key: `${area.id}|${index}`,
		pos,
		content,
		look,
		is_blank: !box.lines.length,
		bands: area.bands,
	};
	shape.blank = shape.is_blank ? shape : getBlankBox(area, place);
	return shape;
}

function getBlankBox(area, place) {
	const key = `${place[0]}|${place[2]}|${area.id}|${area.right}`;
	if (!blanks[key]) blanks[key] = shapeBox(area, { lines: [] }, 0, place);
	return blanks[key];
}

const SAVE_OPTS = [
	"gameCamera",
	"useInventory",
	"useFullInventory",
	"gravityMultiplier",
	"walkingSpeed",
	"runningSpeed",
	"speedMultiplier",
	"jumpAmount",
	"airJumpCount",
	"canChange",
	"blockReach",
	"visionMinLightColour",
	"canSeeNametagsThroughWalls",
];

class ImGui {
	constructor(playerId, opts = {}) {
		this.playerId = playerId;
		this.place = xyz(opts.place || PLACE_DEFAULT);
		this.worldScale = opts.worldScale ?? WORLD_SCALE;
		this.bands = Math.max(1, Math.min(10, Math.round(opts.quality ?? 3)));
		this.fov = opts.fov ?? 80;
		this.visible = HALF_HEIGHT * (this.fov / 80);
		this.hideHud = opts.hideHud ?? true;
		this.freezePlayer = opts.freezePlayer ?? true;
		this.maxBoxes = opts.maxBoxes ?? 160;
		this.cursorOriginMode = opts.cursorOriginMode ?? "camera";
		this.eyeHeight = opts.eyeHeight ?? 1.6;
		this.cursorOffset = xy(opts.cursorOffset || [0, 0]);
		this.cursorDeadzone = opts.cursorDeadzone ?? 0.008;
		this.dragBounds = xy(opts.dragBounds || [3.4, 2.15]);
		this.showCursor = Boolean(opts.showCursor);
		this.useMathFonts = opts.useMathFonts ?? true;
		this.useColorFit = opts.useColorFit ?? true;
		this.chunkCheck = false;
		this.uiScale = Math.max(0.5, Math.min(2.0, opts.uiScale ?? 1.0));

		this.style = Object.assign(
			{
				windowBg: "#151718",
				windowBorder: "#3A424E",
				childBg: "#101214",
				popupBg: "#141618",
				titleBg: "#243F61",
				titleBgHover: "#2F517C",
				menuBarBg: "#232528",
				tooltipBg: "#141618",
				frameBg: "#1B2D44",
				frameBgHover: "#294466",
				frameBgActive: "#355985",
				button: "#2C5A92",
				buttonHover: "#3B74B8",
				buttonActive: "#4696FA",
				header: "#223B5B",
				headerHover: "#315888",
				headerActive: "#3E6FAE",
				tab: "#1D3450",
				tabHover: "#34629A",
				tabActive: "#2A5080",
				sliderGrab: "#3D85E0",
				sliderGrabActive: "#56A2FA",
				separator: "#424852",
				plotBg: "#182230",
				plotLine: "#9C9C9C",
				plotHist: "#E6B300",
				text: "#f2f4f8",
				textDisabled: "#8c93a0",
				textCheck: "#56a8ff",
				textGrip: "#4278b8",
				fontMode: "sans",
				textScale: 1.2,
				charWidth: 0.0025,
				titleFontSize: 18,
				bodyFontSize: 17,
				smallFontSize: 15,
				windowPadding: [0.06, 0.05],
				framePadding: [0.045, 0.025],
				itemSpacing: [0.045, 0.032],
				indentSpacing: 0.14,
				borderSize: 0,
				rounding: 0,
				titleHeight: 0.165,
				menuBarHeight: 0.145,
				frameHeight: 0.155,
				checkboxSize: 0.145,
				sliderGrabWidth: 0.075,
				minWindowSize: [1.2, 0.42],
				maxWindowSize: [5.2, 4.2],
				nameTagOffset: [0, -0.44],
				gripOffset: [-0.048, 0.048],
				closeOffset: [-0.085, 0],
				splitTextToBlocks: true,
			},
			opts.style || {},
		);

		this.isOpen = false;
		this.anchorPos = [0, 0, 0];
		this.camPos = [0, 0, -DISTANCE / this.worldScale];
		this.origin = [0, 0, 0];
		this.chunksLoaded = true;
		this.states = Object.create(null);
		this._zc = 1;
		this._trees = Object.create(null);
		this._tabs = Object.create(null);
		this._lists = Object.create(null);
		this.slots = Object.create(null);
		this.entityToKey = Object.create(null);
		this._slot = -1;
		this._view = null;
		this._record = null;
		this._isHeld = false;
		this._tick = 0;
		this._fresh = [];
		this._unsure = [];
		this._mostBoxes = Object.create(null);
		this._isFull = false;
		this.stats = { total: 0, boxes: 0, tags: 0, carriers: 0, dropped: 0 };
		this._resetInput();
		this._initFrame();
	}

	_resetInput() {
		Object.assign(this, {
			clickedId: null,
			hoveredId: null,
			flashId: null,
			flashUntil: 0,
			lastClickAt: 0,
			cursor: null,
			drag: null,
			textFocus: null,
			_sub: null,
			_pick: null,
			_sClick: null,
			popup: null,
			_grace: null,
			_deactId: null,
			_cmds: [],
			_rects: [],
			_idKey: Object.create(null),
			_sliders: Object.create(null),
			_drags: Object.create(null),
			_commits: Object.create(null),
		});
	}

	_initFrame() {
		Object.assign(this, {
			_now: 0,
			_win: null,
			_winId: "win",
			_winZ: 0,
			_skip: false,
			_wlx: 0,
			_wrx: 0,
			_wcx: 0,
			_ww: 2.4,
			_cy: 0,
			_lastBy: 0,
			_same: false,
			_rx: 0,
			_ty: 0,
			_indent: 0,
			_tip: null,
			_idStack: [],
			_scStack: [],
			_svStack: [],
			_iwStack: [],
			_disStack: [],
			_grpStack: [],
			_chStack: [],
			_trStack: [],
			_cmbStack: [],
			_mb: null,
			_tb: null,
			_lastId: null,
			_lastHov: false,
			_lastAct: false,
			_lastClk: false,
		});
	}

	_s(v) {
		return v * this.uiScale;
	}
	_ts() {
		return this.style.textScale * this.uiScale;
	}
	_px(x) {
		return x;
	}
	_py(y) {
		return y;
	}
	_slotY() {
		return this.place[1] + this._slot * SLOT_GAP;
	}
	_toWorld(x, y, z) {
		return [
			this.place[0] + (x * z) / DISTANCE,
			this._view.y + (y * z) / DISTANCE,
			this.place[2] + z,
		];
	}

	_fontLw(mode = this.style.fontMode) {
		if (!this.useMathFonts) return LETTER_WIDTH;
		return FONTS[mode]?.lw ?? LETTER_WIDTH;
	}

	_fontH(px = this.style.bodyFontSize) {
		return (
			(Math.max(8, Math.round(px * this._ts())) * this.style.charWidth) /
			LETTER_WIDTH
		);
	}

	_textW(str, px = this.style.bodyFontSize, mode = this.style.fontMode) {
		const s = String(str ?? "");
		if (!s) return 0;
		return Array.from(s).length * this._fontH(px) * this._fontLw(mode);
	}

	_format(str, mode = this.style.fontMode) {
		if (!this.useMathFonts) return String(str ?? "");
		const s = String(str ?? ""),
			sp = FONTS[mode];
		if (!s || !sp || sp.nat) return s;
		return Array.from(s)
			.map((ch) => {
				const c = ch.charCodeAt(0);
				return c >= 65 && c <= 90
					? cp(sp.A + c - 65)
					: c >= 97 && c <= 122
						? cp(sp.a + c - 97)
						: sp.d != null && c >= 48 && c <= 57
							? cp(sp.d + c - 48)
							: ch;
			})
			.join("");
	}

	_leftX(lx, str, px, mode) {
		return lx + this._textW(str, px, mode) / 2;
	}
	_wrap(str, maxW, px) {
		return String(str ?? "")
			.split("\n")
			.flatMap((p) => {
				if (!p) return [""];
				let line = "",
					out = [];
				for (const w of p.split(" ")) {
					const c = line ? `${line} ${w}` : w;
					if (line && this._textW(c, px) > maxW) {
						out.push(line);
						line = w;
					} else line = c;
				}
				if (line) out.push(line);
				return out.length ? out : [""];
			});
	}

	_cameraOpts() {
		const y = this._slotY();
		return {
			mode: "fixed",
			position: [this.place[0], y, this.place[2]],
			lookAt: [this.place[0], y, this.place[2] + DISTANCE],
			fov: (Math.atan(this.visible / DISTANCE) * 360) / Math.PI,
			playerFacing: "cursor",
			blendInMs: 0,
			hideHud: this.hideHud,
		};
	}

	_applyFreezeOpts() {
		api.setClientOptions(this.playerId, {
			walkingSpeed: 0,
			runningSpeed: 0,
			speedMultiplier: 0,
			jumpAmount: 0,
			airJumpCount: 0,
		});
	}

	_restoreOption(opt, val) {
		if (opt === "gameCamera")
			val = Object.assign({ mode: "default" }, val || {}, {
				blendInMs: 0,
			});
		if (val === null || val === undefined)
			safe(() => api.setClientOptionToDefault(this.playerId, opt));
		else safe(() => api.setClientOption(this.playerId, opt, val));
	}

	open() {
		const pos = api.getPosition(this.playerId);
		if (!pos || safe(() => api.isAlive(this.playerId)) === false) return;
		if (this.isOpen) {
			this._applyCam();
			return;
		}

		this._resetInput();
		const used = new Set(activeSlots.values());
		let slot = 0;
		while (used.has(slot)) slot++;
		this._slot = slot;
		activeSlots.set(this.playerId, slot);

		const saved = {};
		for (const opt of SAVE_OPTS)
			saved[opt] = safe(() => api.getClientOption(this.playerId, opt));
		this._record = { pos: [pos[0], pos[1], pos[2]], options: saved };
		safe(() =>
			api.setPlayerDbValue(
				this.playerId,
				RETURN_KEY,
				JSON.stringify(this._record),
			),
		);

		this._tick = 0;
		this._fresh = [];
		this._unsure = [];
		this._mostBoxes = Object.create(null);
		this._isFull = false;
		this._isHeld = false;
		const y = this._slotY();
		this._view = { y, carriers: [], labels: Object.create(null) };
		this.anchorPos = [this.place[0], y - 1.6, this.place[2]];
		this.isOpen = true;
		this.chunksLoaded = true;

		api.setClientOptions(this.playerId, {
			gameCamera: this._cameraOpts(),
			useInventory: false,
			useFullInventory: false,
			gravityMultiplier: 0,
			canChange: false,
			blockReach: 20,
			visionMinLightColour: "#ffffff",
			canSeeNametagsThroughWalls: false,
		});
		if (this.freezePlayer) this._applyFreezeOpts();
		api.setVelocity(this.playerId, 0, 0, 0);
		api.setPosition(
			this.playerId,
			this.anchorPos[0],
			this.anchorPos[1],
			this.anchorPos[2],
		);
		this._isHeld = true;
	}

	_applyCam() {
		if (this.isOpen && this._view)
			api.setClientOption(
				this.playerId,
				"gameCamera",
				this._cameraOpts(),
			);
	}

	close(isDead = false) {
		if (!this.isOpen && !this._record) return;
		this.isOpen = false;
		this._resetInput();
		this.destroy();
		const rec = this._record;
		this._record = null;
		if (rec) {
			for (const opt of SAVE_OPTS)
				this._restoreOption(opt, rec.options[opt]);
			if (!isDead && rec.pos) {
				api.setPosition(
					this.playerId,
					rec.pos[0],
					rec.pos[1],
					rec.pos[2],
				);
				api.setVelocity(this.playerId, 0, 0, 0);
			}
			safe(() => api.deletePlayerDbValue(this.playerId, RETURN_KEY));
		}
	}

	toggle() {
		this.isOpen ? this.close() : this.open();
	}
	setFov(f) {
		if (f !== this.fov) {
			this.fov = f;
			this.visible = HALF_HEIGHT * (f / 80);
			if (this.isOpen) this._applyCam();
		}
	}
	setFreeze(f) {
		if (f === this.freezePlayer) return;
		this.freezePlayer = f;
		if (!this.isOpen) return;
		if (f) {
			this._applyFreezeOpts();
			this.pinPlayer();
		} else if (this._record) {
			for (const opt of [
				"walkingSpeed",
				"runningSpeed",
				"speedMultiplier",
				"jumpAmount",
				"airJumpCount",
			]) {
				this._restoreOption(opt, this._record.options[opt]);
			}
		}
	}
	setUiScale(v) {
		const c = Math.max(0.5, Math.min(2.0, Number(v) || 1)),
			r = c / this.uiScale;
		if (Math.abs(c - this.uiScale) < 1e-4) return;
		this.uiScale = c;
		for (const id in this.states) {
			const w = this.states[id],
				cx = w.left + w.w / 2,
				top = w.top;
			w.w *= r;
			if (w.h != null) w.h *= r;
			w.lastH *= r;
			w.left = cx * r - w.w / 2;
			w.top = top * r;
		}
	}
	resetWindows() {
		this.states = Object.create(null);
		this._zc = 1;
		this.drag = null;
	}

	pinPlayer() {
		if (!this.isOpen || !this._view) return;
		if (safe(() => api.isAlive(this.playerId)) === false) {
			this.close(true);
			return;
		}
		const spot = this.anchorPos;
		const cur = api.getPosition(this.playerId);
		if (!this._isHeld || !cur || !isSame(cur, spot, 0.35)) {
			this._isHeld = true;
			api.setPosition(this.playerId, spot[0], spot[1], spot[2]);
			api.setVelocity(this.playerId, 0, 0, 0);
		} else if (this.freezePlayer) {
			const v = safe(() => api.getVelocity(this.playerId));
			if (v && Math.hypot(v[0], v[1], v[2]) > 0.01)
				api.setVelocity(this.playerId, 0, 0, 0);
		}
	}

	getCursorPos() {
		const info = safe(() => api.getPlayerFacingInfo(this.playerId));
		if (!info || !Array.isArray(info.dir) || info.dir[2] <= 0.0001)
			return null;
		const t = DISTANCE / info.dir[2];
		return [
			(info.dir[0] * t) / this.worldScale + this.cursorOffset[0],
			(info.dir[1] * t) / this.worldScale + this.cursorOffset[1],
		];
	}

	_hitTest(c, sticky = null) {
		if (!c) return null;
		let best = null,
			st = null;
		for (const r of this._rects) {
			const x = c[0],
				y = c[1];
			if (
				r.id === sticky &&
				x >= r.lx - 0.02 &&
				x <= r.rx + 0.02 &&
				y >= r.by - 0.02 &&
				y <= r.ty + 0.02
			)
				st = r;
			if (
				x >= r.lx &&
				x <= r.rx &&
				y >= r.by &&
				y <= r.ty &&
				(!best || r.zScore >= best.zScore)
			)
				best = r;
		}
		return st && (!best || best.zScore <= st.zScore) ? st : best;
	}

	handleClick(targetEId = null, alt = false) {
		if (!this.isOpen || alt) return;
		const c = this.getCursorPos();
		if (c) this.cursor = c;
		const rh = this._hitTest(c),
			id = rh
				? rh.id
				: targetEId != null
					? this._idKey[this.entityToKey[targetEId]]
					: null;
		if (
			this.popup &&
			!(
				id &&
				(id.startsWith("popup__") ||
					id.includes("__menu_") ||
					id === this.popup.opener)
			)
		) {
			this.popup = null;
			this._grace = null;
			return;
		}
		if (!id) return;
		const wid = id.split("__")[0],
			ws = this.states[wid];
		if (ws && ws.order < this._zc - 1) ws.order = this._zc++;
		if (c && /^popup__(sv|hue|alpha)$/.test(id)) {
			const t = id.split("__")[1];
			this.drag = { type: t, id };
			this._pick = { type: t, cursor: c };
			return;
		}
		if (c && id.includes("_cp_")) {
			const t = id.split("__").pop();
			if (/^(sv|hue|alpha)$/.test(t)) {
				this.drag = { type: `cp_${t}`, id };
				this._pick = { type: id, cursor: c };
				return;
			}
		}
		if (id.endsWith("_title") && c && ws) {
			this.drag = {
				type: "window",
				winId: wid,
				off: [ws.left - c[0], ws.top - c[1]],
				sx: c[0],
				sy: c[1],
				moved: false,
			};
			return;
		}
		if (id.endsWith("_resize") && c && ws) {
			this.drag = {
				type: "resize",
				winId: wid,
				sx: c[0],
				sy: c[1],
				sw: ws.w,
				sh: ws.lastH,
			};
			return;
		}
		if (this._sliders[id]) {
			const s = this._sliders[id];
			if (c) this._sClick = { id, x: c[0] };
			this.drag = { type: "slider", id, ...s, preview: s.val };
			return;
		}
		if (this._drags[id]) {
			this.drag = {
				type: "drag",
				id,
				sx: c ? c[0] : 0,
				...this._drags[id],
				preview: this._drags[id].val,
			};
			return;
		}
		const now = api.now();
		if (now - this.lastClickAt < 80) return;
		this.lastClickAt = now;
		this.clickedId = id;
		this.flashId = id;
		this.flashUntil = now + 110;
	}

	handleClickUp() {
		if (
			this.drag &&
			(this.drag.type === "slider" || this.drag.type === "drag")
		) {
			if (this.drag.cor && this.drag.preview !== undefined)
				this._commits[this.drag.id] = this.drag.preview;
			this._deactId = this.drag.id;
		}
		this.drag = null;
	}

	submitText(msg) {
		if (!this.isOpen || !this.textFocus) return false;
		this._sub = { id: this.textFocus, val: msg };
		this._deactId = this.textFocus;
		this.textFocus = null;
		return true;
	}

	beginFrame() {
		this._tick++;
		this._isFull = false;
		this._cmds = [];
		this._initFrame();
		this._now = api.now();

		if (this.flashId && this._now >= this.flashUntil) this.flashId = null;
		if (!this.isOpen || !this._view) return;

		const raw = this.getCursorPos();

		if (
			!raw ||
			!this.cursor ||
			Math.hypot(raw[0] - this.cursor[0], raw[1] - this.cursor[1]) >
				this.cursorDeadzone
		) {
			this.cursor = raw;
		}

		if (this.popup) this.popup.alive = false;

		const d = this.drag;
		const ws = d && d.winId ? this.states[d.winId] : null;

		if (ws && this.cursor && d.type === "window") {
			if (
				!d.moved &&
				Math.hypot(this.cursor[0] - d.sx, this.cursor[1] - d.sy) > 0.025
			) {
				d.moved = true;
			}

			if (d.moved) {
				const [bx, by] = this.dragBounds;

				ws.left =
					Math.max(
						-bx,
						Math.min(bx, this.cursor[0] + d.off[0] + ws.w / 2),
					) -
					ws.w / 2;
				ws.top = Math.max(-by, Math.min(by, this.cursor[1] + d.off[1]));
			}
		}

		if (ws && this.cursor && d.type === "resize") {
			ws.w = Math.max(
				this._s(this.style.minWindowSize[0]),
				Math.min(
					this._s(this.style.maxWindowSize[0]),
					d.sw + (this.cursor[0] - d.sx),
				),
			);

			const dy = this.cursor[1] - d.sy;

			if (Math.abs(dy) > 0.015 || ws.h != null) {
				ws.h = Math.max(
					this._s(this.style.minWindowSize[1]),
					Math.min(this._s(this.style.maxWindowSize[1]), d.sh - dy),
				);
			}
		}

		this.hoveredId = this.drag
			? null
			: (this._hitTest(this.cursor, this.hoveredId)?.id ?? null);

		this._rects = [];
		this._idKey = Object.create(null);
		this._sliders = Object.create(null);
		this._drags = Object.create(null);
	}

	endFrame() {
		this.endWindow();
		if (!this.isOpen || !this._view) return;
		this._drawActivePopup();
		if (this._tip) this._drawTooltip(this._tip);
		if (this.showCursor && this.cursor) {
			this._winId = "dbg";
			this._winZ = 500;
			this.box(
				"cursor",
				[this.cursor[0], this.cursor[1]],
				[this._s(0.032), this._s(0.032)],
				[255, 80, 80],
				null,
				L.DBG,
			);
		}
		this._renderScene();
		this.clickedId = null;
		this._sClick = null;
		this._pick = null;
		this._sub = null;
		this._commits = Object.create(null);
		this._deactId = null;
	}

	_createMesh(type, opts, pos) {
		if (this._isFull) return null;
		const id = api.attemptCreateMeshEntity(type, opts);
		if (id === null || id === undefined) {
			this._isFull = true;
			return null;
		}
		safe(() =>
			api.setTargetedPlayerSettingForEveryone(
				id,
				"killfeedColour",
				MARK,
				true,
			),
		);
		safe(() =>
			api.setOtherEntitySetting(
				this.playerId,
				id,
				"alwaysInInterest",
				true,
			),
		);
		api.setPosition(id, pos[0], pos[1], pos[2]);
		safe(() =>
			api.setTargetedPlayerSettingForEveryone(id, "canSee", false, true),
		);
		return {
			id,
			pos,
			look: "",
			made_at: this._tick,
			ready_at: this._tick + 2,
		};
	}

	_prepareCarriers(count) {
		const view = this._view;
		while (
			view.carriers.length < MIN_CARRIERS ||
			view.carriers.length * NODES.length < count
		) {
			const mesh = this._createMesh(
				"Person",
				{ size: CARRIER_SIZE, pose: "standing", hideDist: 10000 },
				this._toWorld(0, 0, DISTANCE),
			);
			if (!mesh) return false;
			mesh.parts = NODES.map(() => "");
			api.setOtherEntitySetting(this.playerId, mesh.id, "canSee", true);
			view.carriers.push(mesh);
		}
		return view.carriers.every((m) => m.ready_at <= this._tick);
	}

	_drawBoxes(boxes) {
		const view = this._view;
		const total = view.carriers.length * NODES.length;
		for (let i = 0; i < total; i++) {
			const carrier = view.carriers[Math.floor(i / NODES.length)];
			const n = i % NODES.length;
			const b = boxes[i];
			const look = b
				? [
						b.x.toFixed(4),
						b.y.toFixed(4),
						b.w.toFixed(4),
						b.h.toFixed(4),
						b.z.toFixed(3),
						b.color,
					].join()
				: "";
			if (carrier.parts[n] === look) continue;
			carrier.parts[n] = look;
			if (!b) {
				api.updateEntityNodeMeshAttachment(
					carrier.id,
					NODES[n][0],
					null,
				);
				continue;
			}
			const { z } = b;
			const at = this._toWorld(b.x, b.y, z);
			const diff = this.useColorFit ? [0, 0, 0] : b.color;
			const emis = this.useColorFit
				? toBloxd(b.color)
				: b.color.map((c) => Math.round(c * GLOW));
			api.updateEntityNodeMeshAttachment(
				carrier.id,
				NODES[n][0],
				"Box",
				{
					width: (b.w * z) / DISTANCE / CARRIER_SIZE,
					height: (b.h * z) / DISTANCE / CARRIER_SIZE,
					depth: 0.004 / CARRIER_SIZE,
					diffuseColor: diff,
					emissiveColor: emis,
					hideDist: 10000,
				},
				[
					(carrier.pos[0] - at[0]) / CARRIER_SIZE - NODES[n][1],
					(at[1] - carrier.pos[1]) / CARRIER_SIZE - NODES[n][2],
					(at[2] - carrier.pos[2]) / CARRIER_SIZE,
				],
				[0, 0, 0],
			);
		}
	}

	_sendLabel(mesh) {
		mesh.is_odd = !mesh.is_odd;
		api.setOtherEntitySetting(this.playerId, mesh.id, "multilineTextBox", {
			content: mesh.content,
			backgroundColor: mesh.is_odd ? "#00000000" : "#00000001",
			animateIn: false,
			visibleThroughWalls: false,
		});
	}

	_writeLabel(mesh, shape) {
		mesh.blank = shape.blank;
		if (mesh.look === shape.look) return;
		mesh.is_blank = shape.is_blank;
		mesh.look = shape.look;
		mesh.content = shape.content;
		mesh.repeats = mesh.is_known ? 1 : REPEATS_NEW;
		mesh.wait = REPEAT_TICKS;
		mesh.repeat_at =
			this._tick + (mesh.is_known ? REPEAT_TICKS : REPEAT_TICKS_NEW);
		if (!this._unsure.includes(mesh)) this._unsure.push(mesh);
		this._sendLabel(mesh);
	}

	_maintainLabels() {
		if (this._fresh.length) {
			this._fresh = this._fresh.filter((mesh) => {
				if (this._tick - mesh.made_at < SHOW_TICKS[mesh.shows])
					return true;
				api.setOtherEntitySetting(
					this.playerId,
					mesh.id,
					"canSee",
					false,
				);
				api.setOtherEntitySetting(
					this.playerId,
					mesh.id,
					"canSee",
					true,
				);
				return ++mesh.shows < SHOW_TICKS.length;
			});
		}
		if (this._unsure.length) {
			let left = REPEATS_PER_TICK;
			this._unsure = this._unsure.filter((mesh) => {
				if (this._tick < mesh.repeat_at || left < 1) return true;
				left--;
				this._sendLabel(mesh);
				mesh.repeats--;
				mesh.repeat_at = this._tick + mesh.wait;
				mesh.wait *= 3;
				if (mesh.repeats < 1) mesh.is_known = true;
				return mesh.repeats > 0;
			});
		}
		if (this._tick % REFRESH_TICKS === 0) {
			const live = Object.values(this._view.labels).filter(
				(m) => !m.is_blank && !this._unsure.includes(m),
			);
			if (live.length)
				this._sendLabel(
					live[Math.floor(this._tick / REFRESH_TICKS) % live.length],
				);
		}
	}

	_renderScene() {
		const view = this._view;
		const ws = this.worldScale;
		const items = [];
		for (let i = 0; i < this._cmds.length; i++) {
			const c = this._cmds[i];
			if (c.isText) {
				const fontH = c.fontH * ws;
				const w = c.tw * ws;
				const x = c.cx * ws;
				const y = c.cy * ws;
				items.push({
					isText: true,
					sortLayer: c.sortLayer,
					order: i,
					x,
					y,
					text: c.text,
					fontH,
					lw: c.lw,
					color: c.color,
					left: x - w / 2,
					right: x + w / 2,
					top: y + fontH * 0.4,
					bottom: y - fontH * 0.4,
				});
			} else {
				const x = c.x * ws,
					y = c.y * ws,
					w = c.w * ws,
					h = c.h * ws;
				items.push({
					isText: false,
					sortLayer: c.sortLayer,
					order: i,
					x,
					y,
					w,
					h,
					left: x - w / 2,
					right: x + w / 2,
					top: y + h / 2,
					bottom: y - h / 2,
					color: c.color,
				});
			}
		}
		items.sort((a, b) => a.sortLayer - b.sortLayer || a.order - b.order);

		const boxes = [];
		const texts = [];
		for (const it of items) {
			if (!it.isText) {
				let plane = 0;
				for (const t of texts)
					if (t.plane >= plane && overlaps(t, it))
						plane = t.plane + 1;
				for (const o of boxes)
					if (o.plane > plane && overlaps(o, it)) plane = o.plane;
				if (plane >= MOST_PLANES) plane = MOST_PLANES - 1;
				let step = 0;
				for (const o of boxes)
					if (o.plane === plane && o.step >= step && overlaps(o, it))
						step = o.step + 1;
				it.plane = plane;
				it.step = step;
				it.z = boxZ(plane, step);
				boxes.push(it);
			} else {
				let plane = 0;
				for (const b of boxes)
					if (b.plane > plane && overlaps(b, it)) plane = b.plane;
				it.plane = plane;
				texts.push(it);
			}
		}

		const shapes = [];
		for (let plane = 0; plane < MOST_PLANES; plane++) {
			const mine = texts.filter((t) => t.plane === plane);
			if (!mine.length) continue;
			const areas = columnAreas(this.bands, plane);
			const lists = splitTexts(mine, areas);
			for (let i = 0; i < areas.length; i++) {
				const parts = lists[i];
				if (!parts.length) continue;
				const area = areas[i];
				area.count = this._mostBoxes[area.id] || 0;
				const packed = packParts(area, parts);
				if (packed.length > area.count)
					this._mostBoxes[area.id] = packed.length;
				for (let n = 0; n < packed.length; n++)
					shapes.push(shapeBox(area, packed[n], n, this.place));
			}
		}

		const hasCarriers = this._prepareCarriers(boxes.length);
		for (const shape of shapes) {
			let mesh = view.labels[shape.key];
			if (!mesh) {
				mesh = this._createMesh(
					"Box",
					{
						width: 0.001,
						height: 0.001,
						depth: 0.001,
						hideDist: 10000,
					},
					[shape.pos[0], shape.pos[1] + view.y, shape.pos[2]],
				);
				if (!mesh) break;
				api.setOtherEntitySetting(
					this.playerId,
					mesh.id,
					"canSee",
					true,
				);
				mesh.shows = 0;
				this._fresh.push(mesh);
				view.labels[shape.key] = mesh;
			}
			this._writeLabel(mesh, shape);
		}
		const used = new Set(shapes.map((s) => s.key));
		for (const key in view.labels) {
			if (!used.has(key) && view.labels[key].blank)
				this._writeLabel(view.labels[key], view.labels[key].blank);
		}
		if (hasCarriers) this._drawBoxes(boxes);
		this._maintainLabels();

		const carrierCount = view.carriers.length;
		const tagCount = Object.keys(view.labels).length;
		this.stats = {
			total: carrierCount + tagCount,
			boxes: boxes.length,
			tags: tagCount,
			carriers: carrierCount,
			dropped: 0,
		};
	}

	hideFrom(id) {
		if (!this._view) return;
		for (const m of this._view.carriers)
			safe(() => api.setOtherEntitySetting(id, m.id, "canSee", false));
		for (const m of Object.values(this._view.labels))
			safe(() => api.setOtherEntitySetting(id, m.id, "canSee", false));
	}

	destroy() {
		if (this._view) {
			for (const m of this._view.carriers)
				safe(() => api.deleteMeshEntity(m.id));
			for (const m of Object.values(this._view.labels))
				safe(() => api.deleteMeshEntity(m.id));
			this._view = null;
		}
		activeSlots.delete(this.playerId);
		this._slot = -1;
		this._fresh = [];
		this._unsure = [];
		this.entityToKey = Object.create(null);
	}

	_k(k) {
		return `${this._winId}__${this._idStack.length ? this._idStack.join("_") + "_" : ""}${k}`;
	}
	_z() {
		return 0;
	}
	_isDis() {
		return (
			this._disStack.length > 0 &&
			this._disStack[this._disStack.length - 1]
		);
	}
	_isHov(id) {
		return !this._isDis() && this.hoveredId === id;
	}
	_isAct(id) {
		return (
			!this._isDis() &&
			(this.clickedId === id ||
				(this.flashId === id && this._now < this.flashUntil))
		);
	}
	_recItem(id) {
		this._lastId = id;
		this._lastHov = id != null && this.hoveredId === id;
		this._lastClk = id != null && !this._isDis() && this.clickedId === id;
		this._lastAct =
			id != null &&
			((this.drag && this.drag.id === id) ||
				this._lastClk ||
				(this.flashId === id && this._now < this.flashUntil));
	}

	isItemHovered() {
		return this._lastHov;
	}
	isItemActive() {
		return this._lastAct;
	}
	isItemClicked() {
		return this._lastClk;
	}
	isItemDeactivatedAfterEdit() {
		return this._lastId != null && this._deactId === this._lastId;
	}

	pushID(id) {
		this._idStack.push(String(id));
	}
	popID() {
		this._idStack.pop();
	}
	pushStyleColor(p, c) {
		this._scStack.push([p, this.style[p]]);
		this.style[p] = c;
	}
	popStyleColor(n = 1) {
		for (let i = 0; i < n && this._scStack.length; i++) {
			const [p, v] = this._scStack.pop();
			this.style[p] = v;
		}
	}
	pushStyleVar(p, v) {
		this._svStack.push([p, this.style[p]]);
		this.style[p] = v;
	}
	popStyleVar(n = 1) {
		for (let i = 0; i < n && this._svStack.length; i++) {
			const [p, v] = this._svStack.pop();
			this.style[p] = v;
		}
	}
	beginDisabled(d = true) {
		this._disStack.push(Boolean(d || this._isDis()));
	}
	endDisabled() {
		this._disStack.pop();
	}
	pushItemWidth(w) {
		this._iwStack.push(w);
	}
	popItemWidth() {
		this._iwStack.pop();
	}
	_itemW(fb) {
		return this._iwStack.length
			? this._iwStack[this._iwStack.length - 1]
			: fb;
	}

	contentWidth() {
		return Math.max(
			0.1,
			this._ww - this._s(this.style.windowPadding[0]) * 2 - this._indent,
		);
	}
	sameLine(g = null) {
		this._same = true;
		this._rx =
			this._rx -
			this._s(this.style.itemSpacing[0]) +
			this._s(g != null ? g : this.style.itemSpacing[0]);
	}
	newLine() {
		this._same = false;
		this._cy -= this._s(this.style.frameHeight) * 0.5;
	}
	spacing(a = 0.035) {
		this._cy -= this._s(a);
		this._same = false;
	}
	dummy(sz = [0.1, 0.1]) {
		const s = xy(sz);
		this._alloc(this._s(s[0]), this._s(s[1]));
	}
	indent(w = null) {
		this._indent += this._s(w != null ? w : this.style.indentSpacing);
	}
	unindent(w = null) {
		this._indent = Math.max(
			0,
			this._indent - this._s(w != null ? w : this.style.indentSpacing),
		);
	}

	beginGroup() {
		const lx = this._same
			? this._rx
			: this._wlx + this._s(this.style.windowPadding[0]) + this._indent;
		const ty = this._same ? this._ty : this._cy;
		this._same = false;
		this._grpStack.push({ lx, ty, mr: lx, mb: ty });
	}
	endGroup() {
		const g = this._grpStack.pop();
		if (!g) return;
		this._rx = g.mr + this._s(this.style.itemSpacing[0]);
		this._ty = g.ty;
		this._lastBy = Math.min(this._lastBy, g.mb);
		this._cy = Math.min(
			this._cy,
			g.mb - this._s(this.style.itemSpacing[1]),
		);
	}

	_alloc(w, h) {
		if (this._skip || !this._win) return null;
		const px = this._s(this.style.windowPadding[0]),
			gx = this._s(this.style.itemSpacing[0]),
			gy = this._s(this.style.itemSpacing[1]);
		let lx, ty;
		if (this._same) {
			lx = this._rx;
			ty = this._ty;
			this._same = false;
		} else {
			lx = this._grpStack.length
				? this._grpStack[this._grpStack.length - 1].lx
				: this._wlx + px + this._indent;
			ty = this._cy;
		}
		const cx = lx + w / 2,
			cy = ty - h / 2;
		this._rx = lx + w + gx;
		this._ty = ty;
		this._lastBy = Math.min(this._lastBy, ty - h);
		this._cy = Math.min(this._cy, ty - h - gy);
		if (this._grpStack.length) {
			const g = this._grpStack[this._grpStack.length - 1];
			g.mr = Math.max(g.mr, lx + w);
			g.mb = Math.min(g.mb, ty - h);
		}
		return this._win.ws.h != null &&
			ty - h < this._win.ws.top - this._win.ws.h + 0.015
			? null
			: { lx, ty, cx, cy, w, h };
	}

	_reg(id, cx, cy, w, h, l) {
		if (!id || this._isDis()) return;
		this._rects.push({
			id,
			winId: this._winId,
			lx: cx - w / 2,
			rx: cx + w / 2,
			by: cy - h / 2,
			ty: cy + h / 2,
			z: 0,
			zScore: this._winZ + l,
		});
	}

	box(k, [cx, cy], [w, h], col, id = null, l = L.WIDGET) {
		if (w <= 0 || h <= 0) return;
		const fk = this._k(k);
		if (id) {
			this._reg(id, cx, cy, w, h, l);
			this._idKey[fk] = id;
		}
		this._cmds.push({
			isText: false,
			key: fk,
			x: cx,
			y: cy,
			w,
			h,
			color: toRgb(col, this.style.windowBg),
			sortLayer: this._winZ + l,
		});
	}

	drawText(k, [cx, cy], raw, opts = {}, l = L.TEXT) {
		const mode = opts.fontMode || this.style.fontMode;
		const str = opts.literal ? String(raw ?? "") : this._format(raw, mode);
		if (!str || !str.trim()) return;
		const px = opts.fontSize || this.style.bodyFontSize;
		const fontH = this._fontH(px);
		const lw = opts.literal ? LETTER_WIDTH : this._fontLw(mode);
		const tw = Math.max(0.02, Array.from(str).length * fontH * lw);
		const color = Array.isArray(opts.color)
			? toHex(opts.color)
			: opts.color || this.style.text;
		this._cmds.push({
			isText: true,
			key: this._k(k),
			cx,
			cy,
			text: str,
			fontH,
			lw,
			tw,
			color,
			sortLayer: this._winZ + l,
		});
	}

	widget(
		k,
		[cx, cy],
		[w, h],
		col,
		text,
		tOpts = {},
		id = null,
		l = L.WIDGET,
		[tx, ty] = [cx, cy],
		tl = L.TEXT,
	) {
		this.box(k, [cx, cy], [w, h], col, id, l);
		this.drawText(`${k}_t`, [tx, ty], text, tOpts, tl);
	}

	beginWindow(title, o = {}) {
		this.endWindow();
		if (!this.isOpen)
			return {
				open: false,
				closed: false,
				collapsed: false,
				visible: false,
			};
		const id = (o.id || title).replace(/[^a-zA-Z0-9_]/g, "_"),
			sz = xy(o.size || [2.42, 1.8]),
			rp = xy(o.pos || [0, 0]);
		if (!this.states[id]) {
			this.states[id] = {
				left: this._s(rp[0]) - this._s(sz[0]) / 2,
				top: this._s(rp[1]) + this._s(sz[1]) / 2,
				w: this._s(sz[0]),
				h: null,
				lastH: this._s(sz[1]),
				collapsed: false,
				order: this._zc++,
			};
		}
		const ws = this.states[id];
		// Priority (option priority, default 0): a higher one is always above; equal ones stack by the last click.
		const pr = Number(o.priority);
		ws.priority = Number.isFinite(pr) ? pr : 0;
		const rank = Math.max(
			0,
			Object.values(this.states)
				.sort((a, b) => (a.priority || 0) - (b.priority || 0) || (a.order || 0) - (b.order || 0))
				.indexOf(ws),
		);
		this._winId = id;
		this._winZ = rank * 10;
		this._same = false;
		this._indent = 0;
		this._skip = true;
		const col = o.collapsible ?? true,
			clo = o.closable ?? true,
			drg = o.draggable ?? true,
			rsz = o.resizable ?? true;
		const cId = this._k("collapse"),
			xId = this._k("close"),
			tid = this._k("title");
		if (col && this.clickedId === cId) ws.collapsed = !ws.collapsed;
		const collapsed = col && ws.collapsed;
		if (clo && this.clickedId === xId) {
			this.clickedId = null;
			return { open: false, closed: true, collapsed, visible: false };
		}
		this._ww = ws.w;
		this._wlx = ws.left;
		this._wrx = ws.left + ws.w;
		this._wcx = ws.left + ws.w / 2;
		const th = this._s(this.style.titleHeight),
			tcy = ws.top - th / 2;
		const dragging = Boolean(
			this.drag && this.drag.type === "window" && this.drag.winId === id,
		);
		const cHov = col && this._isHov(cId);
		const xHov = clo && this._isHov(xId);
		const tHov = drg && this._isHov(tid);
		const tcol =
			dragging || tHov || cHov || xHov
				? this.style.titleBgHover
				: this.style.titleBg;
		const cCx = this._wlx + this._s(0.105);
		const btnS = Math.max(this._s(0.1), th - this._s(0.03));
		const tx = this._leftX(
			this._wlx + this._s(col ? 0.21 : 0.07),
			title,
			this.style.titleFontSize,
		);
		const xx = this._wrx + this._s(this.style.closeOffset[0]),
			xy0 = tcy + this._s(this.style.closeOffset[1]);
		this.box(
			"title",
			[this._wcx, tcy],
			[ws.w, th],
			tcol,
			drg ? tid : null,
			L.CHROME,
		);
		if (col) {
			this._reg(cId, cCx, tcy, this._s(0.15), th, L.TOP);
			if (cHov)
				this.box(
					"col_hl",
					[cCx, tcy],
					[btnS, btnS],
					this.style.buttonHover,
					null,
					L.WIDGET,
				);
			this.drawText(
				"title_tri",
				[cCx, tcy],
				collapsed ? G.right : G.down,
				{
					fontSize: Math.round(this.style.titleFontSize * 1.18),
					color: "#fff",
					literal: true,
				},
				L.TOP,
			);
		}
		this.drawText("title_t", [tx, tcy], title, {
			fontSize: this.style.titleFontSize,
			color: "#fff",
		});
		if (clo) {
			this._reg(xId, xx, xy0, this._s(0.15), th, L.TOP);
			if (xHov)
				this.box(
					"close_hl",
					[xx, xy0],
					[btnS, btnS],
					[180, 58, 66],
					null,
					L.WIDGET,
				);
			this.drawText(
				"close_t",
				[xx, xy0],
				G.close,
				{
					fontSize: 20,
					color: xHov ? "#fff" : "#d8dee8",
					literal: true,
				},
				L.TOP,
			);
		}
		this._win = { ws, rsz, collapsed };
		this._skip = collapsed;
		this._cy = ws.top - th - this._s(this.style.windowPadding[1]);
		this._lastBy = this._cy;
		return { open: true, closed: false, collapsed, visible: !collapsed };
	}

	endWindow() {
		while (this._chStack.length) this.endChild();
		while (this._grpStack.length) this.endGroup();
		if (!this._win) return;
		const { ws, rsz, collapsed } = this._win,
			th = this._s(this.style.titleHeight);
		const h = collapsed
			? th
			: (ws.h ??
				Math.max(
					this._s(this.style.minWindowSize[1]),
					ws.top -
						this._lastBy +
						this._s(this.style.windowPadding[1]),
				));
		if (!collapsed) ws.lastH = h;
		const cy = ws.top - h / 2;
		this._reg(this._k("bg"), this._wcx, cy, ws.w, h, L.HIT);
		if (!collapsed) {
			const bh = Math.max(0.01, h - th),
				bcy = ws.top - th - bh / 2;
			if (rsz) {
				const id = this._k("resize"),
					gx = this._wrx + this._s(this.style.gripOffset[0]),
					gy = ws.top - h + this._s(this.style.gripOffset[1]);
				this._reg(id, gx, gy, this._s(0.2), this._s(0.2), L.TOP);
				const hot =
					this._isHov(id) ||
					(this.drag &&
						this.drag.type === "resize" &&
						this.drag.winId === this._winId);
				this.box(
					"body",
					[this._wcx, bcy],
					[ws.w, bh],
					this.style.windowBg,
					null,
					L.BODY,
				);
				this.drawText(
					"grip_t",
					[gx, gy],
					G.grip,
					{
						fontSize: 15,
						color: hot ? "#7cc0ff" : this.style.textGrip,
						literal: true,
					},
					L.TOP,
				);
			} else
				this.box(
					"body",
					[this._wcx, bcy],
					[ws.w, bh],
					this.style.windowBg,
					null,
					L.BODY,
				);
		}
		this._win = null;
	}

	beginChild(k, sz = [0, 0.6], o = {}) {
		if (this._skip || !this._win) return false;
		const s = xy(sz),
			r = this._alloc(
				s[0] > 0 ? this._s(s[0]) : this.contentWidth(),
				s[1] > 0 ? this._s(s[1]) : 0.6,
			);
		if (!r) return false;
		this.box(
			`chd_${k}`,
			[r.cx, r.cy],
			[r.w, r.h],
			o.bg || this.style.childBg,
			null,
			L.CHROME + 0.25,
		);
		this._chStack.push({
			_win: this._win,
			_ww: this._ww,
			_wlx: this._wlx,
			_wrx: this._wrx,
			_wcx: this._wcx,
			_cy: this._cy,
			_lastBy: this._lastBy,
			_indent: this._indent,
			_same: this._same,
			_rx: this._rx,
			_ty: this._ty,
		});
		const px = this._s(this.style.windowPadding[0]) * 0.75,
			py = this._s(this.style.windowPadding[1]) * 0.75;
		this._win = { ws: { top: r.ty, h: r.h } };
		this._ww = r.w;
		this._wlx = r.lx + px - this._s(this.style.windowPadding[0]);
		this._wrx = r.rx - px;
		this._wcx = r.cx;
		this._cy = r.ty - py;
		this._lastBy = this._cy;
		this._indent = 0;
		this._same = false;
		this._idStack.push(`chd_${k}`);
		return true;
	}
	endChild() {
		const s = this._chStack.pop();
		if (s) {
			this._idStack.pop();
			Object.assign(this, s);
		}
	}

	separator(k = "sep") {
		this._same = false;
		const r = this._alloc(this.contentWidth(), this._s(0.028));
		if (r)
			this.box(
				`sep_${k}`,
				[r.cx, r.cy],
				[r.w, this._s(0.01)],
				this.style.separator,
				null,
				L.CHROME,
			);
	}
	separatorText(k, label) {
		this._same = false;
		const r = this._alloc(this.contentWidth(), this._s(0.145));
		if (!r) return;
		const px = this.style.smallFontSize,
			tw = this._textW(label, px),
			lw = this._s(0.12),
			g = this._s(0.04);
		this.box(
			`sl_${k}`,
			[r.lx + lw / 2, r.cy],
			[lw, this._s(0.01)],
			this.style.separator,
			null,
			L.CHROME,
		);
		this.drawText(`st_${k}`, [r.lx + lw + g + tw / 2, r.cy], label, {
			fontSize: px,
		});
		const rs = r.lx + lw + g * 2 + tw,
			rw = r.rx - rs;
		if (rw > 0.02)
			this.box(
				`sr_${k}`,
				[rs + rw / 2, r.cy],
				[rw, this._s(0.01)],
				this.style.separator,
				null,
				L.CHROME,
			);
	}

	text(k, str, o = {}) {
		const px = o.fontSize ?? this.style.bodyFontSize,
			mode = o.fontMode || this.style.fontMode;
		const r = this._alloc(
			o.width != null ? this._s(o.width) : this.contentWidth(),
			this._s(o.height ?? 0.145),
		);
		if (!r) return;
		const cx =
			o.align === "center"
				? r.cx
				: o.align === "right"
					? r.rx - this._textW(str, px, mode) / 2
					: this._leftX(r.lx, str, px, mode);
		this.drawText(`t_${k}`, [cx, r.cy], str, { ...o, fontSize: px });
	}
	textColored(k, col, str, o = {}) {
		this.text(k, str, {
			...o,
			color: Array.isArray(col) ? toHex(col) : col,
		});
	}
	textDisabled(k, str, o = {}) {
		this.text(k, str, {
			...o,
			color: this.style.textDisabled,
			fontSize: o.fontSize ?? this.style.smallFontSize,
			height: o.height ?? 0.13,
		});
	}
	textWrapped(k, str, o = {}) {
		const mw = o.width != null ? this._s(o.width) : this.contentWidth();
		this._wrap(str, mw, o.fontSize ?? this.style.bodyFontSize).forEach(
			(ln, i) =>
				this.text(`${k}_${i}`, ln, {
					...o,
					width: mw / this.uiScale,
					height: 0.13,
				}),
		);
	}
	bulletText(k, str, o = {}) {
		const px = o.fontSize ?? this.style.bodyFontSize,
			mode = o.fontMode || this.style.fontMode;
		const r = this._alloc(
			o.width != null ? this._s(o.width) : this.contentWidth(),
			this._s(o.height ?? 0.145),
		);
		if (!r) return;
		this.drawText(`b_${k}`, [r.lx + this._s(0.04), r.cy], G.bullet, {
			color: o.color || this.style.text,
			fontSize: px,
			literal: true,
		});
		this.drawText(
			`t_${k}`,
			[this._leftX(r.lx + this._s(0.115), str, px, mode), r.cy],
			str,
			{ ...o, fontSize: px },
		);
	}
	bullet(k = "bul") {
		const r = this._alloc(this._s(0.11), this._s(0.145));
		if (r)
			this.drawText(`b_${k}`, [r.cx, r.cy], G.bullet, { literal: true });
	}

	button(k, label, o = {}) {
		const id = this._k(`btn_${k}`),
			px = o.fontSize ?? this.style.bodyFontSize;
		const w = o.size
			? this._s(xy(o.size)[0])
			: o.width != null
				? this._s(o.width)
				: this._textW(label, px) +
					this._s(this.style.framePadding[0]) * 3.0;
		const h = o.size
			? this._s(xy(o.size)[1])
			: o.height != null
				? this._s(o.height)
				: this._s(this.style.frameHeight);
		const r = this._alloc(w, h);
		if (!r) {
			this._recItem(null);
			return false;
		}
		const fill = this._isDis()
			? this.style.frameBg
			: this._isAct(id)
				? o.activeColor || this.style.buttonActive
				: this._isHov(id)
					? o.hoverColor || this.style.buttonHover
					: o.color || this.style.button;
		this.widget(
			`btn_${k}`,
			[r.cx, r.cy],
			[r.w, r.h],
			fill,
			label,
			{
				fontSize: px,
				color: this._isDis() ? this.style.textDisabled : "#fff",
				literal: o.literal,
			},
			this._isDis() ? null : id,
		);
		this._recItem(id);
		return !this._isDis() && this.clickedId === id;
	}
	smallButton(k, l, o = {}) {
		return this.button(k, l, {
			...o,
			fontSize: o.fontSize ?? this.style.smallFontSize,
			height: o.height ?? this.style.frameHeight * 0.78,
		});
	}
	invisibleButton(k, sz = [0.4, 0.2]) {
		const id = this._k(`inv_${k}`),
			s = xy(sz),
			r = this._alloc(this._s(s[0]), this._s(s[1]));
		if (!r) {
			this._recItem(null);
			return false;
		}
		this._reg(id, r.cx, r.cy, r.w, r.h, L.WIDGET);
		this._recItem(id);
		return !this._isDis() && this.clickedId === id;
	}
	arrowButton(k, dir = "right", o = {}) {
		const s = o.size ?? this.style.frameHeight;
		return this.button(k, G[dir] || G.right, {
			...o,
			width: s,
			height: s,
			literal: true,
			fontSize: this.style.smallFontSize,
		});
	}
	image(k, icon, o = {}) {
		const s = o.size ? xy(o.size) : [o.width ?? 0.18, o.height ?? 0.18],
			r = this._alloc(this._s(s[0]), this._s(s[1]));
		if (!r) return;
		if (o.bgColor)
			this.box(
				`img_b_${k}`,
				[r.cx, r.cy],
				[r.w, r.h],
				o.bgColor,
				null,
				L.FRAME,
			);
		this.drawText(`img_${k}`, [r.cx, r.cy], o.label ?? "", {
			fontSize: o.fontSize,
		});
	}
	imageButton(k, icon, o = {}) {
		const id = this._k(`imgb_${k}`),
			s = o.size ? xy(o.size) : [o.width ?? 0.24, o.height ?? 0.24],
			r = this._alloc(this._s(s[0]), this._s(s[1]));
		if (!r) {
			this._recItem(null);
			return false;
		}
		const fill = this._isAct(id)
			? this.style.buttonActive
			: this._isHov(id)
				? this.style.buttonHover
				: o.color || this.style.button;
		this.widget(
			`imgb_${k}`,
			[r.cx, r.cy],
			[r.w, r.h],
			fill,
			o.label ?? "",
			{ fontSize: o.fontSize },
			this._isDis() ? null : id,
		);
		this._recItem(id);
		return !this._isDis() && this.clickedId === id;
	}

	checkbox(k, label, val) {
		const id = this._k(`chk_${k}`),
			bs = this._s(this.style.checkboxSize),
			lw = label ? this._textW(label, this.style.bodyFontSize) : 0,
			g = label ? this._s(0.07) : 0;
		const r = this._alloc(bs + g + lw, bs + this._s(0.015));
		if (!r) {
			this._recItem(null);
			return val;
		}
		const nx = !this._isDis() && this.clickedId === id ? !val : val,
			bcx = r.lx + bs / 2,
			hov = this._isHov(id);
		this._reg(id, r.cx, r.cy, r.w, r.h, L.TEXT);
		if (nx)
			this.widget(
				`chk_${k}`,
				[bcx, r.cy],
				[bs, bs],
				hov ? this.style.frameBgHover : this.style.frameBg,
				G.check,
				{ fontSize: 21, color: this.style.textCheck, literal: true },
				this._isDis() ? null : id,
			);
		else
			this.box(
				`chk_${k}`,
				[bcx, r.cy],
				[bs, bs],
				hov ? this.style.frameBgHover : this.style.frameBg,
				this._isDis() ? null : id,
			);
		if (label)
			this.drawText(
				`chk_t_${k}`,
				[
					this._leftX(r.lx + bs + g, label, this.style.bodyFontSize),
					r.cy,
				],
				label,
				{
					color: this._isDis()
						? this.style.textDisabled
						: hov
							? "#fff"
							: this.style.text,
				},
			);
		this._recItem(id);
		return nx;
	}

	radioButton(k, label, act) {
		const id = this._k(`rad_${k}`),
			bs = this._s(this.style.checkboxSize),
			lw = label ? this._textW(label, this.style.bodyFontSize) : 0,
			g = label ? this._s(0.07) : 0;
		const r = this._alloc(bs + g + lw, bs + this._s(0.015));
		if (!r) {
			this._recItem(null);
			return false;
		}
		const hov = this._isHov(id),
			bcx = r.lx + bs / 2;
		this._reg(id, r.cx, r.cy, r.w, r.h, L.TEXT);
		this.widget(
			`rad_${k}`,
			[bcx, r.cy],
			[bs, bs],
			hov ? this.style.frameBgHover : this.style.frameBg,
			act ? G.dotOn : G.dotOff,
			{
				fontSize: 20,
				color: act ? this.style.textCheck : "#8fa0b5",
				literal: true,
			},
			this._isDis() ? null : id,
		);
		if (label)
			this.drawText(
				`rad_t_${k}`,
				[
					this._leftX(r.lx + bs + g, label, this.style.bodyFontSize),
					r.cy,
				],
				label,
				{
					color: this._isDis()
						? this.style.textDisabled
						: hov
							? "#fff"
							: this.style.text,
				},
			);
		this._recItem(id);
		return !this._isDis() && this.clickedId === id;
	}

	progressBar(k, frac, o = {}) {
		const f = Math.max(0, Math.min(1, Number(frac) || 0)),
			r = this._alloc(
				o.width != null
					? this._s(o.width)
					: this._itemW(this.contentWidth()),
				o.height != null
					? this._s(o.height)
					: this._s(this.style.frameHeight),
			);
		if (!r) return;
		this.box(
			`prg_${k}`,
			[r.cx, r.cy],
			[r.w, r.h],
			o.bgColor || this.style.frameBg,
			null,
			L.FRAME,
		);
		if (f > 0.005) {
			const fw = Math.max(0.015, r.w * f);
			this.box(
				`prg_f_${k}`,
				[r.lx + fw / 2, r.cy],
				[fw, r.h],
				o.color || this.style.sliderGrab,
			);
		}
		this.drawText(
			`prg_t_${k}`,
			[r.cx, r.cy],
			o.overlay ?? `${Math.round(f * 100)}%`,
			{ fontSize: this.style.smallFontSize, color: "#fff" },
		);
	}

	sliderFloat(k, label, value, o = {}) {
		const id = this._k(`sld_${k}`),
			min = o.min ?? 0,
			max = o.max ?? 1,
			step = o.step ?? 0.001,
			cor = !!o.commitOnRelease;
		const fmt = o.format || ((v) => Number(v).toFixed(3)),
			h = this._s(o.height ?? this.style.frameHeight);
		const lw = label
			? this._textW(label, this.style.bodyFontSize) + this._s(0.065)
			: 0;
		const tw =
			o.width != null
				? this._s(o.width)
				: Math.max(0.45, this._itemW(this.contentWidth()) - lw);
		const r = this._alloc(tw + lw, h);
		if (!r) {
			this._recItem(null);
			return value;
		}
		let com = Object.prototype.hasOwnProperty.call(this._commits, id)
			? this._commits[id]
			: value;
		this._sliders[id] = {
			lx: r.lx,
			w: tw,
			min,
			max,
			step,
			z: 0,
			val: com,
			cor,
		};
		const drg = Boolean(
			this.drag && this.drag.type === "slider" && this.drag.id === id,
		);
		const sx =
			drg && this.cursor
				? this.cursor[0]
				: this._sClick && this._sClick.id === id
					? this._sClick.x
					: null;
		let sh = com;
		if (sx != null && !this._isDis()) {
			const raw =
				min + Math.max(0, Math.min(1, (sx - r.lx) / tw)) * (max - min);
			const nx = Math.max(
				min,
				Math.min(
					max,
					Number(
						(step > 0
							? Math.round((raw - min) / step) * step + min
							: raw
						).toFixed(5),
					),
				),
			);
			if (cor && drg) {
				this.drag.preview = nx;
				sh = nx;
			} else {
				com = nx;
				sh = nx;
			}
		} else if (drg && cor && this.drag.preview !== undefined)
			sh = this.drag.preview;
		const hov = this._isHov(id),
			gw = this._s(this.style.sliderGrabWidth),
			pd = this._s(0.012);
		this.widget(
			`sld_${k}`,
			[r.lx + tw / 2, r.cy],
			[tw, h],
			drg
				? this.style.frameBgActive
				: hov
					? this.style.frameBgHover
					: this.style.frameBg,
			cor && drg ? `${fmt(sh)}*` : fmt(sh),
			{ fontSize: this.style.smallFontSize, color: "#fff" },
			this._isDis() ? null : id,
			L.FRAME,
		);
		this.box(
			`sld_k_${k}`,
			[
				r.lx +
					pd +
					gw / 2 +
					Math.max(0, Math.min(1, (sh - min) / (max - min || 1))) *
						Math.max(0, tw - gw - pd * 2),
				r.cy,
			],
			[gw, h - this._s(0.026)],
			drg || hov ? this.style.sliderGrabActive : this.style.sliderGrab,
		);
		if (label)
			this.drawText(
				`sld_l_${k}`,
				[
					this._leftX(
						r.lx + tw + this._s(0.06),
						label,
						this.style.bodyFontSize,
					),
					r.cy,
				],
				label,
				{
					color: this._isDis()
						? this.style.textDisabled
						: this.style.text,
				},
			);
		this._recItem(id);
		return com;
	}
	sliderInt(k, l, v, o = {}) {
		return Math.round(
			this.sliderFloat(k, l, Math.round(v), {
				...o,
				step: o.step ?? 1,
				format: o.format || ((x) => String(Math.round(x))),
			}),
		);
	}

	_drag(pfx, k, lp, val, isInt, o = {}) {
		const id = this._k(`${pfx}_${k}`),
			min = o.min ?? (isInt ? 0 : -Infinity),
			max = o.max ?? (isInt ? 255 : Infinity),
			speed = o.speed ?? (isInt ? 220 : 1),
			prec = o.precision ?? 3,
			cor = !!o.commitOnRelease;

		const fmt =
			o.format || ((v) => (isInt ? `${v}` : Number(v).toFixed(prec)));
		const lw = lp
			? this._textW(lp, this.style.bodyFontSize) + this._s(0.06)
			: 0;

		const w =
			o.width != null
				? this._s(o.width)
				: isInt
					? this._s(0.48)
					: Math.max(0.42, this._itemW(0.95));

		const h = this._s(this.style.frameHeight);
		const r = this._alloc(w + lw, h);

		if (!r) {
			this._recItem(null);
			return val;
		}

		let com = Object.prototype.hasOwnProperty.call(this._commits, id)
			? Number(this._commits[id])
			: Number(val);

		if (isInt) com = Math.round(com);

		this._drags[id] = { val: com, min, max, speed, prec, isInt, cor };

		let sh = com;
		const drg = Boolean(
			this.drag && this.drag.type === "drag" && this.drag.id === id,
		);

		if (drg && this.cursor) {
			const raw = Math.max(
				min,
				Math.min(
					max,
					this.drag.val + (this.cursor[0] - this.drag.sx) * speed,
				),
			);

			const nx = isInt ? Math.round(raw) : Number(raw.toFixed(prec));

			if (cor) {
				this.drag.preview = nx;
				sh = nx;
			} else {
				com = nx;
				sh = nx;
			}
		}

		const hov = this._isHov(id);

		this.widget(
			`${pfx}_${k}`,
			[r.lx + w / 2, r.cy],
			[w, h],
			drg
				? this.style.frameBgActive
				: hov
					? this.style.frameBgHover
					: this.style.frameBg,
			fmt(sh),
			{ fontSize: this.style.smallFontSize, color: "#f2f4f8" },
			this._isDis() ? null : id,
		);

		if (lp) {
			this.drawText(
				`${pfx}_l_${k}`,
				[
					this._leftX(
						r.lx + w + this._s(0.055),
						lp,
						this.style.bodyFontSize,
					),
					r.cy,
				],
				lp,
			);
		}

		this._recItem(id);
		return com;
	}
	dragInt(k, p, v, o = {}) {
		return this._drag("dgi", k, p, v, true, o);
	}
	dragFloat(k, l, v, o = {}) {
		return this._drag("dgf", k, l, v, false, o);
	}

	inputText(k, val, o = {}) {
		const id = this._k(`inp_${k}`);
		if (this._sub && this._sub.id === id) val = String(this._sub.val);
		const lb = o.label ?? "",
			lw = lb
				? this._textW(lb, this.style.bodyFontSize) + this._s(0.06)
				: 0;
		const w =
				o.width != null
					? this._s(o.width)
					: Math.max(0.45, this._itemW(this.contentWidth()) - lw),
			h = this._s(this.style.frameHeight);
		const r = this._alloc(w + lw, h);
		if (!r) {
			this._recItem(null);
			return val;
		}
		if (!this._isDis() && this.clickedId === id)
			this.textFocus = this.textFocus === id ? null : id;
		const foc = this.textFocus === id,
			raw = String(val ?? "");
		const maxC = Math.max(
			4,
			Math.floor(
				(w - this._s(0.1)) /
					Math.max(0.02, this._textW("a", this.style.smallFontSize)),
			),
		);
		const sh = foc
			? "type in chat..."
			: raw
				? raw.slice(0, maxC)
				: (o.hint ?? "(empty)");
		this.widget(
			`inp_${k}`,
			[r.lx + w / 2, r.cy],
			[w, h],
			foc
				? this.style.frameBgActive
				: this._isHov(id)
					? this.style.frameBgHover
					: this.style.frameBg,
			sh,
			{
				fontSize: this.style.smallFontSize,
				color: foc ? "#a8d4ff" : raw ? "#fff" : this.style.textDisabled,
			},
			this._isDis() ? null : id,
			L.WIDGET,
			[
				this._leftX(
					r.lx + this._s(0.055),
					sh,
					this.style.smallFontSize,
				),
				r.cy,
			],
		);
		if (lb)
			this.drawText(
				`inp_l_${k}`,
				[
					this._leftX(
						r.lx + w + this._s(0.055),
						lb,
						this.style.bodyFontSize,
					),
					r.cy,
				],
				lb,
			);
		this._recItem(id);
		return val;
	}

	_inputNum(pfx, k, lb, val, isF, o = {}) {
		const id = this._k(`${pfx}_${k}`),
			step = o.step ?? (isF ? 0.1 : 1),
			prec = o.precision ?? 3,
			min = o.min ?? -1e9,
			max = o.max ?? 1e9;
		let nx = isF ? Number(val) || 0 : Math.round(Number(val) || 0);
		if (this._sub && this._sub.id === id) {
			const p = isF
				? parseFloat(this._sub.val)
				: parseInt(this._sub.val, 10);
			if (Number.isFinite(p)) nx = p;
		}
		const h = this._s(this.style.frameHeight),
			bs = h,
			g = this._s(0.025),
			lw = lb
				? this._textW(lb, this.style.bodyFontSize) + this._s(0.06)
				: 0;
		const vw = Math.max(
			0.35,
			(o.width != null
				? this._s(o.width)
				: this._itemW(this.contentWidth())) -
				bs * 2 -
				g * 2 -
				lw,
		);
		const r = this._alloc(vw + bs * 2 + g * 2 + lw, h);
		if (!r) {
			this._recItem(null);
			return nx;
		}
		const mId = this._k(`${pfx}_m_${k}`),
			pId = this._k(`${pfx}_p_${k}`);
		if (!this._isDis()) {
			if (this.clickedId === mId) nx -= step;
			else if (this.clickedId === pId) nx += step;
			else if (this.clickedId === id)
				this.textFocus = this.textFocus === id ? null : id;
		}
		nx = Math.max(
			min,
			Math.min(max, isF ? Number(nx.toFixed(prec)) : Math.round(nx)),
		);
		const foc = this.textFocus === id,
			mx = r.lx + vw + g + bs / 2,
			px = mx + bs + g;
		this.widget(
			`${pfx}_${k}`,
			[r.lx + vw / 2, r.cy],
			[vw, h],
			foc
				? this.style.frameBgActive
				: this._isHov(id)
					? this.style.frameBgHover
					: this.style.frameBg,
			foc ? "..." : isF ? nx.toFixed(prec) : String(nx),
			{ fontSize: this.style.smallFontSize, color: "#fff" },
			this._isDis() ? null : id,
		);
		this.widget(
			`${pfx}_m_${k}`,
			[mx, r.cy],
			[bs, h],
			this._isHov(mId) ? this.style.buttonHover : this.style.button,
			"-",
			{ color: "#fff" },
			this._isDis() ? null : mId,
		);
		this.widget(
			`${pfx}_p_${k}`,
			[px, r.cy],
			[bs, h],
			this._isHov(pId) ? this.style.buttonHover : this.style.button,
			"+",
			{ color: "#fff" },
			this._isDis() ? null : pId,
		);
		if (lb)
			this.drawText(
				`${pfx}_l_${k}`,
				[
					this._leftX(
						px + bs / 2 + this._s(0.055),
						lb,
						this.style.bodyFontSize,
					),
					r.cy,
				],
				lb,
			);
		this._recItem(id);
		return nx;
	}
	inputInt(k, l, v, o = {}) {
		return this._inputNum("inpi", k, l, v, false, o);
	}
	inputFloat(k, l, v, o = {}) {
		return this._inputNum("inpf", k, l, v, true, o);
	}

	colorButton(k, col, o = {}) {
		const w = this._s(o.width ?? this.style.frameHeight),
			h = this._s(o.height ?? this.style.frameHeight),
			r = this._alloc(w, h);
		if (!r) {
			this._recItem(null);
			return false;
		}
		const id = this._k(`cb_${k}`);
		this.box(
			`cb_${k}`,
			[r.cx, r.cy],
			[w, h],
			col,
			this._isDis() ? null : id,
		);
		this._recItem(id);
		return !this._isDis() && this.clickedId === id;
	}

	_colorEdit(k, lb, col, wa) {
		const [r0, g0, b0, a0] = parseCol(col),
			g = this._s(0.032),
			h = this._s(this.style.frameHeight),
			cols = wa ? 4 : 3;
		const lw = lb
			? this._textW(lb, this.style.bodyFontSize) + this._s(0.055)
			: 0;
		const bw =
				Math.max(
					0.28,
					(this.contentWidth() - h - lw - g * cols) / cols,
				) / this.uiScale,
			gu = g / this.uiScale;
		const r = this.dragInt(`${k}_r`, "R:", r0, { width: bw });
		this.sameLine(gu);
		const gr = this.dragInt(`${k}_g`, "G:", g0, { width: bw });
		this.sameLine(gu);
		const b = this.dragInt(`${k}_b`, "B:", b0, { width: bw });
		let a = a0;
		if (wa) {
			this.sameLine(gu);
			a =
				this.dragInt(`${k}_a`, "A:", Math.round(a * 255), {
					width: bw,
				}) / 255;
		}
		this.sameLine(gu);
		let nx = wa ? [r, gr, b, a] : [r, gr, b];
		const sr = this._alloc(h, h);
		if (!sr) return nx;
		const swId = this._k(`sw_${k}`);
		if (!this._isDis() && this.clickedId === swId) {
			this.popup =
				this.popup?.opener === swId
					? null
					: {
							type: "color",
							wa,
							opener: swId,
							val: nx,
							hsv: toHsv(nx),
							dirty: false,
						};
			this.clickedId = null;
		}
		if (this.popup?.opener === swId) {
			const p = this.popup;
			if (p.dirty) nx = wa ? p.val : p.val.slice(0, 3);
			else if (
				parseCol(nx).slice(0, 3).join() !==
				parseCol(p.val).slice(0, 3).join()
			) {
				p.val = nx;
				p.hsv = toHsv(nx);
			}
			Object.assign(p, {
				dirty: false,
				x: sr.lx,
				y: sr.cy - sr.h / 2 - this._s(0.025),
				alive: true,
			});
		}
		this.box(
			`sw_${k}`,
			[sr.cx, sr.cy],
			[h, h],
			nx,
			this._isDis() ? null : swId,
		);
		if (lb)
			this.drawText(
				`sw_l_${k}`,
				[
					this._leftX(
						sr.lx + h + this._s(0.05),
						lb,
						this.style.bodyFontSize,
					),
					sr.cy,
				],
				lb,
			);
		return nx;
	}
	colorEdit3(k, l, c) {
		return this._colorEdit(k, l, c, false);
	}
	colorEdit4(k, l, c) {
		return this._colorEdit(k, l, c, true);
	}

	_pickerGrid(
		pfx,
		pL,
		pT,
		pW,
		pH,
		bW,
		gap,
		col,
		hsv,
		wa,
		cols,
		rows,
		hues,
		ids,
	) {
		const pCY = pT - pH / 2,
			hL = pL + pW + gap,
			aL = hL + bW + gap,
			cw = pW / cols,
			ch = pH / rows,
			hh = pH / hues;
		this._reg(ids.sv, pL + pW / 2, pCY, pW, pH, L.WIDGET);
		for (let j = 0; j < rows; j++)
			for (let i = 0; i < cols; i++)
				this.box(
					`${pfx}_${i}_${j}`,
					[pL + cw * (i + 0.5), pT - ch * (j + 0.5)],
					[cw, ch],
					fromHsv(hsv.h, i / (cols - 1), 1 - j / (rows - 1)),
					null,
					L.CHROME,
				);
		this._reg(ids.hue, hL + bW / 2, pCY, bW, pH, L.WIDGET);
		for (let i = 0; i < hues; i++)
			this.box(
				`${pfx}_h${i}`,
				[hL + bW / 2, pT - hh * (i + 0.5)],
				[bW, hh],
				fromHsv((i + 0.5) / hues, 1, 1),
				null,
				L.CHROME,
			);
		const [r, g, b, a] = parseCol(col);
		if (wa) {
			this._reg(ids.alpha, aL + bW / 2, pCY, bW, pH, L.WIDGET);
			const ah = pH / 4;
			for (let i = 0; i < 4; i++) {
				const f = 1 - i / 3;
				this.box(
					`${pfx}_a${i}`,
					[aL + bW / 2, pT - ah * (i + 0.5)],
					[bW, ah],
					[
						r * f + 40 * (1 - f),
						g * f + 40 * (1 - f),
						b * f + 40 * (1 - f),
					],
					null,
					L.CHROME,
				);
			}
			this.box(
				`${pfx}_am`,
				[aL + bW / 2, pT - (1 - a) * pH],
				[bW + this._s(0.03), this._s(0.022)],
				[255, 255, 255],
				null,
				L.DECOR,
			);
		}
		this.box(
			`${pfx}_sm`,
			[pL + hsv.s * pW, pT - (1 - hsv.v) * pH],
			[this._s(0.045), this._s(0.045)],
			hsv.v > 0.6 && hsv.s < 0.5 ? [0, 0, 0] : [255, 255, 255],
			null,
			L.DECOR,
		);
		this.box(
			`${pfx}_hm`,
			[hL + bW / 2, pT - hsv.h * pH],
			[bW + this._s(0.03), this._s(0.022)],
			[255, 255, 255],
			null,
			L.DECOR,
		);
		const rCY = pT - pH - this._s(0.11),
			hex = `${toHex(col, wa)} (${r},${g},${b})`;
		this.box(
			`${pfx}_pv`,
			[pL + this._s(0.12), rCY],
			[this._s(0.24), this._s(0.14)],
			col,
			null,
			L.CHROME,
		);
		this.drawText(
			`${pfx}_hx`,
			[this._leftX(pL + this._s(0.29), hex, 13), rCY],
			hex,
			{ fontSize: 13 },
		);
	}

	colorPicker4(k, col, o = {}) {
		const pW = this._s(o.padW ?? 0.92),
			pH = this._s(o.padH ?? 0.66),
			bW = this._s(0.12),
			gap = this._s(0.055);
		const r = this._alloc(pW + gap * 2 + bW * 2, pH + this._s(0.24));
		if (!r) return col;
		const hsv = toHsv(col),
			cl = (n) => Math.max(0, Math.min(1, n));
		let a = parseCol(col)[3];
		const ids = {
			sv: this._k(`cp_${k}__sv`),
			hue: this._k(`cp_${k}__hue`),
			alpha: this._k(`cp_${k}__alpha`),
		};
		const pk = (id, dt) =>
			this.drag?.type === dt && this.drag.id === id && this.cursor
				? this.cursor
				: this._pick?.type === id
					? this._pick.cursor
					: null;
		const sp = pk(ids.sv, "cp_sv"),
			hp = pk(ids.hue, "cp_hue"),
			ap = pk(ids.alpha, "cp_alpha");
		if (sp) {
			hsv.s = cl((sp[0] - r.lx) / pW);
			hsv.v = cl(1 - (r.ty - sp[1]) / pH);
		}
		if (hp) hsv.h = Math.min(0.999, cl((r.ty - hp[1]) / pH));
		if (ap) a = cl(1 - (r.ty - ap[1]) / pH);
		const nx = fromHsv(hsv.h, hsv.s, hsv.v, a);
		this._pickerGrid(
			`cp_${k}`,
			r.lx,
			r.ty,
			pW,
			pH,
			bW,
			gap,
			nx,
			hsv,
			true,
			o.cols ?? 6,
			o.rows ?? 4,
			o.hues ?? 6,
			ids,
		);
		return nx;
	}

	collapsingHeader(k, label, open) {
		const id = this._k(`hdr_${k}`),
			r = this._alloc(
				this.contentWidth(),
				this._s(this.style.frameHeight),
			);
		if (!r) {
			this._recItem(null);
			return open;
		}
		const nx = !this._isDis() && this.clickedId === id ? !open : open;
		const col = this._isAct(id)
			? this.style.headerActive
			: this._isHov(id)
				? this.style.headerHover
				: this.style.header;
		this.box(
			`hdr_${k}`,
			[r.cx, r.cy],
			[r.w, r.h],
			col,
			this._isDis() ? null : id,
			L.WIDGET,
		);
		this.drawText(
			`hdr_tri_${k}`,
			[r.lx + this._s(0.095), r.cy],
			nx ? G.down : G.right,
			{
				fontSize: Math.round(this.style.bodyFontSize * 1.15),
				color: "#fff",
				literal: true,
			},
		);
		this.drawText(
			`hdr_t_${k}`,
			[
				this._leftX(
					r.lx + this._s(0.19),
					label,
					this.style.bodyFontSize,
				),
				r.cy,
			],
			label,
			{ color: "#fff" },
		);
		this._recItem(id);
		return nx;
	}

	treeNode(k, label, def = false) {
		const id = this._k(`trn_${k}`);
		if (!(id in this._trees)) this._trees[id] = !!def;
		const r = this._alloc(
			this.contentWidth(),
			this._s(this.style.frameHeight * 0.92),
		);
		if (!r) {
			this._recItem(null);
			return false;
		}
		if (!this._isDis() && this.clickedId === id)
			this._trees[id] = !this._trees[id];
		const open = this._trees[id];
		if (this._isHov(id))
			this.box(
				`trn_h_${k}`,
				[r.cx, r.cy],
				[r.w, r.h],
				this.style.headerHover,
				null,
				L.FRAME,
			);
		this._reg(id, r.cx, r.cy, r.w, r.h, L.WIDGET);
		this.drawText(
			`trn_tri_${k}`,
			[r.lx + this._s(0.075), r.cy],
			open ? G.down : G.right,
			{
				fontSize: Math.round(this.style.bodyFontSize * 1.15),
				color: this._isDis() ? this.style.textDisabled : "#fff",
				literal: true,
			},
		);
		this.drawText(
			`trn_t_${k}`,
			[
				this._leftX(
					r.lx + this._s(0.17),
					label,
					this.style.bodyFontSize,
				),
				r.cy,
			],
			label,
			{ color: this._isDis() ? this.style.textDisabled : "#fff" },
		);
		if (open) {
			this.indent();
			this._trStack.push(id);
		}
		this._recItem(id);
		return open;
	}
	treePop() {
		if (this._trStack.length) {
			this._trStack.pop();
			this.unindent();
		}
	}

	beginTabBar(k) {
		if (this._skip || !this._win) return false;
		const id = this._k(`tb_${k}`),
			r = this._alloc(
				this.contentWidth(),
				this._s(this.style.frameHeight),
			);
		if (!r) return false;
		this.box(
			`tb_ln_${k}`,
			[r.cx, r.ty - r.h + this._s(0.008)],
			[r.w, this._s(0.014)],
			this.style.tabActive,
			null,
			L.CHROME,
		);
		this._tb = {
			id,
			nx: r.lx,
			cy: r.cy,
			h: r.h,
			rx: r.rx,
			fs: false,
			act: this._tabs[id] || null,
		};
		return true;
	}
	beginTabItem(label) {
		const b = this._tb;
		if (!b) return false;
		const cl = label.replace(/[^a-zA-Z0-9_]/g, "_"),
			tid = `${b.id}__tab_${cl}`;
		if (!b.fs) {
			b.fs = true;
			if (!b.act) {
				b.act = tid;
				this._tabs[b.id] = tid;
			}
		}
		const w = this._textW(label, this.style.smallFontSize) + this._s(0.16),
			cx = b.nx + w / 2;
		if (cx - w / 2 >= b.rx) return false;
		if (!this._isDis() && this.clickedId === tid) {
			b.act = tid;
			this._tabs[b.id] = tid;
		}
		const sel = b.act === tid;
		this.widget(
			`tab_${cl}`,
			[cx, b.cy],
			[w, b.h - this._s(0.01)],
			sel
				? this.style.tabActive
				: this._isHov(tid)
					? this.style.tabHover
					: this.style.tab,
			label,
			{
				fontSize: this.style.smallFontSize,
				color: sel ? "#fff" : "#cfd6e0",
			},
			this._isDis() ? null : tid,
			sel ? L.WIDGET : L.FRAME,
		);
		b.nx += w + this._s(0.018);
		this._recItem(tid);
		return sel;
	}
	endTabItem() {}
	endTabBar() {
		this._tb = null;
	}

	selectable(k, label, sel = false, o = {}) {
		const id = this._k(`sel_${k}`),
			r = this._alloc(
				o.width != null ? this._s(o.width) : this.contentWidth(),
				this._s(this.style.frameHeight * 0.92),
			);
		if (!r) {
			this._recItem(null);
			return false;
		}
		const hov = this._isHov(id),
			clk = !this._isDis() && this.clickedId === id,
			tx = this._leftX(
				r.lx + this._s(0.045),
				label,
				this.style.smallFontSize,
			);
		if (!this._isDis()) {
			this._reg(id, r.cx, r.cy, r.w, r.h, L.WIDGET);
			this._idKey[this._k(`sel_${k}`)] = id;
		}
		if (sel || hov)
			this.box(
				`sel_${k}`,
				[r.cx, r.cy],
				[r.w, r.h],
				hov ? this.style.headerHover : this.style.header,
				null,
				L.FRAME,
			);
		this.drawText(`sel_t_${k}`, [tx, r.cy], label, {
			fontSize: this.style.smallFontSize,
			color:
				sel || hov
					? "#fff"
					: this._isDis()
						? this.style.textDisabled
						: this.style.text,
		});
		this._recItem(id);
		return clk;
	}

	listBox(k, items, sel, o = {}) {
		if (!items || !items.length) return sel;
		const vis = Math.min(items.length, o.heightInItems ?? 4),
			rh = this._s(this.style.frameHeight * 0.9),
			key = this._k(`lst_${k}`),
			maxS = Math.max(0, items.length - vis);
		let sc = Math.max(0, Math.min(maxS, this._lists[key] ?? 0)),
			nx = sel;
		const ar = items.length > vis,
			cw = ar ? this._s(0.16) : 0,
			bw =
				(o.width != null ? this._s(o.width) : this.contentWidth()) - cw;
		const r = this._alloc(bw + cw, Math.max(rh, vis * rh + this._s(0.04)));
		if (!r) return nx;
		this.box(
			`lst_bg_${k}`,
			[r.lx + bw / 2, r.cy],
			[bw, r.h],
			this.style.childBg,
			null,
			L.FRAME,
		);
		for (let i = 0; i < vis; i++) {
			const idx = sc + i,
				it = String(items[idx]),
				rid = this._k(`lst_${k}_${idx}`),
				cy = r.ty - this._s(0.02) - rh * (i + 0.5);
			if (!this._isDis() && this.clickedId === rid) nx = idx;
			const act = idx === nx,
				hot = this._isHov(rid),
				tx = this._leftX(
					r.lx + this._s(0.05),
					it,
					this.style.smallFontSize,
				);
			if (!this._isDis()) {
				this._reg(rid, r.lx + bw / 2, cy, bw, rh, L.WIDGET);
				this._idKey[this._k(`lst_r_${k}_${i}`)] = rid;
			}
			if (act || hot)
				this.box(
					`lst_r_${k}_${i}`,
					[r.lx + bw / 2, cy],
					[bw - this._s(0.016), rh - this._s(0.01)],
					hot ? this.style.headerHover : this.style.header,
					null,
					L.WIDGET,
				);
			this.drawText(`lst_t_${k}_${i}`, [tx, cy], it, {
				fontSize: this.style.smallFontSize,
				color:
					act || hot
						? "#fff"
						: this._isDis()
							? this.style.textDisabled
							: this.style.text,
			});
		}
		if (ar) {
			const uId = this._k(`lu_${k}`),
				dId = this._k(`ld_${k}`),
				ax = r.lx + bw + cw / 2;
			if (this.clickedId === uId && sc > 0) sc--;
			if (this.clickedId === dId && sc < maxS) sc++;
			this.widget(
				`lu_${k}`,
				[ax, r.ty - rh / 2],
				[cw - this._s(0.015), rh],
				this._isHov(uId) ? this.style.buttonHover : this.style.button,
				G.up,
				{ fontSize: 15, literal: true },
				sc > 0 ? uId : null,
			);
			this.widget(
				`ld_${k}`,
				[ax, r.ty - r.h + rh / 2],
				[cw - this._s(0.015), rh],
				this._isHov(dId) ? this.style.buttonHover : this.style.button,
				G.down,
				{ fontSize: 15, literal: true },
				sc < maxS ? dId : null,
			);
		}
		this._lists[key] = sc;
		return nx;
	}

	beginCombo(k, lb, prev, o = {}) {
		const id = this._k(`cmb_${k}`),
			h = this._s(this.style.frameHeight),
			lw = lb
				? this._textW(lb, this.style.bodyFontSize) + this._s(0.06)
				: 0;
		const bw =
			o.width != null
				? this._s(o.width)
				: Math.max(0.55, this._itemW(this.contentWidth()) - lw);
		const r = this._alloc(bw + lw, h);
		if (!r) {
			this._recItem(null);
			return false;
		}
		if (!this._isDis() && this.clickedId === id) {
			this.popup =
				this.popup?.opener === id
					? null
					: { type: "combo", opener: id, alive: true };
			this.clickedId = null;
		}
		const open = this.popup?.type === "combo" && this.popup.opener === id;
		if (open)
			Object.assign(this.popup, {
				alive: true,
				x: r.lx,
				y: r.ty - r.h - this._s(0.01),
				w: bw,
			});
		const hov = this._isHov(id),
			pv = String(prev ?? "");
		const fw = Math.max(0.05, bw - h);
		if (!this._isDis()) {
			this._reg(id, r.lx + bw / 2, r.cy, bw, h, L.WIDGET);
			this._idKey[this._k(`cmb_${k}`)] = id;
			this._idKey[this._k(`cmb_a_${k}`)] = id;
		}
		this.widget(
			`cmb_${k}`,
			[r.lx + fw / 2, r.cy],
			[fw, h],
			open
				? this.style.frameBgActive
				: hov
					? this.style.frameBgHover
					: this.style.frameBg,
			pv,
			{ fontSize: this.style.smallFontSize, color: "#fff" },
			null,
			L.FRAME,
			[
				this._leftX(
					r.lx + this._s(0.055),
					pv,
					this.style.smallFontSize,
				),
				r.cy,
			],
		);
		this.widget(
			`cmb_a_${k}`,
			[r.lx + bw - h / 2, r.cy],
			[h, h],
			open
				? this.style.buttonActive
				: hov
					? this.style.buttonHover
					: this.style.button,
			G.down,
			{ fontSize: 16, color: "#fff", literal: true },
			null,
			L.WIDGET,
		);
		if (lb)
			this.drawText(
				`cmb_l_${k}`,
				[
					this._leftX(
						r.lx + bw + this._s(0.055),
						lb,
						this.style.bodyFontSize,
					),
					r.cy,
				],
				lb,
			);
		this._recItem(id);
		if (!open) return false;
		this._pushPopSurf(
			`combo_${k}`,
			Math.min(r.lx, this.dragBounds[0] - bw),
			r.ty - r.h - this._s(0.01),
			bw,
		);
		return true;
	}
	endCombo() {
		this._popPopSurf();
	}
	combo(k, lb, items, sel, o = {}) {
		let nx = sel;
		if (this.beginCombo(k, lb, items[sel] ?? "", o)) {
			for (let i = 0; i < items.length; i++)
				if (this.selectable(`ci_${i}`, String(items[i]), i === sel)) {
					nx = i;
					this.popup = null;
				}
			this.endCombo();
		}
		return nx;
	}

	_pushPopSurf(name, left, top, width) {
		this._cmbStack.push({
			_winId: this._winId,
			_winZ: this._winZ,
			_win: this._win,
			_skip: this._skip,
			_ww: this._ww,
			_wlx: this._wlx,
			_wrx: this._wrx,
			_wcx: this._wcx,
			_cy: this._cy,
			_lastBy: this._lastBy,
			_indent: this._indent,
			_same: this._same,
			_rx: this._rx,
			_ty: this._ty,
			cs: this._cmds.length,
			rs: this._rects.length,
			left,
			top,
			width,
			name,
		});
		const p = this._s(0.03);
		this._winId = "popup";
		this._winZ = 300;
		this._win = { ws: { top, h: null } };
		this._skip = false;
		this._ww = width;
		this._wlx = left - this._s(this.style.windowPadding[0]) + p;
		this._wrx = left + width - p;
		this._wcx = left + width / 2;
		this._cy = top - p;
		this._lastBy = this._cy;
		this._indent = 0;
		this._same = false;
	}
	_popPopSurf() {
		const s = this._cmbStack.pop();
		if (!s) return;
		const h = Math.max(this._s(0.18), s.top - this._lastBy + this._s(0.03)),
			sy = Math.max(0, -this.dragBounds[1] - (s.top - h));
		if (sy > 1e-4) {
			for (let i = s.cs; i < this._cmds.length; i++) {
				this._cmds[i].y += sy;
				if (this._cmds[i].cy != null) this._cmds[i].cy += sy;
			}
			for (let i = s.rs; i < this._rects.length; i++) {
				this._rects[i].by += sy;
				this._rects[i].ty += sy;
			}
		}
		const top = s.top + sy,
			cy = top - h / 2;
		this.box(
			`${s.name}_bg`,
			[s.left + s.width / 2, cy],
			[s.width, h],
			this.style.popupBg,
			`popup__${s.name}_bg`,
			L.BODY,
		);
		Object.assign(this, {
			_winId: s._winId,
			_winZ: s._winZ,
			_win: s._win,
			_skip: s._skip,
			_ww: s._ww,
			_wlx: s._wlx,
			_wrx: s._wrx,
			_wcx: s._wcx,
			_cy: s._cy,
			_lastBy: s._lastBy,
			_indent: s._indent,
			_same: s._same,
			_rx: s._rx,
			_ty: s._ty,
		});
	}

	_plot(pfx, k, lb, vals, hist, o = {}) {
		if (!vals || !vals.length) return;
		const mn =
				o.scaleMin ?? (hist ? Math.min(0, ...vals) : Math.min(...vals)),
			sp = Math.max(
				1e-6,
				(o.scaleMax ?? Math.max(mn + 1e-4, ...vals)) - mn,
			);
		const h = this._s(o.height ?? 0.36),
			lw = lb
				? this._textW(lb, this.style.smallFontSize) + this._s(0.06)
				: 0;
		const w =
			o.width != null
				? this._s(o.width)
				: Math.max(0.6, this._itemW(this.contentWidth()) - lw);
		const r = this._alloc(w + lw, h);
		if (!r) return;
		this.box(
			`${pfx}_bg_${k}`,
			[r.lx + w / 2, r.cy],
			[w, h],
			this.style.plotBg,
			null,
			L.FRAME,
		);
		const n = Math.min(vals.length, 14),
			sw = w / n,
			col = o.color || (hist ? this.style.plotHist : this.style.plotLine);
		for (let i = 0; i < n; i++) {
			const idx = hist
				? Math.min(vals.length - 1, Math.floor((i * vals.length) / n))
				: Math.min(
						vals.length - 1,
						Math.round(
							n > 1 ? (i * (vals.length - 1)) / (n - 1) : 0,
						),
					);
			const f = Math.max(
				hist ? 0.02 : 0,
				Math.min(1, (vals[idx] - mn) / sp),
			);
			if (hist) {
				const bh = f * (h - this._s(0.03));
				this.box(
					`${pfx}_${k}_${i}`,
					[r.lx + sw * (i + 0.5), r.ty - h + this._s(0.015) + bh / 2],
					[Math.max(0.01, sw * 0.82), bh],
					col,
				);
			} else
				this.box(
					`${pfx}_${k}_${i}`,
					[
						r.lx + sw * (i + 0.5),
						r.ty - h + this._s(0.02) + f * (h - this._s(0.04)),
					],
					[Math.max(0.015, sw * 0.92), this._s(0.022)],
					col,
				);
		}
		if (o.overlay)
			this.drawText(
				`${pfx}_o_${k}`,
				[r.lx + w / 2, r.ty - this._s(0.075)],
				o.overlay,
				{ fontSize: 13, color: "#fff" },
			);
		if (lb)
			this.drawText(
				`${pfx}_l_${k}`,
				[
					this._leftX(
						r.lx + w + this._s(0.055),
						lb,
						this.style.smallFontSize,
					),
					r.cy,
				],
				lb,
				{ fontSize: this.style.smallFontSize },
			);
	}
	plotHistogram(k, l, v, o = {}) {
		this._plot("plh", k, l, v, true, o);
	}
	plotLines(k, l, v, o = {}) {
		this._plot("pll", k, l, v, false, o);
	}

	table(k, cols, rows) {
		const cw = this.contentWidth() / Math.max(1, cols.length),
			rh = this._s(0.135),
			all = [cols, ...rows];
		for (let i = 0; i < all.length; i++) {
			const r = this._alloc(this.contentWidth(), rh);
			if (!r) continue;
			this.box(
				`tbl_${k}_${i}`,
				[r.cx, r.cy],
				[r.w, r.h],
				i === 0
					? this.style.header
					: i % 2
						? this.style.menuBarBg
						: this.style.windowBg,
				null,
				L.CHROME,
			);
			for (let c = 0; c < cols.length; c++) {
				const s = String(all[i][c] ?? "");
				this.drawText(
					`tbl_${k}_${i}_${c}`,
					[
						this._leftX(
							r.lx + cw * c + this._s(0.04),
							s,
							this.style.smallFontSize,
						),
						r.cy,
					],
					s,
					{
						fontSize: this.style.smallFontSize,
						color: i === 0 ? "#fff" : this.style.text,
					},
				);
			}
		}
	}

	beginMenuBar() {
		this._same = false;
		if (this._skip || !this._win) return false;
		const h = this._s(this.style.menuBarHeight),
			cy = this._cy + this._s(this.style.windowPadding[1]) - h / 2;
		this.box(
			"menubar",
			[this._wcx, cy],
			[this._ww, h],
			this.style.menuBarBg,
			null,
			L.CHROME,
		);
		this._mb = { x: this._wlx + this._s(0.03), cy, h, i: 0 };
		return true;
	}
	endMenuBar() {
		if (this._mb) {
			this._cy -= this._mb.h;
			this._lastBy = Math.min(
				this._lastBy,
				this._cy + this._s(this.style.itemSpacing[1]),
			);
			this._mb = null;
		}
	}
	beginMenu(lb, o = {}) {
		const b = this._mb;
		if (!b) return false;
		const idx = b.i++,
			w = this._textW(lb, this.style.smallFontSize) + this._s(0.13),
			id = this._k(`menu_${idx}`);
		const hov = this._isHov(id),
			isM = this.popup?.type === "im_menu",
			ot = isM && this.popup.opener === id;
		if (!this._isDis() && this.clickedId === id) {
			this.popup = ot
				? null
				: { type: "im_menu", opener: id, alive: true };
			this.clickedId = null;
		} else if (!this._isDis() && hov && isM && !ot)
			this.popup = { type: "im_menu", opener: id, alive: true };
		const act = this.popup?.type === "im_menu" && this.popup.opener === id;
		if (act)
			Object.assign(this.popup, {
				alive: true,
				x: b.x,
				y: b.cy - b.h / 2,
			});
		this._reg(id, b.x + w / 2, b.cy, w, b.h, L.TEXT);
		if (act || hov)
			this.box(
				`menu_hl_${idx}`,
				[b.x + w / 2, b.cy],
				[w, b.h],
				act ? this.style.header : this.style.headerHover,
			);
		this.drawText(`menu_t_${idx}`, [b.x + w / 2, b.cy], lb, {
			fontSize: this.style.smallFontSize,
			color: this._isDis() ? this.style.textDisabled : "#fff",
		});
		const x = b.x;
		b.x += w + this._s(0.015);
		if (!act) return false;
		const pw = this._s(o.width ?? 1.25);
		this._pushPopSurf(
			`imenu_${idx}`,
			Math.min(x, this.dragBounds[0] - pw),
			b.cy - b.h / 2,
			pw,
		);
		return true;
	}
	endMenu() {
		this._popPopSurf();
	}
	menuItem(lb, opts = {}) {
		const o = typeof opts === "boolean" ? { selected: opts } : opts,
			id = this._k(`mi_${lb.replace(/[^a-zA-Z0-9_]/g, "_")}`);
		const r = this._alloc(
			this.contentWidth(),
			this._s(this.style.frameHeight * 0.92),
		);
		if (!r) {
			this._recItem(null);
			return false;
		}
		const dis = Boolean(o.disabled || this._isDis()),
			hot = !dis && this._isHov(id),
			tx = this._leftX(
				r.lx + this._s(0.045),
				lb,
				this.style.smallFontSize,
			);
		if (!dis) {
			this._reg(id, r.cx, r.cy, r.w, r.h, L.WIDGET);
			this._idKey[this._k(`mi_h_${id}`)] = id;
		}
		if (hot)
			this.box(
				`mi_h_${id}`,
				[r.cx, r.cy],
				[r.w, r.h],
				this.style.headerHover,
				null,
				L.FRAME,
			);
		this.drawText(`mi_t_${id}`, [tx, r.cy], lb, {
			fontSize: this.style.smallFontSize,
			color: hot
				? "#fff"
				: dis
					? this.style.textDisabled
					: this.style.text,
		});
		if (o.selected || o.checked)
			this.drawText(`mi_c_${id}`, [r.rx - this._s(0.08), r.cy], G.check, {
				literal: true,
				color: this.style.textCheck,
				fontSize: this.style.smallFontSize,
			});
		else if (o.shortcut)
			this.drawText(
				`mi_s_${id}`,
				[
					r.rx -
						this._s(0.04) -
						this._textW(o.shortcut, this.style.smallFontSize) / 2,
					r.cy,
				],
				o.shortcut,
				{
					fontSize: this.style.smallFontSize,
					color: this.style.textDisabled,
				},
			);
		const clk = !dis && this.clickedId === id;
		if (clk && o.closePopup !== false) this.popup = null;
		this._recItem(id);
		return clk;
	}

	menuBar(menus) {
		this._same = false;
		if (this._skip || !this._win) return;
		const h = this._s(this.style.menuBarHeight),
			cy = this._cy + this._s(this.style.windowPadding[1]) - h / 2;
		this.box(
			"menubar",
			[this._wcx, cy],
			[this._ww, h],
			this.style.menuBarBg,
			null,
			L.CHROME,
		);
		let x = this._wlx + this._s(0.03),
			isO = this.popup?.type === "menu";
		for (let i = 0; i < menus.length; i++) {
			const { label, items } = menus[i],
				w =
					this._textW(label, this.style.smallFontSize) +
					this._s(0.13),
				id = this._k(`menu_${i}`);
			const hov = this._isHov(id),
				ot = isO && this.popup.opener === id;
			if (this.clickedId === id) {
				this.popup = ot ? null : { type: "menu", opener: id, path: [] };
				this._grace = null;
				this.clickedId = null;
			} else if (hov && isO && !ot)
				this.popup = { type: "menu", opener: id, path: [] };
			const open =
				this.popup?.type === "menu" && this.popup.opener === id;
			if (open)
				Object.assign(this.popup, {
					items,
					x,
					y: cy - h / 2,
					alive: true,
				});
			this._reg(id, x + w / 2, cy, w, h, L.TEXT);
			if (open || hov)
				this.box(
					`menu_hl_${i}`,
					[x + w / 2, cy],
					[w, h],
					open ? this.style.header : this.style.headerHover,
				);
			this.drawText(`menu_t_${i}`, [x + w / 2, cy], label, {
				fontSize: this.style.smallFontSize,
				color: "#fff",
			});
			x += w + this._s(0.015);
		}
		this._cy -= h;
		this._lastBy = Math.min(
			this._lastBy,
			this._cy + this._s(this.style.itemSpacing[1]),
		);
	}

	setTooltip(t) {
		if (this._lastHov && !this.drag) this._tip = String(t);
	}
	_drawTooltip(text) {
		if (!this.cursor) return;
		const pI = this._winId,
			pZ = this._winZ;
		this._winId = "tooltip";
		this._winZ = 460;
		const px = this.style.smallFontSize,
			lines = this._wrap(text, this._s(2.0), px),
			lh = this._s(0.125),
			pdX = this._s(0.06),
			pdY = this._s(0.045);
		const w =
				Math.max(
					this._s(0.4),
					...lines.map((l) => this._textW(l, px)),
				) +
				pdX * 2,
			h = lines.length * lh + pdY * 2;
		const left = Math.min(
				this.cursor[0] + this._s(0.1),
				this.dragBounds[0] - w,
			),
			top = Math.max(
				-this.dragBounds[1] + h,
				this.cursor[1] - this._s(0.1),
			);
		this.box(
			"tip_bg",
			[left + w / 2, top - h / 2],
			[w, h],
			this.style.tooltipBg,
			null,
			L.BODY,
		);
		for (let i = 0; i < lines.length; i++)
			this.drawText(
				`tip_t_${i}`,
				[
					this._leftX(left + pdX, lines[i], px),
					top - pdY - lh * (i + 0.5),
				],
				lines[i],
				{ fontSize: px },
			);
		this._winId = pI;
		this._winZ = pZ;
	}

	_drawActivePopup() {
		const p = this.popup;
		if (!p) return;
		if (!p.alive) {
			this.popup = null;
			this._grace = null;
			return;
		}
		if (p.type === "combo" || p.type === "im_menu") return;
		this._winId = "popup";
		this._winZ = 300;
		if (p.type === "menu") this._drawMenuTree(p);
		else if (p.type === "color") this._drawColorPop(p);
	}

	_panel(k, l, t, w, h) {
		this.box(
			`${k}_bg`,
			[l + w / 2, t - h / 2],
			[w, h],
			this.style.popupBg,
			`popup__${k}`,
			L.BODY,
		);
	}

	_drawMenuTree(p) {
		const sz = this.style.smallFontSize,
			rh = this._s(0.15),
			sh = this._s(0.05),
			py = this._s(0.025);
		const maxX = this.dragBounds[0],
			minY = -this.dragBounds[1];
		let items = p.items,
			left = p.x,
			top = p.y,
			pL = p.x,
			hovSub = false;
		for (let d = 0; items; d++) {
			const w = Math.max(
				this._s(0.85),
				...items.map((it) =>
					it.separator
						? 0
						: this._textW(it.label, sz) +
							(it.shortcut
								? this._textW(it.shortcut, sz) + this._s(0.14)
								: 0) +
							(it.items ? this._s(0.14) : 0) +
							this._s(0.28),
				),
			);
			const th = items.reduce(
				(a, it) => a + (it.separator ? sh : rh),
				py * 2,
			);
			if (d > 0 && left + w > maxX) left = pL - w - this._s(0.01);
			else if (d === 0 && left + w > maxX) left = maxX - w;
			if (top - th < minY) top = minY + th;
			this._panel(`m${d}`, left, top, w, th);
			let y = top - py,
				nx = null;
			for (let i = 0; i < items.length; i++) {
				const it = items[i];
				if (it.separator) {
					this.box(
						`m${d}_s_${i}`,
						[left + w / 2, y - sh / 2],
						[w - this._s(0.08), this._s(0.008)],
						this.style.separator,
						null,
						L.CHROME,
					);
					y -= sh;
					continue;
				}
				const id = `popup__m${d}_${i}`,
					cy = y - rh / 2,
					dis = !!it.disabled,
					hov = !dis && this.hoveredId === id,
					clk = !dis && this.clickedId === id;
				if (hov || clk) {
					if (it.items) {
						p.path[d] = i;
						p.path.length = d + 1;
						hovSub = true;
						this._grace = { d, i, until: this._now + 260 };
					} else if (
						!(
							this._grace?.d === d &&
							this._now < this._grace.until
						) ||
						clk
					)
						p.path.length = d;
				}
				const os = it.items && p.path[d] === i,
					hot = hov || os,
					tx = this._leftX(left + this._s(0.07), it.label, sz);
				if (!dis) {
					this._reg(id, left + w / 2, cy, w, rh, L.WIDGET);
					this._idKey[this._k(`m${d}_${i}`)] = id;
				}
				if (hot)
					this.box(
						`m${d}_${i}`,
						[left + w / 2, cy],
						[w - this._s(0.02), rh - this._s(0.01)],
						this.style.headerHover,
						null,
						L.WIDGET,
					);
				this.drawText(`m${d}_t${i}`, [tx, cy], it.label, {
					fontSize: sz,
					color: hot
						? "#fff"
						: dis
							? this.style.textDisabled
							: this.style.text,
				});
				if (it.items)
					this.drawText(
						`m${d}_a${i}`,
						[left + w - this._s(0.08), cy],
						G.right,
						{
							literal: true,
							fontSize: sz,
							color: hot ? "#fff" : this.style.text,
						},
					);
				else if (it.checked)
					this.drawText(
						`m${d}_c${i}`,
						[left + w - this._s(0.08), cy],
						G.check,
						{
							literal: true,
							fontSize: sz,
							color: this.style.textCheck,
						},
					);
				else if (it.shortcut)
					this.drawText(
						`m${d}_sc${i}`,
						[
							left +
								w -
								this._s(0.05) -
								this._textW(it.shortcut, sz) / 2,
							cy,
						],
						it.shortcut,
						{ fontSize: sz, color: this.style.textDisabled },
					);
				if (os)
					nx = {
						items: it.items,
						left: left + w + this._s(0.01),
						top: y + py,
					};
				if (clk && !it.items && this.popup === p) {
					this.popup = null;
					this._grace = null;
					it.action?.();
					return;
				}
				y -= rh;
			}
			if (!nx) break;
			pL = left;
			items = nx.items;
			left = nx.left;
			top = nx.top;
			this._winZ += 10;
		}
		if (!hovSub && this._grace && this._now >= this._grace.until)
			this._grace = null;
	}

	_drawColorPop(p) {
		const wa = !!p.wa,
			pW = this._s(0.92),
			pH = this._s(0.66),
			bW = this._s(0.12),
			gap = this._s(0.05);
		const w = pW + gap + bW + (wa ? gap + bW : 0) + this._s(0.12),
			h = pH + this._s(0.32);
		const left = Math.min(p.x, this.dragBounds[0] - w),
			top = Math.max(-this.dragBounds[1] + h, p.y);
		const pL = left + this._s(0.06),
			pT = top - this._s(0.06),
			cl = (n) => Math.max(0, Math.min(1, n));
		const act = (t) =>
			this.drag?.type === t && this.cursor
				? this.cursor
				: this._pick?.type === t
					? this._pick.cursor
					: null;
		const sv = act("sv"),
			hue = act("hue"),
			al = wa ? act("alpha") : null;
		let a = parseCol(p.val)[3];
		if (sv) {
			p.hsv.s = cl((sv[0] - pL) / pW);
			p.hsv.v = cl(1 - (pT - sv[1]) / pH);
		}
		if (hue) p.hsv.h = Math.min(0.999, cl((pT - hue[1]) / pH));
		if (al) a = cl(1 - (pT - al[1]) / pH);
		if (sv || hue || al) {
			p.val = fromHsv(p.hsv.h, p.hsv.s, p.hsv.v, a);
			p.dirty = true;
		}
		this.box(
			"picker_bg",
			[left + w / 2, top - h / 2],
			[w, h],
			this.style.popupBg,
			"popup__picker",
			L.BODY,
		);
		this._pickerGrid(
			"pk",
			pL,
			pT,
			pW,
			pH,
			bW,
			gap,
			p.val,
			p.hsv,
			wa,
			6,
			4,
			6,
			{ sv: "popup__sv", hue: "popup__hue", alpha: "popup__alpha" },
		);
	}

	static restoreIfNeeded(playerId) {
		const raw = safe(() => api.getPlayerDbValue(playerId, RETURN_KEY));
		if (typeof raw !== "string") return;
		const rec = safe(() => JSON.parse(raw));
		if (!rec) return;
		const opts = rec.options || {};
		for (const opt of SAVE_OPTS) {
			let val = opts[opt];
			if (opt === "gameCamera")
				val = Object.assign({ mode: "default" }, val || {}, {
					blendInMs: 0,
				});
			if (val === null || val === undefined)
				safe(() => api.setClientOptionToDefault(playerId, opt));
			else safe(() => api.setClientOption(playerId, opt, val));
		}
		if (rec.pos) {
			safe(() =>
				api.setPosition(playerId, rec.pos[0], rec.pos[1], rec.pos[2]),
			);
			safe(() => api.setVelocity(playerId, 0, 0, 0));
		}
		safe(() => api.deletePlayerDbValue(playerId, RETURN_KEY));
	}
}

ImGui.FONT_MODES = ["sans", "mono", "default"];
ImGui.FONT_LABELS = { sans: "Sans", mono: "Mono", default: "Default" };

module.exports = ImGui;
