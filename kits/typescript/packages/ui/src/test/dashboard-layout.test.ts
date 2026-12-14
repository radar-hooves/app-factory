import { describe, expect, it } from 'vitest';
import * as rgl from 'react-grid-layout/core';
import {
	bottom,
	clampSize,
	cloneLayout,
	collides,
	compact,
	correctBounds,
	firstFree,
	getLayoutItem,
	moveElement,
	resolveMove,
	resolveResize,
	type Layout,
	type LayoutItem
} from '../lib/components/ui/dashboard/layout.js';

// Grafana's method: a seeded fuzz asserts the port gives the same answers as
// react-grid-layout/core (a dev dependency, never shipped).

const COLS = 24;

function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function randomLayout(r: () => number, withStatics: boolean, overlapping: boolean): Layout {
	const n = 3 + Math.floor(r() * 14);
	const layout: Layout = [];
	for (let k = 0; k < n; k++) {
		const w = 1 + Math.floor(r() * 10);
		const h = 1 + Math.floor(r() * 6);
		const item: LayoutItem = {
			i: `c${k}`,
			x: Math.floor(r() * (COLS - w + 1)),
			y: Math.floor(r() * 18),
			w,
			h
		};
		if (r() < 0.4) item.minW = 1 + Math.floor(r() * w);
		if (r() < 0.4) item.maxW = w + Math.floor(r() * 6);
		if (r() < 0.4) item.minH = 1 + Math.floor(r() * h);
		if (r() < 0.4) item.maxH = h + Math.floor(r() * 5);
		if (withStatics && r() < 0.15) item.static = true;
		layout.push(item);
	}
	// A layout as the engine keeps it: compacted, unless the fuzz wants raw overlaps.
	return overlapping ? layout : (rgl.verticalCompactor.compact(cloneLayout(layout), COLS) as Layout);
}

const shape = (l: Layout) => l.map((c) => [c.i, c.x, c.y, c.w, c.h]);
const clone = (l: Layout) => cloneLayout(l);

describe('dashboard layout port against react-grid-layout/core', () => {
	const CASES = 400;

	it(`compact matches on ${CASES} random layouts, overlapping, pinned or not`, () => {
		const r = rng(1);
		for (let k = 0; k < CASES; k++) {
			const layout = randomLayout(r, k % 2 === 0, true);
			const ours = compact(clone(layout));
			const theirs = rgl.verticalCompactor.compact(clone(layout), COLS) as Layout;
			expect(shape(ours), `case ${k}`).toEqual(shape(theirs));
		}
	});

	it(`moveElement then compact matches on ${CASES} random moves`, () => {
		const r = rng(2);
		for (let k = 0; k < CASES; k++) {
			const layout = randomLayout(r, k % 2 === 0, k % 5 === 0);
			const base = clone(layout);
			const pick = base[Math.floor(r() * base.length)]!;
			const w = pick.w;
			const x = Math.floor(r() * (COLS - w + 1));
			const y = Math.floor(r() * 24);
			const a = clone(layout);
			const b = clone(layout);
			const ours = compact(moveElement(a, getLayoutItem(a, pick.i)!, x, y, true));
			const theirs = rgl.verticalCompactor.compact(
				rgl.moveElement(b, getLayoutItem(b, pick.i)!, x, y, true, false, 'vertical', COLS, false) as Layout,
				COLS
			) as Layout;
			expect(shape(ours), `case ${k}`).toEqual(shape(theirs));
		}
	});

	it(`resize clamping and compaction match on ${CASES} random resizes`, () => {
		const r = rng(3);
		for (let k = 0; k < CASES; k++) {
			const layout = randomLayout(r, k % 2 === 0, false);
			const pick = layout[Math.floor(r() * layout.length)]!;
			const w = Math.floor(r() * 30) - 2;
			const h = Math.floor(r() * 14) - 2;
			const ours = resolveResize(layout, pick.i, w, h, COLS);

			const theirsLayout = clone(layout);
			const item = getLayoutItem(theirsLayout, pick.i)!;
			if (!item.static) {
				const c = rgl.applySizeConstraints(rgl.defaultConstraints, item, w, h, 'se', {
					cols: COLS,
					maxRows: Infinity,
					containerWidth: 1000,
					containerHeight: 0,
					rowHeight: 32,
					margin: [8, 8],
					layout: []
				});
				item.w = c.w;
				item.h = c.h;
			}
			const theirs = rgl.verticalCompactor.compact(theirsLayout, COLS) as Layout;
			expect(shape(ours), `case ${k}`).toEqual(shape(theirs));
		}
	});

	it(`correctBounds matches on ${CASES} random layouts`, () => {
		const r = rng(4);
		for (let k = 0; k < CASES; k++) {
			const layout = randomLayout(r, k % 2 === 0, true).map((c) => ({ ...c, x: c.x + Math.floor(r() * 6) - 3 }));
			const ours = correctBounds(clone(layout), COLS);
			const theirs = rgl.correctBounds(clone(layout), { cols: COLS }) as Layout;
			expect(shape(ours), `case ${k}`).toEqual(shape(theirs));
		}
	});
});

describe('dashboard layout cases', () => {
	const noOverlap = (l: Layout) => l.every((a) => l.every((b) => !collides(a, b)));

	it('a pinned card is never moved or pushed, and the others flow around it', () => {
		const layout: Layout = [
			{ i: 'pin', x: 0, y: 0, w: 6, h: 4, static: true },
			{ i: 'a', x: 6, y: 0, w: 6, h: 4 },
			{ i: 'b', x: 0, y: 4, w: 6, h: 4 }
		];
		const moved = resolveMove(layout, 'a', 0, 0, COLS);
		expect(getLayoutItem(moved, 'pin')).toMatchObject({ x: 0, y: 0 });
		expect(noOverlap(moved)).toBe(true);
		const pinMove = resolveMove(layout, 'pin', 12, 10, COLS);
		expect(getLayoutItem(pinMove, 'pin')).toMatchObject({ x: 0, y: 0 });
	});

	it('minimum and maximum sizes clamp a resize, and the right edge too', () => {
		const item: LayoutItem = { i: 'a', x: 20, y: 0, w: 2, h: 2, minW: 2, maxW: 6, minH: 2, maxH: 4 };
		expect(clampSize(item, 1, 1, COLS)).toEqual({ w: 2, h: 2 });
		expect(clampSize(item, 9, 9, COLS)).toEqual({ w: 4, h: 4 });
		expect(clampSize({ ...item, x: 0 }, 9, 3, COLS)).toEqual({ w: 6, h: 3 });
	});

	it('resolving from the base layout leaves nothing pushed behind a swept card', () => {
		const base = compact([
			{ i: 'a', x: 0, y: 0, w: 4, h: 2 },
			{ i: 'b', x: 0, y: 2, w: 4, h: 2 },
			{ i: 'c', x: 0, y: 4, w: 4, h: 2 }
		]);
		resolveMove(base, 'a', 0, 4, COLS);
		const back = resolveMove(base, 'a', 0, 0, COLS);
		expect(back.map((c) => c.y)).toEqual([0, 2, 4]);
	});

	it('firstFree finds the first gap and bottom counts rows', () => {
		const layout: Layout = [
			{ i: 'a', x: 0, y: 0, w: 12, h: 2 },
			{ i: 'b', x: 12, y: 0, w: 6, h: 2 }
		];
		expect(firstFree(layout, 6, 2, COLS)).toEqual({ x: 18, y: 0 });
		expect(firstFree(layout, 8, 2, COLS)).toEqual({ x: 0, y: 2 });
		expect(bottom(layout)).toBe(2);
	});
});
