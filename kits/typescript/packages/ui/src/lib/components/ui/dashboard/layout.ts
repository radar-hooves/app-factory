/*
 * The vertical-compaction layout maths of react-grid-layout (`react-grid-layout/core`),
 * ported to TypeScript: integer cells, vertical compaction only. A parity test
 * (src/test/dashboard-layout.test.ts) checks this port against the npm package
 * on seeded random layouts, which is a dev dependency and never shipped.
 *
 * The MIT License (MIT)
 *
 * Copyright (c) 2016 Samuel Reed
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/** One placed card. `static` is a pinned card: never pushed, others flow around it. */
export interface LayoutItem {
	i: string;
	x: number;
	y: number;
	w: number;
	h: number;
	minW?: number;
	maxW?: number;
	minH?: number;
	maxH?: number;
	static?: boolean;
	/** Engine bookkeeping while one move resolves; cleared by `compact`. */
	moved?: boolean;
}

export type Layout = LayoutItem[];

const clamp = (n: number, lo: number, hi: number) => Math.max(Math.min(n, hi), lo);

export function cloneLayoutItem(l: LayoutItem): LayoutItem {
	return {
		i: l.i,
		x: l.x,
		y: l.y,
		w: l.w,
		h: l.h,
		minW: l.minW,
		maxW: l.maxW,
		minH: l.minH,
		maxH: l.maxH,
		moved: Boolean(l.moved),
		static: Boolean(l.static)
	};
}

export const cloneLayout = (layout: Layout): Layout => layout.map(cloneLayoutItem);

export const getLayoutItem = (layout: Layout, id: string): LayoutItem | undefined =>
	layout.find((l) => l.i === id);

export const getStatics = (layout: Layout): Layout => layout.filter((l) => l.static === true);

/** The lowest edge, in rows, of any card. */
export function bottom(layout: Layout): number {
	let max = 0;
	for (const l of layout) max = Math.max(max, l.y + l.h);
	return max;
}

export function collides(a: LayoutItem, b: LayoutItem): boolean {
	if (a.i === b.i) return false;
	if (a.x + a.w <= b.x) return false;
	if (a.x >= b.x + b.w) return false;
	if (a.y + a.h <= b.y) return false;
	if (a.y >= b.y + b.h) return false;
	return true;
}

export function getFirstCollision(layout: Layout, item: LayoutItem): LayoutItem | undefined {
	for (const l of layout) if (collides(l, item)) return l;
	return undefined;
}

export const getAllCollisions = (layout: Layout, item: LayoutItem): Layout =>
	layout.filter((l) => collides(l, item));

/** Row-major order, the order compaction walks. Stable. */
export const sortLayoutItems = (layout: Layout): Layout =>
	[...layout].sort((a, b) => a.y - b.y || a.x - b.x);

/**
 * Push `item` down to `moveTo` and, recursively, every later item it then overlaps.
 * Mutates `item` and those items, as the original does.
 */
function resolveCollision(
	layout: Layout,
	item: LayoutItem,
	moveTo: number,
	hasStatics: boolean
): void {
	item.y += 1;
	for (let i = layout.findIndex((o) => o.i === item.i) + 1; i < layout.length; i++) {
		const other = layout[i]!;
		if (other.static) continue;
		if (!hasStatics && other.y > item.y + item.h) break;
		if (collides(item, other)) resolveCollision(layout, other, moveTo + item.h, hasStatics);
	}
	item.y = moveTo;
}

/**
 * Compact one card upwards against `compareWith` (the pinned cards and those
 * already placed), pushing later cards in `fullLayout` down where it lands on them.
 */
export function compactItem(
	compareWith: Layout,
	l: LayoutItem,
	fullLayout: Layout,
	maxY: number = bottom(compareWith),
	hasStatics: boolean = getStatics(fullLayout).length > 0
): LayoutItem {
	l.x = Math.max(l.x, 0);
	l.y = Math.min(maxY, Math.max(l.y, 0));
	// Up until it first overlaps something (one row into the blocker, which then
	// pushes whatever it overlaps in the full layout, as the original does).
	if (l.y > 0 && !getFirstCollision(compareWith, l)) {
		let floor = 0;
		for (const o of compareWith) {
			if (o.i === l.i || o.y + o.h > l.y) continue;
			if (l.x + l.w <= o.x || l.x >= o.x + o.w) continue;
			floor = Math.max(floor, o.y + o.h);
		}
		l.y = Math.max(0, floor - 1);
	}
	let hit: LayoutItem | undefined;
	while ((hit = getFirstCollision(compareWith, l))) {
		resolveCollision(fullLayout, l, hit.y + hit.h, hasStatics);
	}
	l.y = Math.max(l.y, 0);
	return l;
}

/**
 * Vertical compaction: every non-pinned card rises to the first row it fits.
 * Returns a new layout in the input's order and, as the original does, may
 * move items of the INPUT down while it resolves collisions: pass a clone you own.
 */
export function compact(layout: Layout): Layout {
	const compareWith = getStatics(layout);
	const hasStatics = compareWith.length > 0;
	let maxY = bottom(compareWith);
	const sorted = sortLayoutItems(layout);
	const out: Layout = new Array(layout.length);
	for (const original of sorted) {
		let l = cloneLayoutItem(original);
		if (!l.static) {
			l = compactItem(compareWith, l, sorted, maxY, hasStatics);
			maxY = Math.max(maxY, l.y + l.h);
			compareWith.push(l);
		}
		out[layout.indexOf(original)] = l; // original is in layout
		l.moved = false;
	}
	return out;
}

/** Keep every card inside `cols`, and move a pinned card below whatever it overlaps. */
export function correctBounds(layout: Layout, cols: number): Layout {
	const collidesWith = getStatics(layout);
	for (const l of layout) {
		if (l.x + l.w > cols) l.x = cols - l.w;
		if (l.x < 0) {
			l.x = 0;
			l.w = cols;
		}
		if (!l.static) collidesWith.push(l);
		else {
			let hit: LayoutItem | undefined;
			while ((hit = getFirstCollision(collidesWith, l))) l.y = hit.y + hit.h;
		}
	}
	return layout;
}

/**
 * Move `item` to (x, y) and push what it lands on out of the way, in place.
 * A pinned card is never moved and is never pushed.
 */
export function moveElement(
	layout: Layout,
	item: LayoutItem,
	x: number | undefined,
	y: number | undefined,
	isUserAction: boolean,
	preventCollision = false
): Layout {
	if (item.static) return layout;
	if (item.y === y && item.x === x) return layout;
	const oldX = item.x;
	const oldY = item.y;
	if (typeof x === 'number') item.x = x;
	if (typeof y === 'number') item.y = y;
	item.moved = true;
	let sorted = sortLayoutItems(layout);
	if (typeof y === 'number' && oldY >= y) sorted = sorted.reverse();
	const collisions = getAllCollisions(sorted, item);
	if (collisions.length && preventCollision) {
		item.x = oldX;
		item.y = oldY;
		item.moved = false;
		return layout;
	}
	for (const collision of collisions) {
		if (collision.moved) continue;
		if (collision.static) moveElementAwayFromCollision(layout, collision, item, isUserAction);
		else moveElementAwayFromCollision(layout, item, collision, isUserAction);
	}
	return layout;
}

/** Make `itemToMove` clear `collidesWith`, on a user action by first trying the free row above it. */
export function moveElementAwayFromCollision(
	layout: Layout,
	collidesWith: LayoutItem,
	itemToMove: LayoutItem,
	isUserAction: boolean
): Layout {
	const prevent = Boolean(collidesWith.static);
	if (isUserAction) {
		const fake: LayoutItem = {
			i: '-1',
			x: itemToMove.x,
			y: Math.max(collidesWith.y - itemToMove.h, 0),
			w: itemToMove.w,
			h: itemToMove.h
		};
		const first = getFirstCollision(layout, fake);
		if (!first) return moveElement(layout, itemToMove, undefined, fake.y, false, prevent);
		if (first.y + first.h > collidesWith.y) {
			return moveElement(layout, itemToMove, undefined, itemToMove.y + 1, false, prevent);
		}
	}
	return moveElement(layout, itemToMove, undefined, itemToMove.y + 1, false, prevent);
}

/** One card's size after the per-card minimum and maximum and the grid's right edge. */
export function clampSize(
	item: LayoutItem,
	w: number,
	h: number,
	cols: number
): { w: number; h: number } {
	const maxW = Math.max(1, Math.min(item.maxW ?? Infinity, cols - item.x));
	const maxH = item.maxH ?? Infinity;
	return {
		w: clamp(w, Math.min(item.minW ?? 1, maxW), maxW),
		h: clamp(h, Math.min(item.minH ?? 1, maxH), maxH)
	};
}

/** A position inside the grid for the card's current size. */
export const clampPosition = (item: LayoutItem, x: number, y: number, cols: number) => ({
	x: clamp(x, 0, Math.max(0, cols - item.w)),
	y: Math.max(0, y)
});

/**
 * The layout after moving card `id` to (x, y): resolved from `base`, never from
 * a previous frame, so a card swept across others leaves nothing pushed behind it.
 */
export function resolveMove(base: Layout, id: string, x: number, y: number, cols: number): Layout {
	const layout = cloneLayout(base);
	const item = getLayoutItem(layout, id);
	if (!item || item.static) return compact(layout);
	const p = clampPosition(item, x, y, cols);
	return compact(moveElement(layout, item, p.x, p.y, true));
}

/** The layout after resizing card `id` to w by h cells, resolved from `base`. */
export function resolveResize(base: Layout, id: string, w: number, h: number, cols: number): Layout {
	const layout = cloneLayout(base);
	const item = getLayoutItem(layout, id);
	if (item && !item.static) {
		const s = clampSize(item, w, h, cols);
		item.w = s.w;
		item.h = s.h;
	}
	return compact(layout);
}

/** The first free slot, scanning row by row, for a card of w by h cells. */
export function firstFree(layout: Layout, w: number, h: number, cols: number): { x: number; y: number } {
	w = Math.min(w, cols);
	for (let y = 0; ; y++) {
		for (let x = 0; x + w <= cols; x++) {
			if (!getFirstCollision(layout, { i: '', x, y, w, h })) return { x, y };
		}
	}
}
