/**
 * The real-browser gate for the dashboard (`?surface=dashboard`): 30 cards on 24
 * columns behind an in-memory dashboards server, driven with real pointer moves.
 *
 *     node harness/dashboard.mjs                     # after `pnpm run harness:build`
 *     DASHBOARD_SHOTS=<dir> node harness/dashboard.mjs   # also writes the screenshots
 *     CHROMIUM_PATH=/path/to/chrome ...              # where the bundled one will not run
 *
 * Every observed value is printed beside its verdict. Frame times are measured
 * by an in-page rAF loop over each gesture; headless frames are locked to 60 Hz,
 * so a frame over 20 ms is a dropped frame.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, readdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'dist');
const PORT = Number(process.env.DASHBOARD_PORT ?? 4183);
const SHOTS = process.env.DASHBOARD_SHOTS || '';
const FRAME_BOUND_MS = 20;
const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.map': 'application/json'
};

if (!existsSync(join(root, 'index.html'))) {
	console.error('harness/dist is missing — run `pnpm run harness:build` first');
	process.exit(1);
}

const failures = [];
function check(name, ok, detail) {
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  [${detail}]`);
	if (!ok) failures.push(`${name} — observed: ${detail}`);
}
const round = (n) => Math.round(n * 10) / 10;

const server = createServer((request, response) => {
	const path = decodeURIComponent(request.url.split('?')[0]);
	let file = path === '/' ? join(root, 'index.html') : join(root, path);
	if (!existsSync(file) || statSync(file).isDirectory()) {
		response.statusCode = 404;
		response.end('not found');
		return;
	}
	response.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream');
	response.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

/** The bundled browser where Playwright can run it; else the Nix-provided headless shell, else CHROMIUM_PATH. */
function nixChromium() {
	const base = process.env.PLAYWRIGHT_BROWSERS_PATH;
	if (!base || !existsSync(base)) return undefined;
	for (const dir of readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-'))) {
		for (const sub of readdirSync(join(base, dir))) {
			const bin = join(base, dir, sub, 'chrome-headless-shell');
			if (existsSync(bin)) return bin;
		}
	}
	return undefined;
}
let browser;
if (process.env.CHROMIUM_PATH) browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
else {
	try {
		browser = await chromium.launch();
	} catch (error) {
		const bin = nixChromium();
		if (!bin) throw error;
		browser = await chromium.launch({ executablePath: bin });
	}
}

const URL_BASE = `http://127.0.0.1:${PORT}/?surface=dashboard`;

async function open(scheme, viewport, phoneSizing = false) {
	const context = await browser.newContext({ colorScheme: scheme, viewport });
	const page = await context.newPage();
	page.on('pageerror', (e) => check('no page error', false, String(e.message).split('\n')[0]));
	await page.addInitScript(() => {
		window.__startFrames = () => {
			window.__frames = [];
			let last = 0;
			const loop = (t) => {
				if (last) window.__frames.push(t - last);
				last = t;
				window.__raf = requestAnimationFrame(loop);
			};
			window.__raf = requestAnimationFrame(loop);
		};
		window.__stopFrames = () => {
			cancelAnimationFrame(window.__raf);
			return window.__frames;
		};
	});
	await page.goto(URL_BASE + (phoneSizing ? '&phone-sizing=1' : ''));
	await page.waitForFunction((count) => window.__fetches >= count && document.querySelectorAll('[data-slot=dashboard-card]').length === count, phoneSizing ? 2 : 30);
	await page.waitForTimeout(600);
	return { context, page };
}

/** Everything the checks read, in one call. */
const snap = (page) =>
	page.evaluate(() => {
		const grid = document.querySelector('[data-slot=dashboard-grid]').getBoundingClientRect();
		const cards = {};
		for (const el of document.querySelectorAll('[data-slot=dashboard-card]')) {
			const r = el.getBoundingClientRect();
			cards[el.dataset.id] = { x: r.x - grid.x, y: r.y - grid.y, vy: r.y, w: r.width, h: r.height };
		}
		return {
			cards,
			grid: { w: grid.width },
			renders: window.__renders,
			fetches: window.__fetches,
			puts: window.__server.puts,
			handles: document.querySelectorAll('[data-handle]').length,
			dom: [...document.querySelectorAll('[data-slot=dashboard-card]')].map((el) => {
				const r = el.getBoundingClientRect();
				return [el.dataset.id, r.y - grid.y, r.x - grid.x];
			}),
			focused: document.activeElement?.dataset?.id
		};
	});

function overlaps(s) {
	const ids = Object.keys(s.cards);
	const bad = [];
	for (const a of ids) {
		const A = s.cards[a];
		if (A.x < -1 || A.x + A.w > s.grid.w + 1) bad.push(`${a} out of bounds`);
		for (const b of ids) {
			if (a >= b) continue;
			const B = s.cards[b];
			if (A.x + 1 < B.x + B.w && B.x + 1 < A.x + A.w && A.y + 1 < B.y + B.h && B.y + 1 < A.y + A.h) bad.push(`${a}/${b}`);
		}
	}
	return bad;
}

/** Tab order is reading order: each card in the DOM sits at or after the one before (row, then column). */
const inReadingOrder = (s) => s.dom.every((c, i) => i === 0 || c[1] > s.dom[i - 1][1] + 1 || (Math.abs(c[1] - s.dom[i - 1][1]) <= 1 && c[2] >= s.dom[i - 1][2] - 1));
const moved = (a, b) => Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1 || Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1;
const stat = (frames) => {
	const sorted = [...frames].sort((x, y) => x - y);
	return {
		n: frames.length,
		p99: sorted[Math.floor(sorted.length * 0.99)] ?? 0,
		max: sorted[sorted.length - 1] ?? 0,
		over: frames.filter((f) => f > FRAME_BOUND_MS).length
	};
};

/** An unpinned card whose header sits in the first screen, not yet used. */
const pick = (s, used) => Object.keys(s.cards).find((id) => !used.includes(id) && !['c3', 'c17'].includes(id) && s.cards[id].vy > 20 && s.cards[id].vy < 380 && s.cards[id].x < 1000);

async function centre(page, selector, dx = 0) {
	const box = await page.locator(selector).boundingBox();
	return { x: box.x + dx, y: box.y + box.height / 2, w: box.width, h: box.height };
}

/** One pointer gesture of `steps` awaited moves, with a mid-point probe of the siblings' computed transforms. */
async function gesture(page, from, by, steps, probe) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 1, from.y + 1);
	await page.evaluate(() => window.__startFrames());
	let mid;
	for (let i = 1; i <= steps; i++) {
		await page.mouse.move(from.x + 1 + (by.x * i) / steps, from.y + 1 + (by.y * i) / steps);
		if (probe && i === Math.floor(steps / 2)) mid = await probe();
	}
	const frames = await page.evaluate(() => window.__stopFrames());
	await page.mouse.up();
	await page.waitForTimeout(500);
	return { frames: stat(frames), mid };
}

const midProbe = (page, id) => () =>
	page.evaluate((dragId) => {
		const out = { dragged: null, siblingsWithTransform: 0, siblingsTransition: 0, placeholder: !!document.querySelector('[data-slot=dashboard-placeholder]') };
		for (const el of document.querySelectorAll('[data-slot=dashboard-card]')) {
			const cs = getComputedStyle(el);
			if (el.dataset.id === dragId) out.dragged = { transform: cs.transform, transition: cs.transitionProperty + ' ' + cs.transitionDuration, left: cs.left, top: cs.top };
			else {
				if (cs.transform !== 'none') out.siblingsWithTransform++;
				if (cs.transitionProperty.includes('transform') && cs.transitionDuration !== '0s') out.siblingsTransition++;
			}
		}
		return out;
	}, id);

// ---------------------------------------------------------------------------
// Desktop, light: gestures, counters, validity.
// ---------------------------------------------------------------------------
{
	const { context, page } = await open('light', { width: 1440, height: 900 });
	const cdp = await context.newCDPSession(page);
	let s = await snap(page);
	check('30 cards render, 2 renders and 1 load each', Object.keys(s.cards).length === 30 && s.renders === 60 && s.fetches === 30, `cards ${Object.keys(s.cards).length}, renders ${s.renders}, fetches ${s.fetches}`);
	check('no handles before arranging', s.handles === 0, `handles ${s.handles}`);
	await page.getByRole('button', { name: 'Arrange', exact: true }).click();
	await page.waitForTimeout(200);
	s = await snap(page);
	check('arranging shows a handle per unpinned card (28 move + 28 resize)', s.handles === 56, `handles ${s.handles}`);
	check('arranging paints the dot grid', await page.evaluate(() => getComputedStyle(document.querySelector('[data-slot=dashboard-grid]')).backgroundImage.includes('radial-gradient')), 'background-image radial-gradient');
	// A card's own strip: in the header beside the title, truncating before it, and clicked, never dragged by.
	const strip = await page.evaluate(() => {
		const cards = [...document.querySelectorAll('[data-slot=dashboard-card]')];
		const bad = [];
		let truncated = 0;
		for (const c of cards) {
			const h = c.querySelector('h3');
			const st = c.querySelector('[data-slot=dashboard-card-strip]');
			if (!st || !st.querySelector('[data-strip-link]')) { bad.push(`${c.dataset.id} no strip`); continue; }
			const hr = h.getBoundingClientRect();
			const sr = st.getBoundingClientRect();
			if (sr.left < hr.right - 0.5 || sr.height > 34) bad.push(`${c.dataset.id} strip placed ${Math.round(sr.left)}<${Math.round(hr.right)}`);
			if (st.scrollWidth > st.clientWidth) truncated++;
			if (h.scrollWidth > h.clientWidth && sr.width > 2) bad.push(`${c.dataset.id} title truncated while strip is ${Math.round(sr.width)}px`);
		}
		return { cards: cards.length, bad, truncated };
	});
	check('every card shows its strip right of the title; the title truncates only once the strip is gone', strip.bad.length === 0 && strip.cards === 30, `cards ${strip.cards}, problems ${strip.bad.slice(0, 3).join('; ')}, strips truncated ${strip.truncated}`);
	{
		const link = await page.locator('[data-id=c0] [data-strip-link]').boundingBox();
		const was = await snap(page);
		await page.mouse.move(link.x + 3, link.y + 3);
		await page.mouse.down();
		for (let i = 1; i <= 20; i++) await page.mouse.move(link.x + 3 + i * 10, link.y + 3 + i * 10);
		await page.mouse.up();
		await page.waitForTimeout(400);
		const now = await snap(page);
		check('pressing a strip link does not start a drag', !moved(was.cards.c0, now.cards.c0) && now.puts === was.puts, `c0 ${was.cards.c0.x | 0},${was.cards.c0.y | 0}→${now.cards.c0.x | 0},${now.cards.c0.y | 0}, PUTs ${was.puts}→${now.puts}`);
	}
	const base = { renders: s.renders, fetches: s.fetches };
	let before = s;
	const flat = (name, now) => check(`${name}: render and fetch counts flat`, now.renders === base.renders && now.fetches === base.fetches, `renders ${base.renders}→${now.renders}, fetches ${base.fetches}→${now.fetches}`);

	const resized = [];
	for (const rate of [1, 4]) {
		await cdp.send('Emulation.setCPUThrottlingRate', { rate });
		const tag = `${rate}x`;
		// Drag card c0 by its title area.
		before = await snap(page);
		const dragId = rate === 1 ? 'c0' : pick(before, ['c0']);
		let from = await centre(page, `[data-id=${dragId}] [data-handle=move]`, 22);
		let r = await gesture(page, from, { x: 424, y: 424 }, 120, midProbe(page, dragId));
		let after = await snap(page);
		check(`drag @${tag}: frames (reported)`, true, `${r.frames.n} frames, p99 ${round(r.frames.p99)} ms, worst ${round(r.frames.max)} ms, over ${FRAME_BOUND_MS} ms: ${r.frames.over}`);
		if (rate === 4) check(`drag @4x: no frame over ${FRAME_BOUND_MS} ms`, r.frames.over === 0, `worst ${round(r.frames.max)} ms, over: ${r.frames.over}`);
		check(`drag @${tag}: the dragged card moved`, moved(before.cards[dragId], after.cards[dragId]), `${dragId} ${before.cards[dragId].x | 0},${before.cards[dragId].y | 0} → ${after.cards[dragId].x | 0},${after.cards[dragId].y | 0}`);
		check(`drag @${tag}: mid-drag the card follows by transform, siblings slide by transform`, !!r.mid && r.mid.dragged.transform !== 'none' && r.mid.siblingsWithTransform >= 29 && r.mid.placeholder, `dragged ${r.mid?.dragged.transform}, transition ${r.mid?.dragged.transition}, left/top ${r.mid?.dragged.left}/${r.mid?.dragged.top}, siblings with transform ${r.mid?.siblingsWithTransform}, animating ${r.mid?.siblingsTransition}, placeholder ${r.mid?.placeholder}`);
		check(`drag @${tag}: the dragged card does not animate`, r.mid.dragged.transition.startsWith('none'), r.mid.dragged.transition);
		check(`drag @${tag}: pinned cards did not move`, !moved(before.cards.c3, after.cards.c3) && !moved(before.cards.c17, after.cards.c17), `c3 ${before.cards.c3.x | 0},${before.cards.c3.y | 0}→${after.cards.c3.x | 0},${after.cards.c3.y | 0}; c17 ${before.cards.c17.x | 0},${before.cards.c17.y | 0}→${after.cards.c17.x | 0},${after.cards.c17.y | 0}`);
		check(`drag @${tag}: another card was pushed`, Object.keys(after.cards).some((id) => id !== 'c0' && moved(before.cards[id], after.cards[id])), 'at least one sibling changed cell');
		let bad = overlaps(after);
		check(`drag @${tag}: no overlap, none out of bounds, 30 present`, bad.length === 0 && Object.keys(after.cards).length === 30, `${bad.length} problems ${bad.slice(0, 3).join(', ')}; cards ${Object.keys(after.cards).length}`);
		check(`drag @${tag}: DOM order is reading order and the dragged card kept focus`, inReadingOrder(after) && after.focused === dragId, `reading order ${inReadingOrder(after)}, focused ${after.focused}`);
		check(`drag @${tag}: saved once`, after.puts - before.puts === 1, `PUTs ${before.puts}→${after.puts}`);
		flat(`drag @${tag}`, after);

		// Resize card c1 by its corner.
		before = after;
		const rz = pick(before, ['c0', ...resized]);
		resized.push(rz);
		const box = await page.locator(`[data-id=${rz}] [data-handle=resize]`).boundingBox();
		from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		r = await gesture(page, from, rate === 1 ? { x: 200, y: 120 } : { x: -170, y: -90 }, 120, null);
		after = await snap(page);
		check(`resize @${tag}: frames (reported)`, true, `${r.frames.n} frames, p99 ${round(r.frames.p99)} ms, worst ${round(r.frames.max)} ms, over ${FRAME_BOUND_MS} ms: ${r.frames.over}`);
		check(`resize @${tag}: the card changed size`, after.cards[rz].w !== before.cards[rz].w || after.cards[rz].h !== before.cards[rz].h, `${rz} ${before.cards[rz].w | 0}x${before.cards[rz].h | 0} → ${after.cards[rz].w | 0}x${after.cards[rz].h | 0}`);
		bad = overlaps(after);
		check(`resize @${tag}: no overlap, none out of bounds, 30 present`, bad.length === 0 && Object.keys(after.cards).length === 30, `${bad.length} problems ${bad.slice(0, 3).join(', ')}`);
		check(`resize @${tag}: saved once`, after.puts - before.puts === 1, `PUTs ${before.puts}→${after.puts}`);
		flat(`resize @${tag}`, after);
	}
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

	// Escape cancels a drag back to the pointer-down layout.
	before = await snap(page);
	const esc = pick(before, ['c0', 'c1']);
	let from = await centre(page, `[data-id=${esc}] [data-handle=move]`, 22);
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	for (let i = 1; i <= 30; i++) await page.mouse.move(from.x + i * 6, from.y + i * 8);
	await page.waitForTimeout(300);
	const during = await snap(page);
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await page.waitForTimeout(500);
	let after = await snap(page);
	check('Escape mid-drag restores the pointer-down layout and saves nothing', moved(before.cards[esc], during.cards[esc]) && !Object.keys(before.cards).some((id) => moved(before.cards[id], after.cards[id])) && after.puts === before.puts, `${esc} moved mid-drag ${moved(before.cards[esc], during.cards[esc])}, cards changed after ${Object.keys(before.cards).filter((id) => moved(before.cards[id], after.cards[id])).length}, PUTs ${before.puts}→${after.puts}`);

	// A pinned card cannot be dragged.
	before = after;
	await page.mouse.move(before.cards.c3.x + 60, 0);
	const pinBox = await page.locator('[data-id=c3]').boundingBox();
	await page.mouse.move(pinBox.x + 40, pinBox.y + 15);
	await page.mouse.down();
	for (let i = 1; i <= 20; i++) await page.mouse.move(pinBox.x + 40 + i * 10, pinBox.y + 15 + i * 10);
	await page.mouse.up();
	await page.waitForTimeout(400);
	after = await snap(page);
	check('a pinned card does not drag', !moved(before.cards.c3, after.cards.c3) && after.puts === before.puts, `c3 ${before.cards.c3.x | 0},${before.cards.c3.y | 0}→${after.cards.c3.x | 0},${after.cards.c3.y | 0}`);

	// Keyboard: arrows move, Shift+arrows resize, focus stays, counters stay flat.
	before = await snap(page);
	// A card with free columns to its right (nothing in its row band within 170 px), so four steps right all land.
	const kb = Object.keys(before.cards).find((id) => {
		const A = before.cards[id];
		return !['c3', 'c17', esc].includes(id) && A.x + A.w < before.grid.w - 250 && !Object.entries(before.cards).some(([o, B]) => o !== id && B.y < A.y + A.h && A.y < B.y + B.h && B.x >= A.x + A.w - 1 && B.x < A.x + A.w + 170);
	});
	await page.locator(`[data-id=${kb}]`).focus();
	for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
	await page.waitForTimeout(250); // the slide is 200 ms; the save waits for 400 ms of quiet
	const early = await snap(page);
	check('keyboard: four quick presses move the card at once and save nothing yet', moved(before.cards[kb], early.cards[kb]) && early.puts === before.puts, `${kb} x ${before.cards[kb].x | 0} → ${early.cards[kb].x | 0}, PUTs ${before.puts}→${early.puts}`);
	await page.waitForTimeout(900);
	after = await snap(page);
	check('keyboard: four quick presses make exactly one PUT', after.puts - before.puts === 1, `PUTs ${before.puts}→${after.puts}`);
	check('keyboard: after the save the DOM is in reading order and the card keeps focus', inReadingOrder(after) && after.focused === kb, `reading order ${inReadingOrder(after)}, focused ${after.focused}`);
	flat('keyboard (arrows)', after);
	const mid = after;
	await page.keyboard.press('Shift+ArrowRight');
	await page.keyboard.press('Shift+ArrowDown');
	await page.waitForTimeout(900);
	after = await snap(page);
	const focused = after.focused;
	const say = await page.locator('[role=status][aria-live=polite]').first().textContent();
	check('keyboard: a card resizes', after.cards[kb].w !== mid.cards[kb].w || after.cards[kb].h !== mid.cards[kb].h, `${kb} ${mid.cards[kb].w | 0}x${mid.cards[kb].h | 0} → ${after.cards[kb].w | 0}x${after.cards[kb].h | 0}`);
	check('keyboard: focus stays on the card, the move is announced', focused === kb && /Resized|Moved/.test(say), `focused ${focused}, announced "${say.trim()}"`);
	const bad = overlaps(after);
	check('keyboard: no overlap, none out of bounds, 30 present', bad.length === 0 && Object.keys(after.cards).length === 30, `${bad.length} problems`);
	check('keyboard: two quick resize steps make one PUT', after.puts - mid.puts === 1, `PUTs ${mid.puts}→${after.puts}`);
	// Blur saves at once.
	await page.keyboard.press('ArrowLeft');
	const pre = await snap(page);
	await page.locator('body').click({ position: { x: 2, y: 2 } });
	await page.waitForTimeout(120);
	const post = await snap(page);
	check('keyboard: blur saves the pending step before the idle timer', post.puts - pre.puts === 1, `PUTs ${pre.puts}→${post.puts}`);
	flat('keyboard', post);


	// Polling: an agent's edit appears, unchanged cards neither re-render nor refetch.
	before = await snap(page);
	await page.evaluate(() => window.__server.agentEdit((items) => items.map((c) => (c.id === 'c9' ? { ...c, w: Math.min(c.w + 4, 12) } : c))));
	await page.waitForFunction((w) => document.querySelector('[data-id=c9]').getBoundingClientRect().width !== w, before.cards.c9.w, { timeout: 6000 });
	await page.waitForTimeout(300);
	after = await snap(page);
	check('poll: an agent edit appears without a reload', moved(before.cards.c9, after.cards.c9), `c9 width ${before.cards.c9.w | 0} → ${after.cards.c9.w | 0}`);
	flat('poll that changed the layout', after);
	await page.evaluate(() => window.__server.agentEdit((items) => items.map((c) => (c.id === 'c12' ? { ...c, config: { n: 99 } } : c))));
	await page.waitForFunction((f) => window.__fetches > f, base.fetches, { timeout: 6000 });
	await page.waitForTimeout(300);
	const cfg = await snap(page);
	check('poll: a changed config reloads that one card only', cfg.fetches === base.fetches + 1, `fetches ${base.fetches}→${cfg.fetches}`);
	await page.waitForTimeout(2600);
	const quiet = await page.evaluate(() => ({ gets: window.__server.gets, nm: window.__server.notModified }));
	check('poll: an unchanged dashboard answers 304', quiet.nm > 0, `GETs ${quiet.gets}, 304s ${quiet.nm}`);

	// A stale write: the server's copy wins and the person is told.
	await page.evaluate(() => {
		window.__server.conflictNext = true;
	});
	before = await snap(page);
	await page.locator('[data-id=c20]').focus();
	await page.keyboard.press('ArrowLeft');
	await page.waitForTimeout(800);
	const toastText = await page.locator('[data-sonner-toast]').first().textContent().catch(() => '');
	const conflicts = await page.evaluate(() => window.__server.conflicts);
	check('409: the person is told the dashboard changed elsewhere', /changed elsewhere/.test(toastText ?? '') && conflicts === 1, `conflicts ${conflicts}, toast "${(toastText ?? '').trim().slice(0, 60)}"`);

	// Add and remove through the palette and the card.
	await page.locator('[data-slot=dashboard-palette] button').first().click();
	await page.waitForTimeout(500);
	check('palette: a declared component is added', (await page.locator('[data-slot=dashboard-card]').count()) === 31, `cards ${await page.locator('[data-slot=dashboard-card]').count()}`);
	await page.getByRole('button', { name: /^Remove Series$/ }).last().click();
	await page.waitForTimeout(400);
	check('remove: the card goes', (await page.locator('[data-slot=dashboard-card]').count()) === 30, `cards ${await page.locator('[data-slot=dashboard-card]').count()}`);

	await context.close();
}

// ---------------------------------------------------------------------------
// Touch: a long press arms a drag; a quick swipe does not (so the page still scrolls).
// ---------------------------------------------------------------------------
{
	const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1440, height: 900 }, hasTouch: true });
	const page = await context.newPage();
	await page.goto(URL_BASE);
	await page.waitForFunction(() => window.__fetches >= 30);
	await page.waitForTimeout(600);
	await page.getByRole('button', { name: 'Arrange', exact: true }).click();
	await page.waitForTimeout(300);
	const cdp = await context.newCDPSession(page);
	const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
	let before = await snap(page);
	const id = pick(before, []);
	const at = await centre(page, `[data-id=${id}] [data-handle=move]`, 22);
	await touch('touchStart', at.x, at.y);
	for (let i = 1; i <= 5; i++) await touch('touchMove', at.x + i * 8, at.y);
	await touch('touchEnd');
	await page.waitForTimeout(500);
	let after = await snap(page);
	check('touch: a quick swipe on a card header does not drag it', !moved(before.cards[id], after.cards[id]) && after.puts === before.puts, `${id} ${before.cards[id].x | 0},${before.cards[id].y | 0} → ${after.cards[id].x | 0},${after.cards[id].y | 0}`);
	before = after;
	await touch('touchStart', at.x, at.y);
	await page.waitForTimeout(450);
	for (let i = 1; i <= 30; i++) {
		await touch('touchMove', at.x + i * 8, at.y + i * 6);
		await page.waitForTimeout(16);
	}
	await touch('touchEnd');
	await page.waitForTimeout(600);
	after = await snap(page);
	check('touch: a long press arms the drag and the drop is saved once', moved(before.cards[id], after.cards[id]) && after.puts - before.puts === 1, `${id} ${before.cards[id].x | 0},${before.cards[id].y | 0} → ${after.cards[id].x | 0},${after.cards[id].y | 0}, PUTs ${before.puts}→${after.puts}`);
	check('touch: no overlap after the drop', overlaps(after).length === 0, `${overlaps(after).length} problems`);
	await context.close();
}

// ---------------------------------------------------------------------------
// Phone: one column, reading order, no editing affordances.
// ---------------------------------------------------------------------------
{
	const { context, page } = await open('light', { width: 390, height: 844 });
	const s = await snap(page);
	const xs = new Set(Object.values(s.cards).map((c) => Math.round(c.x)));
	const full = Object.values(s.cards).every((c) => Math.abs(c.w - s.grid.w) < 1.5);
	const arrange = await page.getByRole('button', { name: 'Arrange', exact: true }).isVisible();
	check('phone: one column, each card full width', xs.size === 1 && full, `distinct x ${[...xs]}, grid ${s.grid.w | 0}px`);
	check('phone: no drag handles, no Arrange', s.handles === 0 && !arrange, `handles ${s.handles}, Arrange visible ${arrange}`);
	const actions = await page.getByRole('button', { name: 'Dashboard actions' }).isVisible();
	check('phone: no actions menu (no editing)', !actions, `actions menu visible ${actions}`);
	check('phone: no overlap', overlaps(s).length === 0, `${overlaps(s).length} problems`);
	const order = await page.evaluate(() => [...document.querySelectorAll('[data-slot=dashboard-card]')].map((el) => [el.dataset.id, el.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((e) => e[0]));
	const server = await page.evaluate(() => window.__server.items.map((c) => [c.id, c.y, c.x]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((e) => e[0]));
	check('phone: reading order is by row then column', JSON.stringify(order) === JSON.stringify(server), `first ${order.slice(0, 5)} | expected ${server.slice(0, 5)}`);
	await context.close();
}

// ---------------------------------------------------------------------------
// Phone sizing: intrinsic text and an explicitly sized chart through Dashboard.
// ---------------------------------------------------------------------------
{
	const { context, page } = await open('light', { width: 411, height: 844 }, true);
	const sizes = await page.evaluate(() => {
		const textCard = document.querySelector('[data-id=text]');
		const chartCard = document.querySelector('[data-id=chart]');
		const text = textCard.querySelector('[data-phone-text]');
		const header = textCard.firstElementChild;
		const body = textCard.lastElementChild;
		const style = getComputedStyle(body);
		const border = getComputedStyle(textCard);
		const chartBody = chartCard.lastElementChild;
		const chartStyle = getComputedStyle(chartBody);
		const svg = chartCard.querySelector('svg');
		const chartRect = chartBody.getBoundingClientRect();
		const svgRect = svg.getBoundingClientRect();
		const grid = document.querySelector('[data-slot=dashboard-grid]');
		return {
			text: text.getBoundingClientRect().height,
			header: header.getBoundingClientRect().height,
			padding: parseFloat(style.paddingTop) + parseFloat(style.paddingBottom),
			borders: parseFloat(border.borderTopWidth) + parseFloat(border.borderBottomWidth),
			textCard: textCard.getBoundingClientRect().height,
			chartCard: chartCard.getBoundingClientRect().height,
			chartBody: chartRect.height - parseFloat(chartStyle.paddingTop) - parseFloat(chartStyle.paddingBottom),
			chartWidth: chartRect.width - parseFloat(chartStyle.paddingLeft) - parseFloat(chartStyle.paddingRight),
			svgHeight: svgRect.height,
			svgWidth: svgRect.width,
			gap: chartCard.getBoundingClientRect().top - textCard.getBoundingClientRect().bottom,
			declaredGap: parseFloat(getComputedStyle(grid).rowGap),
			handles: document.querySelectorAll('[data-handle]').length,
			puts: window.__server.puts
		};
	});
	const natural = sizes.text + sizes.header + sizes.padding + sizes.borders;
	check('phone 411: short text uses its natural card height', Math.abs(sizes.textCard - natural) < 1,
		`card ${sizes.textCard}px = text ${sizes.text}px + header ${sizes.header}px + padding ${sizes.padding}px + borders ${sizes.borders}px`);
	check('phone 411: declared chart height is the total card height', Math.abs(sizes.chartCard - 200) < 1,
		`card ${sizes.chartCard}px, declared 200px`);
	check('phone 411: SVG fills the chart body', Math.abs(sizes.svgHeight - sizes.chartBody) < 1 && Math.abs(sizes.svgWidth - sizes.chartWidth) < 1,
		`SVG ${sizes.svgWidth}×${sizes.svgHeight}px, body content ${sizes.chartWidth}×${sizes.chartBody}px`);
	check('phone 411: cards retain the grid gap', sizes.gap > 0 && Math.abs(sizes.gap - sizes.declaredGap) < 1,
		`gap ${sizes.gap}px, declared ${sizes.declaredGap}px`);
	const arrange = await page.getByRole('button', { name: 'Arrange', exact: true }).isVisible();
	const actions = await page.getByRole('button', { name: 'Dashboard actions' }).isVisible();
	check('phone 411: sized cards remain read only', sizes.handles === 0 && !arrange && !actions && sizes.puts === 0,
		`handles ${sizes.handles}, Arrange ${arrange}, actions ${actions}, PUTs ${sizes.puts}`);

	await page.setViewportSize({ width: 844, height: 411 });
	await page.waitForSelector('[data-slot=dashboard-grid]:not([data-narrow])');
	const desktopCards = await page.locator('[data-slot=dashboard-card]').evaluateAll(
		(cards) => cards.map((card) => card.getBoundingClientRect().height)
	);
	check('wide grid: both cards use four grid rows', desktopCards.length === 2 && desktopCards.every((height) => height === 152),
		`card heights ${desktopCards.join(', ')}px`);
	await context.close();
}

// ---------------------------------------------------------------------------
// Screenshots, both themes: idle, arranging, hover, focus, mid-drag.
// ---------------------------------------------------------------------------
if (SHOTS) {
	mkdirSync(SHOTS, { recursive: true });
	for (const scheme of ['light', 'dark']) {
		const { context, page } = await open(scheme, { width: 1440, height: 900 });
		await page.screenshot({ path: join(SHOTS, `${scheme}-1-idle.png`) });
		await page.getByRole('button', { name: 'Arrange', exact: true }).click();
		await page.mouse.move(2, 2);
		await page.waitForTimeout(400);
		await page.screenshot({ path: join(SHOTS, `${scheme}-2-arranging.png`) });
		const hov = await page.locator('[data-id=c6]').boundingBox();
		await page.mouse.move(hov.x + hov.width / 2, hov.y + hov.height / 2);
		await page.waitForTimeout(300);
		await page.screenshot({ path: join(SHOTS, `${scheme}-3-hover.png`) });
		await page.mouse.move(2, 2);
		await page.locator('[data-id=c8]').focus();
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await page.waitForTimeout(300);
		await page.screenshot({ path: join(SHOTS, `${scheme}-4-focus.png`) });
		const from = await centre(page, '[data-id=c10] [data-handle=move]', 22);
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		for (let i = 1; i <= 40; i++) await page.mouse.move(from.x - i * 8, from.y + i * 3);
		await page.waitForTimeout(350);
		await page.screenshot({ path: join(SHOTS, `${scheme}-5-mid-drag.png`) });
		await page.keyboard.press('Escape');
		await page.mouse.up();
		await context.close();
		const phone = await open(scheme, { width: 390, height: 844 });
		await phone.page.screenshot({ path: join(SHOTS, `${scheme}-6-phone.png`) });
		await phone.context.close();
	}
}

await browser.close();
server.close();
if (failures.length) {
	console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
	process.exit(1);
}
console.log('\nall dashboard checks passed');
