<!--
	The pure grid of user-arranged dashboards: cards on a snapped grid that a
	person drags, resizes and pins, and that close their gaps. It owns placement
	and nothing else; the card bodies are the app's own components and load
	their own data.

	Placement (`place`) and content (`content`) are separate stores. The engine
	rewrites the first; a move, a resize or a save never writes the second, so a
	card's `config` object keeps its identity and no card re-renders or refetches
	while another is dragged. Every frame of a gesture resolves from the layout
	captured at pointer-down, never from the live one.
-->
<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { cn } from '#lib/utils.js';
	import Grip from '#lib/icons/dots-six-vertical.svelte';
	import Pin from '#lib/icons/push-pin.svelte';
	import X from '#lib/icons/x.svelte';
	import { Button } from '../button/index.js';
	import CardBody from './dashboard-card-body.svelte';
	import {
		clampSize,
		compact,
		correctBounds,
		getLayoutItem,
		resolveMove,
		resolveResize,
		type Layout
	} from './layout.js';
	import type { DashboardCard, DashboardConstraints, DashboardItem } from './types.js';

	let {
		items,
		components,
		phoneHeights = {},
		constraints = {},
		titles = {},
		cols = 24,
		rowHeight = 32,
		gap = 8,
		editing = false,
		onchange,
		onremove,
		onpin,
		ongesture,
		class: className
	}: {
		items: DashboardItem[];
		/** Component key to the Svelte component that renders that card's body. */
		components: Record<string, DashboardCard>;
		/** Total card heights in pixels by component key on phones. Other cards fit their content. */
		phoneHeights?: Record<string, number>;
		constraints?: DashboardConstraints;
		/** Component key to the title shown in the card's header strip. */
		titles?: Record<string, string>;
		cols?: number;
		/** Pixels per row; a cell is this tall plus `gap`. */
		rowHeight?: number;
		gap?: number;
		editing?: boolean;
		/** Once per committed gesture (a drop or a keyboard step), never per frame. */
		onchange?: (items: DashboardItem[]) => void;
		onremove?: (id: string) => void;
		onpin?: (id: string) => void;
		/** True while a pointer drag or resize is armed, so a caller can pause polling. */
		ongesture?: (active: boolean) => void;
		class?: string;
	} = $props();

	const PHONE = 768;
	const HOLD_MS = 250;
	const KEY_IDLE_MS = 400;
	const SLOP = 10;
	const EDGE = 64;
	/** Rows of room a gesture keeps below the bottom card: the grid's height changes in steps of this, never per frame (a height change relayouts the whole page). */
	const HEADROOM = 16;
	const uid = $props.id();

	type Place = { x: number; y: number; w: number; h: number; pinned: boolean };
	type Entry = { component: string; config: Record<string, unknown> };
	type Drag = { id: string; x: number; y: number; w: number; h: number };
	type Gesture = {
		id: string;
		mode: 'move' | 'resize';
		pid: number;
		touch: boolean;
		armed: boolean;
		timer: ReturnType<typeof setTimeout> | undefined;
		raf: number;
		ev: PointerEvent | undefined;
		base: Layout;
		sx: number;
		sy: number;
		rx: number;
		ry: number;
		ox: number;
		oy: number;
		ow: number;
		oh: number;
		minW: number;
		maxW: number;
		minH: number;
		maxH: number;
		key: string;
		startKey: string;
		scroller: HTMLElement | null;
		/** Grid and scroller edges at pointer-down, with the scroll offsets they were read at: a frame adds the scroll since, and reads no layout. */
		rl: number;
		rt: number;
		wx: number;
		wy: number;
		st: number;
		et: number;
		eb: number;
	};

	/** id -> cell. The engine rewrites it in place. */
	const place: Record<string, Place> = $state({});
	/** id -> what to render. Written only when a card is added, removed or its own config changes. */
	let content = $state.raw<Record<string, Entry>>({});
	/** DOM order: reading order (y, then x) after every committed gesture, never mid-gesture. */
	let ids = $state.raw<string[]>([]);
	/** id -> what the card's body put in its header strip. */
	let strips = $state<Record<string, Snippet | undefined>>({});
	let drag = $state<Drag | null>(null);
	let holdRows = $state(0);
	let width = $state(0);
	let status = $state('');
	let root: HTMLElement | undefined;
	let g: Gesture | null = null;
	/** A keyboard step waiting for its keys to go idle before it is saved. */
	let keyTimer: ReturnType<typeof setTimeout> | undefined;

	const narrow = $derived(width > 0 && width < PHONE);
	const canEdit = $derived(editing && !narrow);
	const colW = $derived(Math.max(1, (width - gap * (cols - 1)) / cols));
	const pitchX = $derived(colW + gap);
	const pitchY = $derived(rowHeight + gap);
	const contentRows = $derived.by(() => {
		let max = 0;
		for (const id of ids) {
			const p = place[id];
			if (p) max = Math.max(max, p.y + p.h);
		}
		return max;
	});
	const rows = $derived(Math.max(contentRows, holdRows));
	const totalPx = $derived(Math.max(0, rows * pitchY - gap));

	function box(id: string) {
		const p = place[id]!;
		return {
			x: p.x * pitchX,
			y: p.y * pitchY,
			w: p.w * colW + (p.w - 1) * gap,
			h: p.h * pitchY - gap
		};
	}

	const titleOf = (id: string) => {
		const key = content[id]?.component ?? '';
		return titles[key] ?? key;
	};

	function sameJson(a: unknown, b: unknown): boolean {
		if (Object.is(a, b)) return true;
		if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
		if (Array.isArray(a) !== Array.isArray(b)) return false;
		const ka = Object.keys(a);
		if (ka.length !== Object.keys(b).length) return false;
		return ka.every((k) =>
			sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
		);
	}

	function layoutOf(list: { id: string; component: string; x: number; y: number; w: number; h: number; pinned: boolean }[]): Layout {
		return list.map((it) => {
			const c = constraints[it.component];
			return {
				i: it.id,
				x: it.x,
				y: it.y,
				w: it.w,
				h: it.h,
				minW: c?.min?.w,
				minH: c?.min?.h,
				maxW: c?.max?.w,
				maxH: c?.max?.h,
				static: it.pinned
			};
		});
	}

	const currentLayout = (): Layout =>
		layoutOf(ids.map((id) => ({ id, component: content[id]!.component, ...place[id]! })));

	function applyLayout(layout: Layout) {
		for (const l of layout) {
			const p = place[l.i];
			if (!p) continue;
			if (p.x !== l.x) p.x = l.x;
			if (p.y !== l.y) p.y = l.y;
			if (p.w !== l.w) p.w = l.w;
			if (p.h !== l.h) p.h = l.h;
		}
	}

	/** Take a new item list: keep every card whose component and config are unchanged, as it was. */
	function reconcile(incoming: DashboardItem[]) {
		const next: Record<string, Entry> = {};
		let replaced = false;
		const seen: string[] = [];
		const unique: DashboardItem[] = [];
		for (const it of incoming) {
			if (next[it.id]) continue;
			seen.push(it.id);
			unique.push(it);
			const prev = content[it.id];
			if (prev && prev.component === it.component && sameJson(prev.config, it.config)) {
				next[it.id] = prev;
			} else {
				next[it.id] = { component: it.component, config: it.config };
				replaced = true;
			}
		}
		const kept = ids.filter((id) => next[id]);
		const added = seen.filter((id) => !content[id]);
		if (replaced || added.length || kept.length !== ids.length) {
			content = next;
			ids = [...kept, ...added];
		}
		const layout = compact(correctBounds(layoutOf(unique), cols));
		for (const id of Object.keys(place)) if (!next[id]) delete place[id];
		for (const l of layout) {
			const it = unique.find((u) => u.id === l.i)!;
			const p = place[l.i];
			if (!p) place[l.i] = { x: l.x, y: l.y, w: l.w, h: l.h, pinned: it.pinned };
			else {
				if (p.pinned !== it.pinned) p.pinned = it.pinned;
				applyLayout([l]);
			}
		}
	}

	$effect(() => {
		const incoming = items;
		// Constraints and columns change what a layout means, so they re-run it too.
		void constraints;
		void cols;
		untrack(() => {
			if (g?.armed || keyTimer) return;
			reconcile(incoming);
			settle();
		});
	});

	const snapshot = (): DashboardItem[] =>
		ids.map((id) => ({ id, component: content[id]!.component, config: content[id]!.config, ...place[id]! }));

	/**
	 * Put the cards in reading order in the DOM so Tab follows what the eye does. The keyed
	 * block moves existing nodes only (nothing re-renders or refetches); a moved node can lose
	 * focus, so the focused card gets it back.
	 */
	function settle() {
		const order = [...ids].sort((a, b) => {
			const p = place[a];
			const q = place[b];
			return p && q ? p.y - q.y || p.x - q.x : 0;
		});
		if (order.every((id, i) => id === ids[i])) return;
		const held = document.activeElement;
		ids = order;
		if (held instanceof HTMLElement && root?.contains(held)) {
			void tick().then(() => {
				if (held.isConnected && document.activeElement !== held) held.focus({ preventScroll: true });
			});
		}
	}

	// --- announcements -------------------------------------------------------
	let flip = false;
	function say(text: string) {
		flip = !flip;
		status = flip ? text : `${text} `;
	}
	const where = (id: string) => `column ${place[id]!.x + 1}, row ${place[id]!.y + 1}`;

	// --- pointer gestures ----------------------------------------------------
	function scrollParent(el: HTMLElement): HTMLElement | null {
		for (let n = el.parentElement; n; n = n.parentElement) {
			const oy = getComputedStyle(n).overflowY;
			if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
		}
		return null;
	}

	function down(e: PointerEvent) {
		if (!canEdit || g || (e.pointerType === 'mouse' && e.button !== 0)) return;
		flushKeys();
		const t = e.target as Element;
		const handle = t.closest<HTMLElement>('[data-handle]');
		const card = t.closest<HTMLElement>('[data-id]');
		if (!handle || !card || t.closest('button, a')) return;
		const id = card.dataset.id!;
		const p = place[id];
		const mode = handle.dataset.handle as 'move' | 'resize';
		if (!p || p.pinned) return;
		const base = currentLayout();
		const item = getLayoutItem(base, id)!;
		const lo = clampSize(item, 1, 1, cols);
		const hi = clampSize(item, 1e6, 1e6, cols);
		const rect = root!.getBoundingClientRect();
		const b = box(id);
		const scroller = scrollParent(root!);
		const sr = scroller?.getBoundingClientRect();
		const span = (n: number, size: number) => n * size + (n - 1) * gap;
		g = {
			id,
			mode,
			pid: e.pointerId,
			touch: e.pointerType !== 'mouse',
			armed: false,
			timer: undefined,
			raf: 0,
			ev: undefined,
			base,
			sx: e.clientX,
			sy: e.clientY,
			rx: e.clientX - rect.left,
			ry: e.clientY - rect.top,
			ox: b.x,
			oy: b.y,
			ow: b.w,
			oh: b.h,
			minW: span(lo.w, colW),
			maxW: span(hi.w, colW),
			minH: lo.h * pitchY - gap,
			maxH: hi.h * pitchY - gap,
			key: `${p.x},${p.y},${p.w},${p.h}`,
			startKey: `${p.x},${p.y},${p.w},${p.h}`,
			scroller,
			rl: rect.left,
			rt: rect.top,
			wx: window.scrollX,
			wy: window.scrollY,
			st: scroller?.scrollTop ?? 0,
			et: sr ? sr.top : 0,
			eb: sr ? sr.bottom : window.innerHeight
		};
		handle.setPointerCapture(e.pointerId);
		if (g.touch) g.timer = setTimeout(arm, HOLD_MS);
		else {
			e.preventDefault();
			card.focus({ preventScroll: true });
			arm();
		}
	}

	function arm() {
		if (!g) return;
		g.armed = true;
		g.timer = undefined;
		holdRows = contentRows + HEADROOM;
		ongesture?.(true);
		drag = { id: g.id, x: g.ox, y: g.oy, w: g.ow, h: g.oh };
		window.addEventListener('keydown', escape, true);
		window.addEventListener('touchmove', blockScroll, { passive: false });
		say(`Picked up ${titleOf(g.id)}`);
		if (navigator.vibrate && g.touch) navigator.vibrate(10);
	}

	const blockScroll = (e: TouchEvent) => {
		if (g?.armed && e.cancelable) e.preventDefault();
	};

	function escape(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !g?.armed) return;
		e.preventDefault();
		e.stopPropagation();
		finish(false);
	}

	function move(e: PointerEvent) {
		if (!g || e.pointerId !== g.pid) return;
		if (!g.armed) {
			if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > SLOP) end();
			return;
		}
		g.ev = e;
		if (!g.raf) g.raf = requestAnimationFrame(frame);
	}

	/** Grow the held height in whole steps once the cards reach its edge. */
	function grow() {
		if (contentRows >= holdRows) holdRows = contentRows + HEADROOM;
	}

	function frame() {
		if (!g) return;
		g.raf = 0;
		if (!g.armed || !g.ev || !drag) return;
		const e = g.ev;
		const s = g.scroller;
		const edgeTop = g.et - (s ? window.scrollY - g.wy : 0);
		const edgeBottom = g.eb - (s ? window.scrollY - g.wy : 0);
		let dy = 0;
		if (e.clientY < edgeTop + EDGE) dy = -Math.ceil(((edgeTop + EDGE - e.clientY) / EDGE) * 20);
		else if (e.clientY > edgeBottom - EDGE) dy = Math.ceil(((e.clientY - (edgeBottom - EDGE)) / EDGE) * 20);
		if (dy) {
			const before = s ? s.scrollTop : window.scrollY;
			if (s) s.scrollTop += dy;
			else window.scrollBy(0, dy);
			if ((s ? s.scrollTop : window.scrollY) !== before) g.raf = requestAnimationFrame(frame);
		}
		const left = g.rl - (window.scrollX - g.wx);
		const top = g.rt - (window.scrollY - g.wy) - (s ? s.scrollTop - g.st : 0);
		const dx = e.clientX - left - g.rx;
		const dyy = e.clientY - top - g.ry;
		let key: string;
		if (g.mode === 'move') {
			drag.x = Math.min(Math.max(0, g.ox + dx), Math.max(0, width - g.ow));
			drag.y = Math.max(0, g.oy + dyy);
			const cx = Math.round(drag.x / pitchX);
			const cy = Math.round(drag.y / pitchY);
			key = `m${cx},${cy}`;
			if (key !== g.key) {
				g.key = key;
				applyLayout(resolveMove(g.base, g.id, cx, cy, cols));
				grow();
			}
		} else {
			drag.w = Math.min(Math.max(g.minW, g.ow + dx), g.maxW);
			drag.h = Math.min(Math.max(g.minH, g.oh + dyy), g.maxH);
			const w = Math.round((drag.w + gap) / pitchX);
			const h = Math.round((drag.h + gap) / pitchY);
			key = `r${w},${h}`;
			if (key !== g.key) {
				g.key = key;
				applyLayout(resolveResize(g.base, g.id, w, h, cols));
				grow();
			}
		}
	}

	function end() {
		if (!g) return;
		if (g.timer) clearTimeout(g.timer);
		if (g.raf) cancelAnimationFrame(g.raf);
		window.removeEventListener('keydown', escape, true);
		window.removeEventListener('touchmove', blockScroll);
		const was = g.armed;
		g = null;
		drag = null;
		holdRows = 0;
		if (was) ongesture?.(false);
	}

	function finish(commit: boolean) {
		if (!g) return;
		const { id, base, mode } = g;
		const armed = g.armed;
		if (!armed) return end();
		if (g.raf) {
			cancelAnimationFrame(g.raf);
			g.raf = 0;
			if (commit) frame();
		}
		const title = titleOf(id);
		if (!commit) {
			applyLayout(base);
			end();
			say(`Cancelled. ${title} is back at ${where(id)}`);
			return;
		}
		const moved = base.some((l) => {
			const p = place[l.i]!;
			return p.x !== l.x || p.y !== l.y || p.w !== l.w || p.h !== l.h;
		});
		end();
		settle();
		if (!moved) return say(`Dropped ${title} where it was`);
		say(
			mode === 'move'
				? `Dropped ${title} at ${where(id)}`
				: `Resized ${title} to ${place[id]!.w} columns by ${place[id]!.h} rows`
		);
		onchange?.(snapshot());
	}

	const up = (e: PointerEvent) => {
		if (g && e.pointerId === g.pid) finish(true);
	};
	const cancel = (e: PointerEvent) => {
		if (g && e.pointerId === g.pid) finish(false);
	};

	// --- keyboard --------------------------------------------------------------
	const ARROWS: Record<string, [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1]
	};

	function key(e: KeyboardEvent) {
		const card = e.target as HTMLElement;
		const id = card.dataset?.id;
		const d = ARROWS[e.key];
		if (!canEdit || !id || !d || !place[id] || e.altKey || e.ctrlKey || e.metaKey) return;
		e.preventDefault();
		const p = place[id];
		const title = titleOf(id);
		if (p.pinned) return say(`${title} is pinned. Unpin it to move or resize it`);
		const layout = currentLayout();
		const next = e.shiftKey
			? resolveResize(layout, id, p.w + d[0], p.h + d[1], cols)
			: resolveMove(layout, id, p.x + d[0], p.y + d[1], cols);
		const changed = next.some((l) => {
			const q = place[l.i]!;
			return q.x !== l.x || q.y !== l.y || q.w !== l.w || q.h !== l.h;
		});
		if (!changed) return say(`${title} cannot go further that way`);
		applyLayout(next);
		say(
			e.shiftKey
				? `Resized ${title} to ${p.w} columns by ${p.h} rows`
				: `Moved ${title} to ${where(id)}`
		);
		if (!keyTimer) ongesture?.(true);
		clearTimeout(keyTimer);
		keyTimer = setTimeout(flushKeys, KEY_IDLE_MS);
	}

	/** The layout already changed per key; the save and the DOM reorder wait for the keys to go idle, or blur. */
	function flushKeys() {
		if (keyTimer === undefined) return;
		clearTimeout(keyTimer);
		keyTimer = undefined;
		settle();
		ongesture?.(false);
		onchange?.(snapshot());
	}

	/** A card takes the keyboard only while arranging; set here because the card is a group, not a control. */
	function focusable(el: HTMLElement) {
		if (canEdit) el.tabIndex = 0;
		else el.removeAttribute('tabindex');
	}

	function gestures(el: HTMLElement) {
		root = el;
		el.addEventListener('pointerdown', down);
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', cancel);
		el.addEventListener('keydown', key);
		el.addEventListener('focusout', flushKeys);
		return () => {
			el.removeEventListener('pointerdown', down);
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', cancel);
			el.removeEventListener('keydown', key);
			el.removeEventListener('focusout', flushKeys);
			flushKeys();
			end();
		};
	}

	// A card the person unpins mid-way, or editing turned off, leaves nothing armed.
	$effect(() => {
		if (!canEdit)
			untrack(() => {
				flushKeys();
				finish(false);
			});
	});

	const dots = $derived(
		`background-image:radial-gradient(circle at 1.5px 1.5px,color-mix(in oklch,var(--foreground) 55%,transparent) 1.5px,transparent 0);` +
			`background-size:${pitchX}px ${pitchY}px;background-position:${-gap / 2}px ${-gap / 2}px`
	);
</script>

<div
	{@attach gestures}
	bind:clientWidth={width}
	data-slot="dashboard-grid"
	data-editing={canEdit ? '' : undefined}
	data-narrow={narrow ? '' : undefined}
	class={cn('relative w-full rounded-lg', narrow && 'flex flex-col', className)}
	style={narrow ? `gap:${gap}px` : `height:${totalPx}px;${canEdit ? dots : ''}`}
>
	<p id="{uid}-help" class="sr-only">
		Arrow keys move the focused card one cell. Shift with an arrow key resizes it one cell. Drag a
		card by its header, or its corner to resize.
	</p>
	<div class="sr-only" role="status" aria-live="polite">{status}</div>

	{#if width > 0}
		{#if drag && place[drag.id]}
			{@const t = box(drag.id)}
			<div
				data-slot="dashboard-placeholder"
				class="border-primary/50 bg-primary/10 pointer-events-none absolute top-0 left-0 rounded-lg border-2 border-dashed transition-transform duration-200 ease-out motion-reduce:transition-none"
				style="transform:translate({t.x}px,{t.y}px);width:{t.w}px;height:{t.h}px"
			></div>
		{/if}
		{#each ids as id (id)}
			{@const entry = content[id]}
			{@const Body = entry ? components[entry.component] : undefined}
			{@const dragged = drag?.id === id}
			{@const b = narrow ? undefined : dragged && drag ? drag : box(id)}
			{@const phoneHeight = narrow && entry ? phoneHeights[entry.component] : undefined}
			{@const pinned = place[id]?.pinned ?? false}
			<div
				data-id={id}
				data-slot="dashboard-card"
				data-dragging={dragged ? '' : undefined}
				data-pinned={pinned ? '' : undefined}
				role="group"
				aria-label={titleOf(id)}
				aria-roledescription={canEdit ? 'movable card' : undefined}
				aria-describedby={canEdit ? `${uid}-help` : undefined}
				{@attach focusable}
				class={cn(
					'bg-surface-2 text-card-foreground border-border flex flex-col overflow-hidden rounded-lg border',
					!narrow && 'absolute top-0 left-0',
					'[transition:transform_200ms_ease-out,box-shadow_120ms_ease-out,border-color_120ms_ease-out] motion-reduce:[transition:none]',
					'data-[dragging]:z-20 data-[dragging]:[transition:none]',
					// Own compositor layers while arranging: a card moving never re-rasters the dot grid beneath it.
					// The light-up is a box-shadow on the one card hovered, focused or dragged: no filter, no layout.
					canEdit &&
						'will-change-transform hover:border-primary hover:z-10 hover:shadow-[0_0_0_2px_color-mix(in_oklab,var(--primary)_60%,transparent),0_0_20px_2px_color-mix(in_oklab,var(--primary)_32%,transparent)] focus-visible:border-primary focus-visible:z-10 focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_var(--primary),0_0_22px_3px_color-mix(in_oklab,var(--primary)_40%,transparent)]',
					canEdit &&
						'data-[dragging]:border-primary data-[dragging]:scale-[1.012] data-[dragging]:shadow-[0_0_0_2px_var(--primary),0_0_30px_6px_color-mix(in_oklab,var(--primary)_45%,transparent),0_16px_32px_-6px_color-mix(in_oklab,var(--foreground)_35%,transparent)]'
				)}
				style={b
					? `transform:translate(${b.x}px,${b.y}px);width:${b.w}px;height:${b.h}px`
					: phoneHeight === undefined ? undefined : `height:${phoneHeight}px`}
			>
				<div
					data-handle={canEdit && !pinned ? 'move' : undefined}
					class={cn(
						'border-border flex h-[34px] flex-none items-center gap-1.5 border-b px-2.5 select-none',
						canEdit && !pinned && 'cursor-grab touch-pan-y active:cursor-grabbing'
					)}
				>
					{#if canEdit}
						<Grip class="text-muted-foreground size-4 flex-none" />
					{/if}
					<h3 class="text-heading min-w-0 grow truncate text-sm font-semibold">{titleOf(id)}</h3>
					{#if strips[id]}
						<div
							data-slot="dashboard-card-strip"
							class="text-muted-foreground min-w-0 shrink-[1000] truncate text-xs whitespace-nowrap"
						>
							{@render strips[id]!()}
						</div>
					{/if}
					{#if canEdit}
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label={pinned ? `Unpin ${titleOf(id)}` : `Pin ${titleOf(id)}`}
							aria-pressed={pinned}
							onclick={() => onpin?.(id)}
						>
							<Pin class={pinned ? 'text-primary' : ''} />
						</Button>
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label="Remove {titleOf(id)}"
							onclick={() => onremove?.(id)}
						>
							<X />
						</Button>
					{/if}
				</div>
				<div class="min-h-0 flex-1 overflow-hidden p-2.5">
					{#if Body && entry}<CardBody body={Body} config={entry.config} setStrip={(c) => (strips[id] = c)} />{:else}<p class="text-muted-foreground text-xs">This card is not available in this app.</p>{/if}
				</div>
				{#if canEdit && !pinned}
					<div
						data-handle="resize"
						aria-hidden="true"
						class="absolute right-0 bottom-0 size-5 cursor-nwse-resize touch-pan-y"
					>
						<span
							class="border-muted-foreground/70 absolute right-1.5 bottom-1.5 size-2 border-r-2 border-b-2"
						></span>
					</div>
				{/if}
			</div>
		{/each}
	{/if}
</div>
