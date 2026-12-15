// Config editor window (Ctrl+O): edit config.json through a form.
// The form is ported from publish/mclocks-config-generator; here it loads the
// current config.json and writes it back through the backend.

import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask } from '@tauri-apps/plugin-dialog';
import { openPath, openUrl } from '@tauri-apps/plugin-opener';

// Defaults that mclocks applies when a key is missing (see src-tauri/src/config.rs).
// Shown as placeholders, and used for checkboxes; a missing key is never written
// back unless the user changes it.
const DEFAULTS = Object.freeze({
	font: 'Courier, monospace',
	size: 14,
	color: '#fff',
	format: 'MM-DD ddd HH:mm',
	locale: 'en',
	forefront: false,
	margin: '1.65em',
	timerIcon: '⧖ ',
	withoutNotification: false,
	maxTimerClockNumber: 5,
	epochClockName: 'Epoch',
	usetz: false,
	convtz: '',
	disableHover: true,
	clipboard: {
		disabled: false,
		maxClipNumber: 10,
		windowWidth: 420,
		windowHeight: 480,
		closeOnCopy: false,
	},
});

// Used when the user turns the web section on.
const WEB_TEMPLATE = Object.freeze({
	root: '',
	port: 3030,
	openBrowserAtStart: false,
	dump: false,
	slow: false,
	status: false,
	content: {
		markdown: {
			allowRawHTML: false,
			openExternalLinkInNewTab: true,
			enablePreviewApi: false,
		},
	},
	assets: {
		port: 0,
	},
	editor: {
		reposDir: null,
		includeHost: false,
		command: 'code',
		args: ['-g', '{file}:{line}'],
	},
});

const TOP_LEVEL_KEY_ORDER = [
	'clocks', 'font', 'size', 'color', 'format', 'format2', 'locale', 'forefront', 'margin',
	'timerIcon', 'withoutNotification', 'maxTimerClockNumber', 'epochClockName', 'usetz',
	'convtz', 'disableHover', 'clipboard', 'web',
];

// Mirrors https://raw.githubusercontent.com/kawanet/cdate-locale/refs/heads/main/locales.yml
const CDATE_LOCALES = Object.freeze([
	'de', 'en', 'en_GB', 'es', 'es_MX', 'fr', 'it', 'ja', 'ko', 'nl', 'pt', 'zh_CN', 'zh_TW',
]);

const LINKS = Object.freeze({
	tz: 'https://en.wikipedia.org/wiki/List_of_tz_database_time_zones',
	format: 'https://momentjs.com/docs/#/parsing/string-format/',
	countdown: 'https://github.com/bayashi/mclocks#countdown-format-verbs',
});

const TIPS = {
	clocksRow: 'One object in the clocks array.',
	name: 'Label shown for this clock row. Each clock object has name and timezone.',
	timezone: 'IANA time zone name (e.g. Asia/Tokyo, UTC). Use a String from the tz database list.',
	countdownClockToggle: "Makes the clock a countdown clock. When on, mclocks won't use the name value.",
	countdown: 'Countdown row: a label plus template string. With target, shows time left to target. Template verbs include %TG (target string), %D (days left), %h %m %s (parts of remaining time), etc. Example line: WAC Tokyo D-159 12:34:56.',
	target: 'Target date-time for the countdown clock row (e.g. 2025-09-13). Used together with the countdown format string (countdown) and timezone in clocks.',
	font: 'CSS font-family for the clock text. Use a monospaced font: proportional fonts often make numerals shift as the time changes.',
	size: 'Text font size: a number in px, or a CSS font-size (e.g. 125%, 1.5em).',
	color: 'Color of the date-time text: named colors, hex, rgb(), or any valid CSS color.',
	margin: 'Horizontal space between clock rows as a CSS length string (e.g. 1.65em).',
	format: 'Chrono/moment-style format tokens for the main clock line.',
	format2: 'Second format; Ctrl+f toggles between format and format2. Leave null if unused.',
	locale: 'Locale for date-time language/wording.',
	timerIcon: 'String prefixed to each simple-timer line.',
	epochClockName: 'Label for the extra Epoch time row when you toggle epoch display (Ctrl+e / Ctrl+u).',
	maxTimerClockNumber: 'Max number of simple-timer rows.',
	convtz: 'When you paste a date-time without a timezone, it is treated as local time. Set convtz to an IANA zone (e.g. UTC) to interpret those pasted values in that zone for the converter dialog. Empty = unset.',
	usetz: 'Set true if you need historically accurate offset conversion, not for typical current-only clock labels.',
	forefront: 'If true, the mclocks stays on top of other application windows.',
	withoutNotification: 'Countdown and simple timers send OS notifications by default when they finish. Set to true to skip those notifications.',
	disableHover: 'If true, hover tooltips on clock rows are disabled.',
	web: 'Web server settings.',
	webEnable: 'When checked, config.json has a web { ... } object. When off, the web key is removed.',
	root: 'Path to the directory to publish. It must exist.',
	port: 'Preferred port for the main web server (>= 2000, default 3030). If the port is in use, mclocks searches downward by 1 until it finds a free port.',
	openBrowserAtStart: 'If true, opens the local web server URL in the default browser when the app starts.',
	dump: 'If true, enables the `/dump` endpoint: returns request details (method, path, query, headers, body) as JSON for debugging.',
	slow: 'If true, enables the `/slow` endpoint: delays the response (default 30s, or N seconds for `/slow/N`) to test timeouts and slow connections.',
	status: 'If true, enables the `/status/{code}` endpoint: returns arbitrary HTTP status codes (100-599) for testing client behavior.',
	'assets.port': 'Assets listen port. If 0, the actual port is derived from the main port when web is active.',
	contentMarkdown: 'Markdown rendering options.',
	allowRawHTML: 'If true, raw HTML inside Markdown is allowed; if false, raw HTML is escaped as text when rendering.',
	openExternalLinkInNewTab: 'If true, external Markdown links open in a new tab; if false, all links open in the same tab.',
	enablePreviewApi: 'If true, enables `POST /preview` to open a local `.md` / `.markdown` file in the browser.',
	editor: 'Lets you open local files from browser GitHub URLs when reposDir is set and valid.',
	reposDir: 'Local directory of cloned repos for the `/editor` endpoint. Path can use `~` for HOME directory. This directory must exist.',
	includeHost: 'If true, local path includes the original host as a directory segment: `{reposDir}/{host}/owner/...`; if false, `{reposDir}/owner/...`.',
	command: 'Editor command or path to launch from `/editor`.',
	args: 'Arguments for the editor, comma-separated. Use `{file}` and `{line}` placeholders (e.g. `-g,{file}:{line}`).',
	clipboard: 'Clipboard history',
	clipboardEnable: 'Unchecked, the clipboard history feature is off.',
	maxClipNumber: 'Maximum number of clips to keep in clipboard history (1-1000).',
	windowWidth: 'Clipboard history panel width in logical pixels (200-2000).',
	windowHeight: 'Clipboard history panel height in logical pixels (200-2000).',
	closeOnCopy: 'If true, the history panel closes automatically after you copy an entry from clipboard history.',
};

const state = {
	cfg: {},
	savedJson: '',
	countdownByIndex: {},
	// Keeps the web object while the section is turned off, so turning it back on restores it.
	stashedWeb: null,
};

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const deepClone = (v) => JSON.parse(JSON.stringify(v));
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const getByPath = (obj, path) => {
	let cur = obj;
	for (const p of path) {
		if (cur == null || typeof cur !== 'object') return undefined;
		cur = cur[p];
	}
	return cur;
};

const setByPath = (obj, path, value) => {
	let cur = obj;
	for (let i = 0; i < path.length - 1; i++) {
		const p = path[i];
		if (!isPlainObject(cur[p]) && !Array.isArray(cur[p])) {
			cur[p] = typeof path[i + 1] === 'number' ? [] : {};
		}
		cur = cur[p];
	}
	cur[path[path.length - 1]] = value;
};

const deleteByPath = (obj, path) => {
	const parent = getByPath(obj, path.slice(0, -1));
	if (parent && typeof parent === 'object') {
		delete parent[path[path.length - 1]];
	}
};

const el = (tag, attrs, children) => {
	const node = document.createElement(tag);
	if (attrs) {
		for (const [k, v] of Object.entries(attrs)) {
			if (v === null || v === undefined) continue;
			if (k === 'class') node.className = v;
			else if (k === 'text') node.textContent = v;
			else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
			else node.setAttribute(k, v);
		}
	}
	for (const ch of children ?? []) {
		if (ch === null || ch === undefined) continue;
		node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
	}
	return node;
};

const onChange = () => {
	updateDirtyState();
};

// --- inputs -----------------------------------------------------------------

// Text input. An empty value removes the key, so mclocks falls back to its default.
const inputText = (path, placeholder) => {
	const inp = el('input', { type: 'text', placeholder: placeholder ?? '', spellcheck: 'false' });
	const v = getByPath(state.cfg, path);
	inp.value = v === null || v === undefined ? '' : String(v);
	inp.addEventListener('input', () => {
		if (inp.value === '') deleteByPath(state.cfg, path);
		else setByPath(state.cfg, path, inp.value);
		onChange();
	});
	return inp;
};

// Integer input. An empty value removes the key.
const inputInt = (path, placeholder, min) => {
	const inp = el('input', { type: 'number', step: '1', min: min ?? null, placeholder: placeholder ?? '' });
	const v = getByPath(state.cfg, path);
	inp.value = v === null || v === undefined ? '' : String(v);
	inp.addEventListener('input', () => {
		const raw = inp.value.trim();
		const n = Number(raw);
		if (raw === '' || !Number.isFinite(n)) deleteByPath(state.cfg, path);
		else setByPath(state.cfg, path, Math.trunc(n));
		onChange();
	});
	return inp;
};

// Port input: digits become a number, anything else is kept as typed so the
// backend reports it.
const inputPort = (path, placeholder) => {
	const inp = el('input', { type: 'text', placeholder: placeholder ?? '', spellcheck: 'false' });
	const v = getByPath(state.cfg, path);
	inp.value = v === null || v === undefined ? '' : String(v);
	inp.addEventListener('input', () => {
		const raw = inp.value.trim();
		if (raw === '') deleteByPath(state.cfg, path);
		else if (/^\d+$/.test(raw)) setByPath(state.cfg, path, Number(raw));
		else setByPath(state.cfg, path, raw);
		onChange();
	});
	return inp;
};

// Font size: a number (px) or a CSS size string.
const inputSize = () => {
	const path = ['size'];
	const inp = el('input', { type: 'text', placeholder: String(DEFAULTS.size), spellcheck: 'false' });
	const v = state.cfg.size ?? state.cfg.fontSize;
	inp.value = v === null || v === undefined ? '' : String(v);
	inp.addEventListener('input', () => {
		// `fontSize` is an old alias of `size`; keep one key.
		delete state.cfg.fontSize;
		const raw = inp.value.trim();
		if (raw === '') deleteByPath(state.cfg, path);
		else if (/^\d+$/.test(raw)) setByPath(state.cfg, path, Number(raw));
		else setByPath(state.cfg, path, raw);
		onChange();
	});
	return inp;
};

const inputCheckbox = (path, defaultValue) => {
	const inp = el('input', { type: 'checkbox' });
	const v = getByPath(state.cfg, path);
	inp.checked = v === undefined || v === null ? Boolean(defaultValue) : Boolean(v);
	inp.addEventListener('change', () => {
		setByPath(state.cfg, path, inp.checked);
		onChange();
	});
	return inp;
};

const inputLocaleSelect = () => {
	const sel = el('select');
	const raw = state.cfg.locale;
	const cur = raw === undefined || raw === null || raw === '' ? DEFAULTS.locale : String(raw);
	if (!CDATE_LOCALES.includes(cur)) {
		sel.appendChild(el('option', { value: cur, text: `${cur} (custom)` }));
	}
	for (const loc of CDATE_LOCALES) {
		sel.appendChild(el('option', { value: loc, text: loc }));
	}
	sel.value = cur;
	sel.addEventListener('change', () => {
		state.cfg.locale = sel.value;
		onChange();
	});
	return sel;
};

const inputNullableText = (path, placeholder) => {
	const sel = el('select', null, [
		el('option', { value: 'null', text: 'null' }),
		el('option', { value: 'text', text: 'string' }),
	]);
	const inp = el('input', { type: 'text', placeholder: placeholder ?? '', spellcheck: 'false' });
	const v = getByPath(state.cfg, path);
	const isNull = v === null || v === undefined;
	sel.value = isNull ? 'null' : 'text';
	inp.value = isNull ? '' : String(v);
	inp.disabled = isNull;
	const apply = () => {
		inp.disabled = sel.value === 'null';
		if (sel.value === 'null') {
			if (getByPath(state.cfg, path) !== undefined) setByPath(state.cfg, path, null);
		} else {
			setByPath(state.cfg, path, inp.value);
		}
		onChange();
	};
	sel.addEventListener('change', apply);
	inp.addEventListener('input', apply);
	return el('div', { class: 'inline' }, [sel, inp]);
};

const inputArgs = (path, placeholder) => {
	const inp = el('input', { type: 'text', placeholder: placeholder ?? '', spellcheck: 'false' });
	const v = getByPath(state.cfg, path);
	inp.value = Array.isArray(v) ? v.join(',') : (v ?? '');
	inp.addEventListener('input', () => {
		const args = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
		if (args.length === 0) deleteByPath(state.cfg, path);
		else setByPath(state.cfg, path, args);
		onChange();
	});
	return inp;
};

// --- layout -----------------------------------------------------------------

const linkEl = (href, text) => el('a', {
	class: 'cfg-link',
	href,
	text,
	onclick: (e) => {
		e.preventDefault();
		openUrl(href).catch(() => {});
	},
});

const mkField = (labelKey, inputEl, opts) => {
	const tip = TIPS[labelKey];
	const kEl = el('span', { class: 'k' }, [
		labelKey,
		opts?.link ? linkEl(opts.link.href, opts.link.text) : null,
	]);
	const lab = el('label', tip ? { title: tip } : null, [kEl]);
	return el('div', { class: 'field' }, [lab, inputEl]);
};

const row = (cols, children) => el('div', { class: `row ${cols}` }, children);

const sectHead = (title, tip, extra) => el('div', { class: 'st' }, [
	el('div', { class: 'inline' }, [el('h3', { text: title, title: tip ?? null }), extra ?? null]),
]);

const renderClocks = () => {
	const clocks = state.cfg.clocks;
	const rows = clocks.map((rowObj, idx) => {
		const basePath = ['clocks', idx];
		const countdownOn = Boolean(state.countdownByIndex[idx]);
		const cdToggle = el('input', { type: 'checkbox' });
		cdToggle.checked = countdownOn;
		cdToggle.addEventListener('change', () => {
			state.countdownByIndex[idx] = cdToggle.checked;
			const r = state.cfg.clocks[idx];
			if (!cdToggle.checked) {
				delete r.countdown;
				delete r.target;
			} else {
				if (!hasOwn(r, 'countdown')) r.countdown = null;
				if (!hasOwn(r, 'target')) r.target = null;
			}
			render();
		});
		const delBtn = clocks.length <= 1 ? null : el('button', {
			type: 'button',
			class: 'smallbtn danger',
			text: 'remove',
			onclick: () => {
				state.cfg.clocks.splice(idx, 1);
				const next = {};
				for (const [k, v] of Object.entries(state.countdownByIndex)) {
					const n = Number(k);
					if (n < idx) next[n] = v;
					else if (n > idx) next[n - 1] = v;
				}
				state.countdownByIndex = next;
				render();
			},
		});
		return el('div', { class: 'sect' }, [
			el('div', { class: 'st clockhd' }, [
				el('h3', { text: `Clock ${idx + 1}`, title: TIPS.clocksRow }),
				delBtn,
			]),
			row('two', [
				mkField('name', inputText(basePath.concat(['name']), 'UTC')),
				mkField('timezone', inputText(basePath.concat(['timezone']), 'UTC'), { link: { href: LINKS.tz, text: 'tz database list' } }),
			]),
			el('div', { class: 'inline' }, [
				el('label', { class: 'hint', title: TIPS.countdownClockToggle }, [cdToggle, ' this clock is a countdown clock']),
			]),
			countdownOn ? row('two', [
				mkField('countdown', inputText(basePath.concat(['countdown']), 'Event D-%D %h:%m:%s'), { link: { href: LINKS.countdown, text: 'verbs' } }),
				mkField('target', inputText(basePath.concat(['target']), '2026-12-25')),
			]) : null,
		]);
	});
	const addBtn = el('button', {
		type: 'button',
		class: 'smallbtn',
		text: '+ clock',
		onclick: () => {
			state.cfg.clocks.push({ name: 'New', timezone: 'UTC' });
			render();
		},
	});
	return el('div', { class: 'sect' }, [
		sectHead('Clocks'),
		...rows,
		el('div', { class: 'inline' }, [addBtn]),
	]);
};

const renderBasics = () => el('div', { class: 'sect' }, [
	sectHead('Display'),
	row('two', [
		mkField('font', inputText(['font'], DEFAULTS.font)),
		mkField('size', inputSize()),
	]),
	row('two', [
		mkField('color', inputText(['color'], DEFAULTS.color)),
		mkField('margin', inputText(['margin'], DEFAULTS.margin)),
	]),
	row('two', [
		mkField('format', inputText(['format'], DEFAULTS.format), { link: { href: LINKS.format, text: 'verbs' } }),
		mkField('format2', inputNullableText(['format2'], 'YYYY-MM-DD HH:mm:ss')),
	]),
	row('three', [
		mkField('locale', inputLocaleSelect()),
		mkField('timerIcon', inputText(['timerIcon'], DEFAULTS.timerIcon)),
		mkField('epochClockName', inputText(['epochClockName'], DEFAULTS.epochClockName)),
	]),
	row('three', [
		mkField('maxTimerClockNumber', inputInt(['maxTimerClockNumber'], String(DEFAULTS.maxTimerClockNumber), 0)),
		mkField('convtz', inputText(['convtz'], ''), { link: { href: LINKS.tz, text: 'tz list' } }),
		mkField('usetz', inputCheckbox(['usetz'], DEFAULTS.usetz)),
	]),
	row('three', [
		mkField('forefront', inputCheckbox(['forefront'], DEFAULTS.forefront)),
		mkField('withoutNotification', inputCheckbox(['withoutNotification'], DEFAULTS.withoutNotification)),
		mkField('disableHover', inputCheckbox(['disableHover'], DEFAULTS.disableHover)),
	]),
]);

const renderClipboard = () => {
	const d = DEFAULTS.clipboard;
	const enabled = el('input', { type: 'checkbox' });
	enabled.checked = !getByPath(state.cfg, ['clipboard', 'disabled']);
	enabled.addEventListener('change', () => {
		setByPath(state.cfg, ['clipboard', 'disabled'], !enabled.checked);
		render();
	});
	const head = sectHead('Clipboard History', TIPS.clipboard, el('label', { class: 'hint', title: TIPS.clipboardEnable }, [enabled]));
	if (!enabled.checked) {
		return el('div', { class: 'sect' }, [head]);
	}
	return el('div', { class: 'sect' }, [
		head,
		row('three', [
			mkField('maxClipNumber', inputInt(['clipboard', 'maxClipNumber'], String(d.maxClipNumber), 1)),
			mkField('windowWidth', inputInt(['clipboard', 'windowWidth'], String(d.windowWidth), 200)),
			mkField('windowHeight', inputInt(['clipboard', 'windowHeight'], String(d.windowHeight), 200)),
		]),
		row('one', [
			mkField('closeOnCopy', inputCheckbox(['clipboard', 'closeOnCopy'], d.closeOnCopy)),
		]),
	]);
};

const renderWeb = () => {
	const hasWeb = isPlainObject(state.cfg.web);
	const toggle = el('input', { type: 'checkbox' });
	toggle.checked = hasWeb;
	toggle.addEventListener('change', () => {
		if (toggle.checked) {
			state.cfg.web = state.stashedWeb ?? deepClone(WEB_TEMPLATE);
			state.stashedWeb = null;
		} else {
			state.stashedWeb = state.cfg.web;
			delete state.cfg.web;
		}
		render();
	});
	const head = sectHead('Web', TIPS.web, el('label', { class: 'hint', title: TIPS.webEnable }, [toggle]));
	if (!hasWeb) {
		return el('div', { class: 'sect' }, [head]);
	}
	const w = WEB_TEMPLATE;
	return el('div', { class: 'sect' }, [
		head,
		row('two', [
			mkField('root', inputText(['web', 'root'], '/path/to/your/webroot')),
			mkField('port', inputPort(['web', 'port'], String(w.port))),
		]),
		row('three', [
			mkField('openBrowserAtStart', inputCheckbox(['web', 'openBrowserAtStart'], w.openBrowserAtStart)),
			mkField('dump', inputCheckbox(['web', 'dump'], w.dump)),
			mkField('slow', inputCheckbox(['web', 'slow'], w.slow)),
		]),
		row('two', [
			mkField('status', inputCheckbox(['web', 'status'], w.status)),
			mkField('assets.port', inputPort(['web', 'assets', 'port'], String(w.assets.port))),
		]),
		el('div', { class: 'sect' }, [
			sectHead('content.markdown', TIPS.contentMarkdown),
			row('three', [
				mkField('allowRawHTML', inputCheckbox(['web', 'content', 'markdown', 'allowRawHTML'], w.content.markdown.allowRawHTML)),
				mkField('openExternalLinkInNewTab', inputCheckbox(['web', 'content', 'markdown', 'openExternalLinkInNewTab'], w.content.markdown.openExternalLinkInNewTab)),
				mkField('enablePreviewApi', inputCheckbox(['web', 'content', 'markdown', 'enablePreviewApi'], w.content.markdown.enablePreviewApi)),
			]),
		]),
		el('div', { class: 'sect' }, [
			sectHead('editor', TIPS.editor),
			row('two', [
				mkField('reposDir', inputNullableText(['web', 'editor', 'reposDir'], '/path/to/repos')),
				mkField('includeHost', inputCheckbox(['web', 'editor', 'includeHost'], w.editor.includeHost)),
			]),
			row('two', [
				mkField('command', inputText(['web', 'editor', 'command'], w.editor.command)),
				mkField('args', inputArgs(['web', 'editor', 'args'], '-g,{file}:{line}')),
			]),
		]),
	]);
};

// --- state ------------------------------------------------------------------

const normalizeLoaded = (raw) => {
	const cfg = isPlainObject(raw) ? raw : {};
	if (!Array.isArray(cfg.clocks) || cfg.clocks.length === 0) {
		cfg.clocks = [{ name: 'UTC', timezone: 'UTC' }];
	}
	cfg.clocks = cfg.clocks.map((c) => (isPlainObject(c) ? c : {}));
	const cd = {};
	cfg.clocks.forEach((c, i) => {
		cd[i] = hasOwn(c, 'countdown') || hasOwn(c, 'target');
	});
	state.countdownByIndex = cd;
	return cfg;
};

const orderTopLevelKeys = (obj) => {
	const out = {};
	for (const k of TOP_LEVEL_KEY_ORDER) {
		if (hasOwn(obj, k)) out[k] = obj[k];
	}
	for (const k of Object.keys(obj)) {
		if (!hasOwn(out, k)) out[k] = obj[k];
	}
	return out;
};

// The object to write: drops countdown fields of non-countdown clocks.
const buildConfigForSave = () => {
	const c = deepClone(state.cfg);
	c.clocks.forEach((r, i) => {
		if (!state.countdownByIndex[i]) {
			delete r.countdown;
			delete r.target;
		}
	});
	return orderTopLevelKeys(c);
};

const isDirty = () => JSON.stringify(buildConfigForSave()) !== state.savedJson;

const updateDirtyState = () => {
	const dirty = isDirty();
	document.documentElement.classList.toggle('config-editor-dirty', dirty);
	if (dirty) setStatus('');
};

const setStatus = (text, kind) => {
	const s = document.getElementById('cfg-status');
	if (!s) return;
	s.textContent = text;
	s.className = `cfg-status${kind ? ` ${kind}` : ''}`;
};

let formRoot = null;

const render = () => {
	const scrollTop = formRoot.scrollTop;
	formRoot.innerHTML = '';
	formRoot.appendChild(renderClocks());
	formRoot.appendChild(renderBasics());
	formRoot.appendChild(renderClipboard());
	formRoot.appendChild(renderWeb());
	formRoot.scrollTop = scrollTop;
	updateDirtyState();
};

const save = async () => {
	const config = buildConfigForSave();
	try {
		await invoke('config_editor_save', { config });
	} catch (error) {
		setStatus(`Not saved: ${error}`, 'error');
		return false;
	}
	state.savedJson = JSON.stringify(config);
	updateDirtyState();
	setStatus('Saved. Restart mclocks to apply the changes.', 'ok');
	return true;
};

const loadIntoForm = async () => {
	const raw = await invoke('config_editor_load');
	state.cfg = normalizeLoaded(raw);
	state.stashedWeb = null;
	state.savedJson = JSON.stringify(buildConfigForSave());
	render();
};

// --- entry ------------------------------------------------------------------

export async function configEditorEntry(mainElement) {
	mainElement.innerHTML = '';
	mainElement.classList.add('cfg-root');
	mainElement.appendChild(el('div', { class: 'cfg-shell' }, [
		el('div', { class: 'cfg-form', id: 'cfg-form' }),
		el('footer', { class: 'cfg-footer' }, [
			el('p', { class: 'cfg-note' }, [
				'Saving rewrites config.json: comments in it are not kept, and the previous file is saved as config.json.bak.',
			]),
			el('div', { class: 'cfg-status', id: 'cfg-status', role: 'status' }),
			el('div', { class: 'cfg-actions' }, [
				el('button', { type: 'button', class: 'smallbtn', id: 'cfg-open-file', text: 'Open config.json' }),
				el('span', { class: 'cfg-spacer' }),
				el('button', { type: 'button', class: 'btn', id: 'cfg-close', text: 'Close' }),
				el('button', { type: 'button', class: 'btn', id: 'cfg-save', text: 'Save' }),
				el('button', { type: 'button', class: 'btn primary', id: 'cfg-save-restart', text: 'Save and restart' }),
			]),
		]),
	]));
	formRoot = document.getElementById('cfg-form');

	const win = getCurrentWindow();

	document.getElementById('cfg-save').addEventListener('click', () => {
		save();
	});
	document.getElementById('cfg-save-restart').addEventListener('click', async () => {
		if (await save()) {
			await invoke('config_editor_restart');
		}
	});
	document.getElementById('cfg-close').addEventListener('click', () => {
		win.close();
	});
	document.getElementById('cfg-open-file').addEventListener('click', async () => {
		try {
			await openPath(await invoke('get_config_path'));
		} catch (error) {
			setStatus(`Failed to open config.json: ${error}`, 'error');
		}
	});

	await win.onCloseRequested(async (event) => {
		if (!isDirty()) return;
		const discard = await ask('Discard unsaved changes?', { title: 'mclocks config', kind: 'warning' });
		if (!discard) event.preventDefault();
	});

	try {
		await loadIntoForm();
	} catch (error) {
		formRoot.textContent = '';
		setStatus(`Failed to load config.json: ${error}. Fix it in your editor with "Open config.json".`, 'error');
		for (const id of ['cfg-save', 'cfg-save-restart']) {
			document.getElementById(id).disabled = true;
		}
	}
}
