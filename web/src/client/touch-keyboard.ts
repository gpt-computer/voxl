import type { App } from './app';
import { el } from './app';
import { fieldAt, inputMode, keyboardShift } from './field';
import type { Field, Focus } from './field';
import type { setupKeyboard } from './keyboard';

/** Embedded: how much of the desktop below the field to show above the key row (CSS px).
 * A phone on its side has no room for any. */
const BELOW_FIELD = 40;

export function setupTouchKeyboard(
	app: App,
	keys: ReturnType<typeof setupKeyboard>
) {
	const { kbd, surface, tools, desk } = app;
	const row = el('touch-keys');
	const copy = el('copy-btn');
	const toggle = el('kb-btn');
	const viewport = window.visualViewport;
	const params = new URLSearchParams(location.search);
	const jwt = params.get('jwt');
	const mode = params.get('tapKeyboard');
	let stream: EventSource | undefined;
	let state: Focus | null = null;
	let anchor = 0.5;
	let shift = 0;
	// Only a tap, never focus from an unrelated script, may open the keyboard.
	let waiting = 0;
	let copyTimer = 0;
	let keyboardUp = false;

	function layout(field = state?.pageFocused ? state.focus : null) {
		if (row.hidden) return;
		const top = viewport?.offsetTop ?? 0;
		const bottom = top + (viewport?.height ?? innerHeight) - row.offsetHeight;
		row.style.top = `${bottom}px`;
		const box = surface.getBoundingClientRect();
		const r = field?.rect;
		const scale = box.height / (state?.screen?.h || desk.h);
		// The field or, without a focus report, the most recent tap.
		const y = box.top - shift + (r ? r.y * scale : anchor * box.height);
		const height = r ? r.h * scale : 0;
		if (app.inIframe && !app.isMac) {
			// A frame can't see the keyboard, but the browser scrolls the embedding page
			// to the focused element as it opens (Safari on iPhone doesn't). Bring the
			// field down to the key row, with some of the desktop below it, and put kbd
			// over both.
			const rest = box.top - shift + box.height - y - height;
			const room = bottom - top - height;
			const below =
				screen.width > screen.height
					? 0
					: Math.max(0, Math.min(BELOW_FIELD, rest, room));
			shift = bottom - below - height - y;
			kbd.style.top = `${y + shift}px`;
			kbd.style.height = `${height + below + row.offsetHeight}px`;
		} else if (box.height > bottom - top)
			// Too tall to show whole: keep the field above the controls.
			shift = keyboardShift(top, bottom, y, height);
		else shift = keyboardShift(top, bottom, box.top - shift, box.height);
		surface.style.top = `${shift}px`;
	}

	function open(field?: Field | null) {
		if (app.readOnly || !desk.w || document.hidden) return;
		kbd.inputMode = inputMode(field);
		kbd.enterKeyHint =
			field?.enterKeyHint || (field?.type === 'search' ? 'search' : '');
		row.hidden = false;
		tools.hidden = true;
		// Before focusing: focus is what makes the browser scroll to kbd.
		layout(field);
		if (!keys.focusSoft()) close();
	}
	function cancelTap() {
		clearTimeout(waiting);
		waiting = 0;
	}
	function close() {
		cancelTap();
		keyboardUp = false;
		row.hidden = true;
		tools.hidden = false;
		shift = 0;
		surface.style.top = '';
		keys.blurSoft();
	}
	function resize() {
		if (row.hidden) return;
		const up =
			!!viewport && innerHeight - viewport.height * viewport.scale > 120;
		// Android Back hides the keyboard without blurring its textarea.
		if (keyboardUp && !up) return close();
		keyboardUp = up;
		layout();
	}
	viewport?.addEventListener('resize', resize);
	viewport?.addEventListener('scroll', () => layout());
	window.addEventListener('resize', () => layout());
	kbd.addEventListener('blur', () => {
		if (!row.hidden) close();
	});
	toggle.addEventListener('click', () => open(state?.focus));
	row.addEventListener('pointerdown', (e) => e.preventDefault());
	row.addEventListener('click', (e) => {
		const key = (e.target as Element).closest('button')?.dataset.key;
		if (!key) return;
		if (key === 'Hide') close();
		else keys.shortcut(key);
	});
	function withdraw() {
		clearTimeout(copyTimer);
		copy.hidden = true;
	}
	copy.addEventListener('click', () => {
		keys.shortcut('Copy');
		withdraw();
	});

	function report(next: Focus) {
		const previous = state?.focus;
		state = next;
		if (!waiting && row.hidden) return;
		if (next.pageFocused && next.focus) {
			cancelTap();
			if (previous?.targetId !== next.focus.targetId) keys.resetText();
			open(next.focus);
		} else if (previous && !waiting) close();
	}
	function update() {
		if (app.readOnly || !desk.w || document.hidden) {
			stream?.close();
			stream = undefined;
			state = null;
			withdraw();
			close();
			return;
		}
		if (
			stream ||
			!jwt ||
			params.get('focusSignal') === 'off' ||
			!/^\/browser\/live\/?$/.test(location.pathname)
		)
			return;
		stream = new EventSource(
			`/browser/kernel/live-view/focus?jwt=${encodeURIComponent(jwt)}`
		);
		stream.addEventListener('message', (e) => {
			if (stream === e.target) report(JSON.parse(e.data));
		});
		stream.addEventListener('error', () => {
			state = null;
		});
	}
	document.addEventListener('visibilitychange', update);
	return {
		update,
		begin: cancelTap,
		tap(x: number, y: number) {
			if (app.readOnly || !desk.w) return;
			withdraw();
			keys.resetText();
			anchor = y / desk.h;
			if (mode === 'off') return;
			const hit = state && fieldAt(state, desk, x, y);
			// Focus inside the tap for browsers that require user activation. The
			// subsequent report also covers indirect focus (e.g. tapping a label).
			if (hit || mode === 'always') open(hit);
			if (!stream || mode === 'always') return;
			waiting = window.setTimeout(() => {
				waiting = 0;
				if (state && !(state.pageFocused && state.focus)) close();
			}, 1000);
		},
		selection() {
			if (app.readOnly || !desk.w) return;
			clearTimeout(copyTimer);
			copy.hidden = false;
			copyTimer = window.setTimeout(withdraw, 10000);
		},
	};
}
