/**
 * The real-browser gate.
 *
 * `harness/drive.md` records the choreography a human (or an agent) drives by
 * hand; this is the subset a machine can run every time, unattended, in CI. It
 * exists because the three most expensive defects on this programme were all
 * invisible to every other check in the repo AND to jsdom, and were each found
 * by someone happening to look:
 *
 *   - overlay transitions that were dead because the variant matched nothing
 *     and, underneath that, because the animation utility did not exist;
 *   - a shell whose content region scrolled sideways on a phone while the
 *     document-level overflow check stayed green;
 *   - an avatar fallback that only a real failed request exercises.
 *
 * The compiled-CSS gates in `src/test/` prove a rule EXISTS and what selector
 * it carries. Only an engine proves the rule APPLIES to an element that has
 * actually opened, and only an engine has a layout to measure at all.
 *
 * Deterministic on purpose (rules-library/core/73-verification.md §"Scripts
 * Drive, Models Judge"): the choreography is scripted, so a pass is a machine
 * verdict rather than a screenshot someone eyeballed.
 *
 *     pnpm run test:browser        # harness:build + this
 *
 * On NixOS, where Playwright's own WebKit will not run, build as CI does
 * (`pnpm -r run build` in kits/typescript, then `pnpm run harness:build`) and
 * drive it in Playwright's image at the version the lockfile pins, mounting the
 * whole checkout, since pnpm links this package's modules from the kit's root:
 *
 *     R=$(git rev-parse --show-toplevel)
 *     docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp --ipc=host \
 *       -v "$R:$R" -w "$PWD" mcr.microsoft.com/playwright:v1.64.1-noble node harness/drive.mjs
 */
import { chromium, webkit, devices } from 'playwright';
import { checkPhone } from './phone.mjs';
import { checkTables } from './tables.mjs';
import { checkFit } from './fit.mjs';
import { checkRows } from './rows.mjs';
import { checkResize } from './resize.mjs';
import { checkSettingsWindow } from './settings-window.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'dist');
const PORT = 4181;
const fixture = process.argv[2];
if (fixture && !['phone', 'tables', 'fit', 'rows', 'resize', 'settings-window'].includes(fixture)) throw new Error(`Unknown fixture: ${fixture}`);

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
const checks = [];

/** Record a check. `detail` is what was actually observed, and is always shown. */
function check(name, ok, detail) {
	checks.push({ name, ok, detail });
	if (!ok) failures.push(`${name} — observed: ${detail}`);
}

const server = createServer((request, response) => {
	const path = decodeURIComponent(request.url.split('?')[0]);
	let file = join(root, path);
	// A 404 must not silently fall back to index.html: the avatar surface's whole
	// broken-image case depends on a request genuinely failing.
	// `/settings` is the path a Tauri Settings window opens.
	if (path === '/' || path === '/settings') file = join(root, 'index.html');
	if (!existsSync(file) || statSync(file).isDirectory()) {
		response.statusCode = 404;
		response.end('not found');
		return;
	}
	response.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream');
	response.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

// CHROMIUM_PATH points at a system Chromium where Playwright's bundled one will not run (NixOS).
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

/** A fresh context per surface: a stylesheet cached across navigations is the
 *  trap recorded in drive.md — the new JS runs against the old CSS. */
async function open(query, viewport = { width: 1440, height: 900 }, colorScheme = 'light') {
	const context = await browser.newContext({ viewport, colorScheme });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(`http://127.0.0.1:${PORT}/index.html?${query}`, { waitUntil: 'load' });
	return { context, page, errors };
}

// A second engine, launched only for the WebKit-specific gate below: WebKit's
// own table-layout/sticky quirks (and Mobile Safari's touch dispatch) are not
// something Chromium can stand in for.
const webkitBrowser = !fixture || fixture === 'settings-window' ? await webkit.launch() : undefined;

/** Same contract as `open`, but on WebKit with a real phone's viewport, DPR
 *  and touch input — `device` defaults to `playwright.devices['iPhone 13']`. */
async function openWebkit(query, device = devices['iPhone 13']) {
	const context = await webkitBrowser.newContext({ ...device });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(`http://127.0.0.1:${PORT}/index.html?${query}`, { waitUntil: 'load' });
	return { context, page, errors };
}

// `.ds-nav-item` transitions `color` over 150ms, and a custom-property swap
// starts that transition. Reading `getComputedStyle` mid-flight returns the
// INTERPOLATED colour — serialised as oklab, and still most of the way back at
// the old hue — so the first run of the #11 gate measured the package default
// while believing it was measuring the override. Every measurement taken
// through this is of a settled resting state, so the transition is switched off
// rather than waited out. The palette gate below depends on it even harder: it
// swaps palettes on ONE page rather than reloading, so without this every
// reading after the first would be mid-flight between two palettes.
const SETTLE = '*, *::before, *::after { transition: none !important; animation: none !important; }';

/**
 * Everything a page needs to answer "what colour is actually painted here",
 * injected as a real script tag: `page.evaluate` cannot close over module
 * scope. Shared by the nav-ink gate (#11) and the palette catalogue gate (#25),
 * which ask the same question of different surfaces.
 */
const PROBE = `
(() => {
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 1;
const ctx = canvas.getContext('2d', { willReadFrequently: true });

// Composite a bottom-to-top stack of CSS colours and read the resulting
// opaque pixel. Letting the engine do it is the point: an oklch(), a
// color-mix() result and an rgba() all parse and blend exactly as they do on
// screen, so no colour-space or premultiplication assumption of ours can be
// wrong. The white base only shows through if every layer is transparent,
// which is the browser's own canvas default too.
const composite = (layers) => {
	ctx.clearRect(0, 0, 1, 1);
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, 1, 1);
	for (const layer of layers) {
		ctx.fillStyle = layer;
		ctx.fillRect(0, 0, 1, 1);
	}
	const d = ctx.getImageData(0, 0, 1, 1).data;
	return [d[0] / 255, d[1] / 255, d[2] / 255];
};

/** Every background between <html> and \`el\`, bottom first. */
const stack = (el, includeSelf) => {
	const layers = [];
	for (let n = includeSelf ? el : el.parentElement; n; n = n.parentElement) {
		layers.push(getComputedStyle(n).backgroundColor);
	}
	return layers.reverse();
};

const channel = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) =>
	0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
};

/** Contrast of an element's ink against everything painted behind it. */
const inkRatio = (el, pseudo) => {
	if (!el) return null;
	const colour = getComputedStyle(el, pseudo ?? undefined).color;
	const behind = stack(el, true);
	return contrast(composite([...behind, colour]), composite(behind));
};

/** Contrast of an element's own fill against everything behind it. */
const fillRatio = (el, pseudo) => {
	if (!el) return null;
	const fill = getComputedStyle(el, pseudo ?? undefined).backgroundColor;
	const behind = stack(el, false);
	return contrast(composite([...behind, fill]), composite(behind));
};

window.__probe = { composite, stack, contrast, inkRatio, fillRatio };
})();
`;

if (!fixture) {
// ── The overlay transitions (#6) ────────────────────────────────────────────
// A class-name assertion passes today while the transition is dead, and jsdom
// resolves no animation at all, so the claim is the RESOLVED animation-name on
// the element that opened.
{
	const OVERLAYS = [
		{ trigger: 'Open dialog', body: 'Dialogue body', slot: 'dialog-content', how: 'click' },
		{
			trigger: 'Open menu',
			body: 'Menu body',
			slot: 'dropdown-menu-content',
			how: 'click'
		},
		{ trigger: 'Open popover', body: 'Popover body', slot: 'popover-content', how: 'click' },
		{ trigger: 'Open select', body: 'Select body', slot: 'select-content', how: 'enter' }
	];

	for (const overlay of OVERLAYS) {
		const { context, page, errors } = await open('surface=overlays');
		const trigger = page.getByText(overlay.trigger, { exact: true });
		if (overlay.how === 'enter') {
			// The label inside a select's trigger takes no focus; the button does.
				await trigger.locator('xpath=ancestor-or-self::button').focus();
			await page.keyboard.press('Enter');
		} else {
			await trigger.click();
		}

		let opened = true;
		try {
			await page
				.getByText(overlay.body, { exact: true })
				.first()
				.waitFor({ state: 'visible', timeout: 4000 });
		} catch {
			opened = false;
		}
		check(`${overlay.trigger}: the overlay opens`, opened, opened ? 'visible' : 'never appeared');

		const measured = await page.evaluate((slot) => {
			const el = document.querySelector(`[data-slot="${slot}"]`);
			if (!el) return null;
			const style = getComputedStyle(el);
			return {
				state: el.getAttribute('data-state'),
				animationName: style.animationName,
				animationDuration: style.animationDuration
			};
		}, overlay.slot);

		check(
			`${overlay.trigger}: bits-ui marks it data-state="open"`,
			measured?.state === 'open',
			JSON.stringify(measured)
		);
		// `none` is exactly what a dead variant OR a missing animation utility
		// produces, and it is what the whole class of defect looks like.
		check(
			`${overlay.trigger}: the enter animation resolves, not "none"`,
			measured?.animationName === 'enter',
			`animation-name: ${measured?.animationName}`
		);
		check(
			`${overlay.trigger}: it has a real duration`,
			measured !== null && parseFloat(measured.animationDuration) > 0,
			`animation-duration: ${measured?.animationDuration}`
		);
		check(`${overlay.trigger}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}
}

// ── The shell's hidden sideways scroll (#5) ─────────────────────────────────
// The measurement every app already takes (documentElement.scrollWidth) is
// asserted here too, and shown to be blind: it passes in both cases while the
// content region genuinely overflows, which is why the region is measured
// directly.
{
	for (const width of [375, 320]) {
		for (const wrapper of ['plain', 'auto']) {
			for (const content of ['table', 'word']) {
				const { context, page } = await open(
					`surface=overflow&wrapper=${wrapper}&content=${content}`,
					{ width, height: 800 }
				);
				await page.waitForSelector('#ds-main');

				const measured = await page.evaluate(() => {
					const main = document.querySelector('#ds-main');
					const container = main.firstElementChild;
					const tableScroller = document.querySelector('[data-slot="table-container"]');
					return {
						mainScroll: main.scrollWidth,
						mainClient: main.clientWidth,
						containerClient: container.clientWidth,
						containerScroll: container.scrollWidth,
						documentScroll: document.documentElement.scrollWidth,
						innerWidth: window.innerWidth,
						tableScrolls: tableScroller.scrollWidth > tableScroller.clientWidth
					};
				});
				const where = `${width}px, ${wrapper} wrapper, ${content}`;

				// The claim the shell actually owns, and the one min-w-0 buys: its
				// content container is the content box, never its own min-content.
				// This is what fails without the fix — the container measured WIDER
				// than <main>, and every child then laid out against that wider box.
				check(
					`${where}: the content container is exactly the content box`,
					measured.containerClient === measured.mainClient,
					`container clientWidth ${measured.containerClient} vs main clientWidth ${measured.mainClient}`
				);

				if (content === 'table') {
					// The reported case. A wide child that carries its own scroller must
					// scroll inside it rather than widening the region around it.
					check(
						`${where}: the content region does not scroll sideways`,
						measured.mainScroll <= measured.mainClient,
						`main scrollWidth ${measured.mainScroll} vs clientWidth ${measured.mainClient} (+${measured.mainScroll - measured.mainClient}px)`
					);
					// Without this the fix could "pass" by clipping the table instead.
					check(
						`${where}: the wide table scrolls inside its own container`,
						measured.tableScrolls,
						`table container scrolls: ${measured.tableScrolls}`
					);
				}

				// Recorded, never asserted as sufficient: this is the measurement every
				// consuming app already takes, and it stays green through real overflow
				// because <main> is the scroll container. Printing it beside the real
				// numbers is the point.
				checks.push({
					name: `${where}: document-level check (the blind one)`,
					ok: true,
					detail: `documentElement.scrollWidth ${measured.documentScroll} vs innerWidth ${measured.innerWidth}; main overflow +${measured.mainScroll - measured.mainClient}px`
				});
				await context.close();
			}
		}
	}
}

// ── Overlays holding more rows than fit (#8) ────────────────────────────────
// `overflow-y-auto` only does something if a height constrains the box, and
// nothing in the class list says so out loud — the utility is present and inert.
// jsdom cannot see it: with no layout, scrollHeight and clientHeight are both 0,
// so `scrollHeight > clientHeight` is false on the fixed build and on the broken
// one alike. The claim has to be measured against a real box, which is why it is
// here and not in `src/test/`.
{
	// `scroller` is the element that genuinely scrolls, which is not always the
	// one carrying the cap. Select is the exception: bits-ui lays its content out
	// as a flex column and gives the viewport `flex: 1; overflow: auto`, so the
	// cap on the content is what gives the viewport a height to be `1` of, and
	// the viewport is what moves. Asserting `scrollHeight > clientHeight` on the
	// content there reads 740 vs 740 and calls a working select broken.
	const LONG = [
		{
			what: 'select',
			trigger: 'Open select',
			how: 'enter',
			slot: 'select-content',
			scroller: '[data-select-viewport]',
			// The pair only bits-ui can render, and only when the viewport can
			// actually scroll — which is the user-visible half of this defect.
			scrollButton: 'select-scroll-down-button'
		},
		{
			what: 'dropdown menu',
			trigger: 'Open menu',
			how: 'click',
			slot: 'dropdown-menu-content',
			scroller: '[data-slot="dropdown-menu-content"]'
		},
		{
			what: 'popover',
			trigger: 'Open popover',
			how: 'click',
			slot: 'popover-content',
			scroller: '[data-slot="popover-content"]'
		},
		{
			what: 'command list',
			trigger: 'Open command',
			how: 'click',
			slot: 'command-list',
			scroller: '[data-slot="command-list"]'
		}
	];

	// Two viewport heights, because one cannot tell a cap that tracks the space
	// available from a lucky constant. A static `max-h-96` passes at 800 and
	// fails at 560; the bits-ui variable passes at both.
	const HEIGHTS = [800, 560];

	for (const overlay of LONG) {
		for (const height of HEIGHTS) {
			// 1280x800 is the viewport the defect was reported at; 36 rows overflow
			// it by several hundred pixels, so nothing here turns on a pixel.
			const { context, page, errors } = await open('surface=long-lists', {
				width: 1280,
				height
			});
			const where = `${overlay.what} @ ${height}px`;
			const trigger = page.getByText(overlay.trigger, { exact: true });
			if (overlay.how === 'enter') {
				// The label inside a select's trigger takes no focus; the button does.
				await trigger.locator('xpath=ancestor-or-self::button').focus();
				await page.keyboard.press('Enter');
			} else {
				await trigger.click();
			}
			await page.waitForSelector(`[data-slot="${overlay.slot}"]`, { timeout: 4000 });
			// The floating layer positions on a frame, so read after it has settled.
			await page.waitForTimeout(300);

			const measured = await page.evaluate(
				async ({ slot, scroller }) => {
					// The deepest element whose whole text is the last row.
					// Deliberately not a leaf test: a select item wraps its label
					// beside a check indicator, so nothing inside it is childless, and
					// a leaf test finds nothing and reports "unreachable" for entirely
					// the wrong reason.
					const findLastRow = () =>
						[...document.querySelectorAll('*')]
							.filter((node) => node.textContent.trim() === 'Option 36')
							.pop();

					const el = document.querySelector(`[data-slot="${slot}"]`);
					const scroll = document.querySelector(scroller);
					const rect = el.getBoundingClientRect();
					const opened = {
						contentRect: {
							top: Math.round(rect.top),
							height: Math.round(rect.height),
							bottom: Math.round(rect.bottom)
						},
						windowHeight: window.innerHeight,
						scrollHeight: scroll.scrollHeight,
						clientHeight: scroll.clientHeight,
						// Recorded whether or not it resolves: an unset custom property
						// and a consumed one look identical in the class list, and the
						// computed value is the only place the two differ.
						maxHeight: getComputedStyle(el).getPropertyValue('max-height'),
						rowRendered: findLastRow() !== undefined
					};
					// Reaching the last row is the outcome a mouse user needs, so drive
					// the scroll rather than inferring it from the numbers above.
					scroll.scrollTop = scroll.scrollHeight;
					await new Promise((resolve) => requestAnimationFrame(resolve));
					const lastRect = findLastRow()?.getBoundingClientRect();
					return {
						...opened,
						scrolledBy: Math.round(scroll.scrollTop),
						lastRow: lastRect
							? { top: Math.round(lastRect.top), bottom: Math.round(lastRect.bottom) }
							: null
					};
				},
				{ slot: overlay.slot, scroller: overlay.scroller }
			);

			// A row that was never rendered is neither reachable nor unreachable, and
			// would quietly turn the reachability claim below into a no-op.
			check(`${where}: the last of the 36 rows renders`, measured.rowRendered, 'Option 36');
			check(
				`${where}: the rows do not push it past the bottom of the window`,
				measured.contentRect.bottom <= measured.windowHeight,
				`content bottom ${measured.contentRect.bottom} vs window ${measured.windowHeight} (height ${measured.contentRect.height}, max-height ${measured.maxHeight})`
			);
			// Without this the cap could "pass" by clipping the rows instead of
			// scrolling them, which is the same defect wearing a different mask.
			check(
				`${where}: the rows past the fold scroll rather than being clipped`,
				measured.scrollHeight > measured.clientHeight,
				`scrollHeight ${measured.scrollHeight} vs clientHeight ${measured.clientHeight}`
			);
			check(
				`${where}: the last row can actually be reached`,
				measured.lastRow !== null &&
					measured.lastRow.top >= 0 &&
					measured.lastRow.bottom <= measured.windowHeight,
				`after scrolling ${measured.scrolledBy}px, last row at ${JSON.stringify(measured.lastRow)} in a ${measured.windowHeight}px window`
			);

			if (overlay.scrollButton) {
				// bits-ui renders these only while scrolling is possible, so their
				// absence is the user-facing half of the defect rather than a separate
				// one: a select that cannot scroll also shows nothing saying it could.
				const buttonShown = await page.evaluate(
					(slot) => document.querySelectorAll(`[data-slot="${slot}"]`).length,
					overlay.scrollButton
				);
				check(
					`${where}: the scroll affordance appears`,
					buttonShown > 0,
					`[data-slot="${overlay.scrollButton}"] count: ${buttonShown}`
				);
			}
			check(`${where}: no page error`, errors.length === 0, JSON.stringify(errors));
			await context.close();
		}
	}
}

// ── Nav ink against the chrome it is painted on (#11) ───────────────────────
// The defect class: a SHARED component painting a CONSUMER-supplied colour as
// ink. `--ds-color-primary` is validated across the estate as a FILL — the
// template's stated constraint is that it clear AA against its own
// `-foreground` pair — and the shell was additionally consuming it as text on
// its chrome, which is a stricter requirement no app was ever told about. Two
// real app palettes failed it (2.16:1 and 3.48:1 in light mode) while
// satisfying the documented one comfortably.
//
// Nothing but an engine can see this. jsdom applies no stylesheet and hands
// back the unresolved `var(--…)` literal, and the compiled-CSS gates prove a
// rule exists without ever resolving `color-mix()` over a real ancestor stack.
// So the claim is made here, from resolved computed colour, composited the way
// the compositor does it, in both themes.
{
	// Two genuinely different consumer palettes plus the package default. Both
	// fixtures satisfy the DOCUMENTED constraint (asserted below) — that is the
	// whole point: a palette can be entirely sanctioned and still be illegible
	// as ink, which is why the shell may not ask it to be ink.
	const PALETTES = [
		{ name: 'package default', light: null, dark: null },
		{
			// The failing shape: high-lightness warm hue. Barely moves against a
			// near-white chrome, and is unimpeachable as a fill.
			name: 'warm amber',
			light: { primary: 'oklch(0.75 0.11 75)', foreground: 'oklch(0.22 0.03 75)' },
			dark: { primary: 'oklch(0.80 0.10 75)', foreground: 'oklch(0.20 0.03 75)' }
		},
		{
			name: 'saturated blue',
			light: { primary: 'oklch(0.62 0.18 250)', foreground: 'oklch(0.20 0.03 250)' },
			dark: { primary: 'oklch(0.72 0.16 250)', foreground: 'oklch(0.20 0.03 250)' }
		}
	];

	/** The override a consuming app writes: the sanctioned surface, nothing else. */
	function paletteCss(palette) {
		if (!palette.light) return SETTLE;
		return [
			SETTLE,
			`:root { --ds-color-primary: ${palette.light.primary};`,
			`        --ds-color-primary-foreground: ${palette.light.foreground}; }`,
			`.dark { --ds-color-primary: ${palette.dark.primary};`,
			`        --ds-color-primary-foreground: ${palette.dark.foreground}; }`
		].join('\n');
	}

	for (const palette of PALETTES) {
		const css = paletteCss(palette);
		for (const mode of ['light', 'dark']) {
			const { context, page, errors } = await open(
				'surface=shell',
				{ width: 1440, height: 900 },
				mode
			);
			await page.addStyleTag({ content: css });
			await page.addScriptTag({ content: PROBE });
			await page.waitForSelector('.ds-nav-item[data-active="true"]');
			// Which theme is on screen is the load-bearing fact of this whole
			// section, so it is waited on and never assumed.
			await page.waitForFunction(
				(want) => document.documentElement.classList.contains('dark') === (want === 'dark'),
				mode
			);

			const measured = await page.evaluate(() => {
				const { inkRatio, fillRatio, composite, contrast } = window.__probe;

				const active = document.querySelector('.ds-nav-item[data-active="true"]');
				const resting = document.querySelector('.ds-nav-item:not([data-active])');
				const badge = active.querySelector('.ds-nav-badge');
				// The rail marks the active row with a flush edge bar.
				const indicator = active.querySelector('.ds-nav-indicator');

				const style = (el, pseudo) => getComputedStyle(el, pseudo ?? undefined);
				return {
					activeInk: inkRatio(active),
					restingInk: inkRatio(resting),
					badgeInk: badge ? inkRatio(badge) : null,
					indicator: fillRatio(indicator),
					// The redundancy that licenses not holding the indicator to
					// 1.4.11's 3:1 — asserted, never assumed.
					ariaCurrent: active.getAttribute('aria-current'),
					activeWeight: style(active).fontWeight,
					restingWeight: style(resting).fontWeight,
					activeColour: style(active).color,
					restingColour: style(resting).color,
					// The documented constraint the palette DOES carry, proved
					// against the built package rather than asserted in prose.
					fillPair: (() => {
						const probeEl = document.createElement('span');
						probeEl.style.background = 'var(--primary)';
						probeEl.style.color = 'var(--primary-foreground)';
						document.body.appendChild(probeEl);
						const s = getComputedStyle(probeEl);
						const ratio = contrast(
							composite([s.backgroundColor, s.color]),
							composite([s.backgroundColor])
						);
						probeEl.remove();
						return ratio;
					})()
				};
			});

			const where = `${palette.name}/${mode}`;

			// The palette is sanctioned. If this ever fails the fixture is wrong,
			// not the shell — and the whole argument below collapses without it.
			check(
				`${where}: the fixture palette clears AA as a fill, as the template requires`,
				measured.fillPair >= 4.5,
				`primary under primary-foreground: ${measured.fillPair}:1`
			);

			// The headline claim of #11.
			check(
				`${where}: the ACTIVE nav label clears AA on the chrome it sits on`,
				measured.activeInk >= 4.5,
				`${measured.activeInk}:1 (needs 4.5)`
			);
			// Asserted since #13 moved the token (was recorded-only: the resting
			// label is painted in `--ds-color-muted-foreground`, which was below
			// the text floor on every light surface the token package defines —
			// identical under all three palettes here because no consumer colour
			// is involved at all, unlike #11's active-label case above). #13
			// corrected the token package's own value; this is what pins it so it
			// cannot drift back.
			check(
				`${where}: resting nav label clears AA`,
				measured.restingInk >= 4.5,
				`${measured.restingInk}:1 against a 4.5 floor`
			);
			if (measured.badgeInk !== null) {
				// A count badge is text on a tint, so it carries the text floor too —
				// and it sits on the active row's tint as well as its own.
				check(
					`${where}: the nav badge count clears AA on its tint`,
					measured.badgeInk >= 4.5,
					`${measured.badgeInk}:1 (needs 4.5)`
				);
			}

			// WCAG 1.4.11 binds a state indicator at 3:1 only when the state is not
			// available another way. Here it is, three times over — so the bar is
			// free to carry the app's brand hue at full strength, and what gets
			// asserted is the redundancy that earns it that freedom.
			check(
				`${where}: the active state does not rest on the indicator alone`,
				measured.ariaCurrent === 'page' &&
					Number(measured.activeWeight) > Number(measured.restingWeight) &&
					measured.activeColour !== measured.restingColour,
				`aria-current=${measured.ariaCurrent}, weight ${measured.restingWeight}->${measured.activeWeight}, ink ${measured.restingColour} vs ${measured.activeColour}`
			);
			checks.push({
				name: `${where}: brand indicator against the chrome (recorded, not gated)`,
				ok: true,
				detail: `${measured.indicator}:1 — non-text, and redundant per the check above`
			});

			check(`${where}: no page error`, errors.length === 0, JSON.stringify(errors));
			await context.close();
		}
	}

	// The chrome-ink override has to actually reach the nav, or the shell's one
	// documented escape hatch for an inverted chrome is a dead affordance — the
	// exact trap `theme-coverage.test.ts` calls "worse than a missing key".
	// A compiled-CSS gate cannot see this: both declarations exist and are
	// correct in isolation; what decides it is which element the winning
	// declaration sits on, which is a cascade fact only an engine resolves.
	{
		// `pagenav=1` puts a SECOND AppNav in the page body, outside the chrome,
		// because the rule under test has to give two opposite answers at once: the
		// rail follows the chrome's ink, and a nav on the page must NOT be dragged
		// along with it. Only asserting the loud half would let the quiet half break
		// silently — which is the shape of every defect this harness exists for.
		const { context, page } = await open('surface=shell&pagenav=1');
		await page.addStyleTag({
			content: `${SETTLE}\n:root { --ds-shell-chrome: oklch(0.30 0.03 260); --ds-shell-chrome-foreground: oklch(0.97 0.01 260); --ds-shell-chrome-muted-foreground: oklch(0.80 0.02 260); }`
		});
		await page.addScriptTag({ content: PROBE });
		await page.waitForSelector('.ds-nav-item[data-active="true"]');
		await page.waitForSelector('nav[aria-label="Section"]');
		const measured = await page.evaluate(() => {
			const { inkRatio, composite } = window.__probe;
			// Both sides have to be normalised before they can be compared. A custom
			// property and a `color` resolve to the SAME colour and serialise
			// differently — `oklch(60% .012 85)` against `oklch(0.6 0.012 85)` — so a
			// string compare of the two is a tautology that would pass on the broken
			// build too. Painting each into the canvas and reading the pixel back
			// makes the engine answer "is this the same colour", which is the actual
			// question.
			const rgb = (value) => `rgb(${composite([value]).map((c) => Math.round(c * 255)).join(' ')})`;
			const page = getComputedStyle(document.body);
			const rail = document.querySelector('.ds-shell-rail');
			const secondary = document.querySelector('nav[aria-label="Section"]');
			const read = (scope, selector) => {
				const el = scope.querySelector(selector);
				return { rgb: rgb(getComputedStyle(el).color), ratio: inkRatio(el) };
			};
			return {
				railResting: read(rail, '.ds-nav-item:not([data-active])'),
				railActive: read(rail, '.ds-nav-item[data-active="true"]'),
				secondaryResting: read(secondary, '.ds-nav-item:not([data-active])'),
				secondaryActive: read(secondary, '.ds-nav-item[data-active="true"]'),
				// What the nav WOULD have painted had it kept reading the page's own
				// ink: the value the broken cascade was stuck on, and, for the
				// secondary column, the value it is still supposed to be on.
				pageMuted: rgb(page.getPropertyValue('--muted-foreground')),
				pageInk: rgb(page.getPropertyValue('--foreground'))
			};
		});
		// Two claims, and both are needed. The ratios prove the ink is legible on
		// the inverted chrome; the inequality proves it got there by FOLLOWING the
		// override rather than by the page's ink happening to suit — which is
		// exactly how this stayed invisible while the two defaulted to the same
		// token.
		check(
			'inverted chrome: the nav ink follows --ds-shell-chrome-foreground',
			measured.railResting.rgb !== measured.pageMuted &&
				measured.railActive.rgb !== measured.pageInk &&
				measured.railResting.ratio >= 4.5 &&
				measured.railActive.ratio >= 4.5,
			`resting ${measured.railResting.rgb} at ${measured.railResting.ratio}:1, active ${measured.railActive.rgb} at ${measured.railActive.ratio}:1 (the page's own ink is ${measured.pageMuted} / ${measured.pageInk}, which is what the broken cascade was stuck on)`
		);
		// The other half of the same rule, and the half that would go quiet: a
		// route-scoped column sits on the page background, so dragging it along
		// with the chrome would paint near-white ink on a near-white surface. One
		// rule has to give both answers, so both are asserted.
		check(
			'inverted chrome: a secondary nav outside it keeps the PAGE ink',
			measured.secondaryResting.rgb === measured.pageMuted &&
				measured.secondaryActive.rgb === measured.pageInk &&
				measured.secondaryActive.ratio >= 4.5,
			`resting ${measured.secondaryResting.rgb} at ${measured.secondaryResting.ratio}:1, active ${measured.secondaryActive.rgb} at ${measured.secondaryActive.ratio}:1 (page ink ${measured.pageMuted} / ${measured.pageInk}; the chrome's is ${measured.railActive.rgb})`
		);
		await context.close();
	}
}

// ── The palette catalogue (#25) ─────────────────────────────────────────────
// The master project's standalone shadcn showcase advertised "WCAG AA
// compliance indicators" for its twenty palettes and never gated one of them.
// Thirteen of its twenty accent pairs were below the 4.5:1 fill floor when they
// were lifted into this package — papyrus-gold at 2.20:1, nile-teal 2.63:1,
// scribes-amber 2.71:1, each pairing a light accent with a near-white
// foreground — and zinc's `destructive-foreground` was byte-identical to its
// `destructive`, a 1:1 label on a button. All of it rendered perfectly happily
// for five months, because rendering was the only thing anyone checked.
//
// `test/palettes.test.js` in the token package now holds the arithmetic floor,
// computed from the built stylesheet. This is the half it cannot reach: the
// same colours COMPOSITED over the real ancestor stack, which for the nav is
// three layers deep (a 12% tint over `bg-shell/80` over the page) and for a
// card is the palette's own surface over its own ground. A palette can satisfy
// the arithmetic against a flat surface and still be illegible on the surface a
// component actually paints it on — that is precisely what #11 was.
{
	// One page per theme, palettes swapped on it by attribute. A fresh context
	// per palette would be 40 loads for no gain: the whole claim is that a
	// palette IS an attribute swap and nothing more, so driving it as one is
	// closer to the thing under test, not a shortcut around it. SETTLE is what
	// makes it sound — without it every reading after the first would be caught
	// mid-transition between two palettes.
	// Resolved through the package's own exports map rather than by guessing a
	// node_modules path: the catalogue this gate measures has to be the one a
	// consumer would get, and a hand-built path would keep working after the
	// export was renamed or dropped.
	const catalogue = JSON.parse(
		readFileSync(createRequire(import.meta.url).resolve('@poodle64/design-tokens/palettes.json'), 'utf8')
	).palettes;
	const names = Object.keys(catalogue);
	check('palette catalogue: the harness sees every catalogued palette', names.length === 20, `${names.length} palettes`);

	const STATUS_SWATCHES = [
		'status-success',
		'status-warning',
		'status-error',
		'status-info',
		'status-neutral'
	];

	/** Read every claim this gate makes, at whatever palette is currently set. */
	const READ = () => {
		const { inkRatio, composite, contrast } = window.__probe;
		const q = (sel) => document.querySelector(sel);
		const swatches = Object.fromEntries(
			[...document.querySelectorAll('[data-swatch]')].map((el) => [
				el.dataset.swatch,
				getComputedStyle(el).backgroundColor
			])
		);

		const active = q('.ds-nav-item[data-active="true"]');
		const resting = q('.ds-nav-item:not([data-active])');
		const badge = active?.querySelector('.ds-nav-badge');
		const primaryButton = q('[data-probe="button-default-default"]');

		return {
			swatches,
			// Ink on the ordinary page ground and on a card, which are the two
			// surfaces a palette moves that an app's own copy actually sits on.
			bodyInk: inkRatio(q('[data-probe="card-body"]')),
			mutedInk: inkRatio(q('[data-probe="card-nested"] p')),
			pageMutedInk: inkRatio(q('[data-probe="palette-strategy"]')),
			// #11's claim, now under every catalogued palette rather than three
			// hand-written fixtures.
			activeNavInk: inkRatio(active),
			restingNavInk: inkRatio(resting),
			badgeInk: badge ? inkRatio(badge) : null,
			// The documented fill constraint, measured on a REAL Button rather
			// than a synthetic probe span: the claim is about the artefact a
			// consumer installs, and only the component knows which utilities it
			// actually resolves.
			buttonInk: inkRatio(primaryButton),
			buttonFill: primaryButton ? getComputedStyle(primaryButton).backgroundColor : null,
			// The pair as the template states it, so a failure can be told apart
			// from a failure of the surface the button happens to sit on.
			fillPair: (() => {
				const probeEl = document.createElement('span');
				probeEl.style.background = 'var(--primary)';
				probeEl.style.color = 'var(--primary-foreground)';
				document.body.appendChild(probeEl);
				const s = getComputedStyle(probeEl);
				const ratio = contrast(
					composite([s.backgroundColor, s.color]),
					composite([s.backgroundColor])
				);
				probeEl.remove();
				return ratio;
			})()
		};
	};

	for (const mode of ['light', 'dark']) {
		const { context, page, errors } = await open(
			'surface=palette',
			{ width: 1440, height: 900 },
			mode
		);
		await page.addStyleTag({ content: SETTLE });
		await page.addScriptTag({ content: PROBE });
		await page.waitForSelector('.ds-nav-item[data-active="true"]');
		// Which theme is on screen decides which half of every palette block
		// applies, so it is waited on and never assumed.
		await page.waitForFunction(
			(want) => document.documentElement.classList.contains('dark') === (want === 'dark'),
			mode
		);

		// The baseline: no palette attribute at all. Everything below is measured
		// as a MOVE from this, so "the palette applied" is a real observation
		// rather than a value that happens to look plausible.
		const base = await page.evaluate(READ);

		for (const name of names) {
			await page.evaluate((n) => {
				document.documentElement.dataset.dsPalette = n;
			}, name);
			const m = await page.evaluate(READ);
			const where = `${name}/${mode}`;
			const declared = catalogue[name].accent[mode];

			// Applied at all. A palette whose block never won the cascade would
			// otherwise pass every contrast check below on the package's own
			// colours — the silent half-application the `:root[data-…]` anchor
			// exists to prevent, seen from the other end.
			check(
				`${where}: the palette actually reaches the page`,
				m.swatches.primary !== base.swatches.primary ||
					m.swatches.background !== base.swatches.background,
				`primary ${base.swatches.primary} -> ${m.swatches.primary}, background ${base.swatches.background} -> ${m.swatches.background}`
			);

			// The status vocabulary is invariant. Asserted from RESOLVED colour
			// rather than from the emitter's output, because an app-level
			// `@theme` collision could move a status colour without any palette
			// declaring one.
			const movedStatus = STATUS_SWATCHES.filter((s) => m.swatches[s] !== base.swatches[s]);
			check(
				`${where}: the status vocabulary is untouched`,
				movedStatus.length === 0,
				movedStatus.length ? `moved: ${movedStatus.join(', ')}` : 'all five identical to the default'
			);

			check(
				`${where}: body copy on a card clears AA`,
				m.bodyInk >= 4.5,
				`${m.bodyInk}:1 (needs 4.5)`
			);
			check(
				`${where}: muted copy in a nested well clears AA`,
				m.mutedInk >= 4.5,
				`${m.mutedInk}:1 (needs 4.5)`
			);
			check(
				`${where}: muted copy on the page ground clears AA`,
				m.pageMutedInk >= 4.5,
				`${m.pageMutedInk}:1 (needs 4.5)`
			);
			// The three the showcase's own palettes would have failed loudest.
			check(
				`${where}: the accent clears AA as a fill, as the template requires`,
				m.fillPair >= 4.5,
				`primary under primary-foreground: ${m.fillPair}:1 (declared ${declared.primary} / ${declared.foreground})`
			);
			check(
				`${where}: a real Button's label clears AA on its own fill`,
				m.buttonInk >= 4.5,
				`${m.buttonInk}:1 on ${m.buttonFill}`
			);
			// #11 under all twenty. The nav label is the strictest surface in the
			// package — three composited layers — and it is the one the shell was
			// shipping a consumer-owned colour onto.
			check(
				`${where}: the active nav label clears AA on the chrome`,
				m.activeNavInk >= 4.5,
				`${m.activeNavInk}:1 (needs 4.5)`
			);
			check(
				`${where}: the resting nav label clears AA on the chrome`,
				m.restingNavInk >= 4.5,
				`${m.restingNavInk}:1 (needs 4.5)`
			);
			if (m.badgeInk !== null) {
				check(
					`${where}: the nav badge count clears AA on its tint`,
					m.badgeInk >= 4.5,
					`${m.badgeInk}:1 (needs 4.5)`
				);
			}
		}

		check(`palette catalogue/${mode}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}
}

// ── The avatar load-state swap (#7) ─────────────────────────────────────────
// Driven over the real network: a genuine 404 and a genuine decode, which is
// the pair jsdom can only stub.
{
	const { context, page } = await open('surface=avatar');
	await page.waitForSelector('[data-probe="avatar-broken"] [data-slot="avatar"]');

	const measured = await page.evaluate(async () => {
		const read = (probe) => {
			const root = document.querySelector(`[data-probe="${probe}"]`);
			const image = root.querySelector('[data-slot="avatar-image"]');
			const fallback = root.querySelector('[data-slot="avatar-fallback"]');
			return {
				status: root.querySelector('[data-slot="avatar"]').getAttribute('data-status'),
				imageShown: image ? getComputedStyle(image).display !== 'none' : false,
				fallbackShown: fallback ? getComputedStyle(fallback).display !== 'none' : false,
				fallbackText: fallback?.textContent?.trim() ?? ''
			};
		};
		// Give the real request time to fail and the real image time to decode.
		await new Promise((resolve) => setTimeout(resolve, 800));
		return {
			broken: read('avatar-broken'),
			loaded: read('avatar-loaded'),
			sourceless: read('avatar-sourceless')
		};
	});

	check(
		'avatar: a source that 404s falls back to the initials',
		measured.broken.status === 'error' &&
			measured.broken.fallbackShown &&
			!measured.broken.imageShown &&
			measured.broken.fallbackText === 'OP',
		JSON.stringify(measured.broken)
	);
	check(
		'avatar: a source that resolves takes over from the fallback',
		measured.loaded.status === 'loaded' &&
			measured.loaded.imageShown &&
			!measured.loaded.fallbackShown,
		JSON.stringify(measured.loaded)
	);
	check(
		'avatar: no source at all still shows the initials',
		measured.sourceless.fallbackShown && measured.sourceless.fallbackText === 'OP',
		JSON.stringify(measured.sourceless)
	);
	await context.close();
}

// ── DetailPanel's title face (#9) ────────────────────────────────────────────
// A class name is not the claim: font-mono / font-display are Tailwind
// utilities, and this package's other gates exist precisely because a
// utility can be present in the DOM with no compiled rule behind it. The
// claim is the RESOLVED computed font-family.
{
	const { context, page } = await open('surface=detail-panel');
	await page.waitForSelector('[data-probe="mono"] h2');

	const fonts = await page.evaluate(() => ({
		mono: getComputedStyle(document.querySelector('[data-probe="mono"] h2')).fontFamily,
		display: getComputedStyle(document.querySelector('[data-probe="display"] h2')).fontFamily
	}));

	check(
		'DetailPanel: default titleFace resolves the mono (code) family',
		fonts.mono.includes('Menlo'),
		fonts.mono
	);
	check(
		'DetailPanel: titleFace="display" resolves the display (system) family',
		fonts.display.includes('system-ui'),
		fonts.display
	);
	check('DetailPanel: the two settings resolve to different families', fonts.mono !== fonts.display, `mono: ${fonts.mono} | display: ${fonts.display}`);

	await context.close();
}

// ── Scoped theming (#8) ──────────────────────────────────────────────────────
// The claim jsdom cannot make: it never resolves a var() chain, so it cannot
// tell "resolved once at :root, then inherited unchanged below it" apart from
// "resolved live at the element the class sits on" — only a real cascade can.
// Three identical probe sets (see App.svelte): the page default, a subtree
// overriding --ds-color-* only, and a subtree carrying a scoped .dark class.
{
	const { context, page } = await open('surface=theming');
	await page.waitForSelector('[data-probe="root"] [data-slot="bg-background"]');

	// `bg-accent` is measured but held apart from the identical-value claim
	// below. Since #24 it is a TINT of --ds-color-primary rather than an alias
	// of a surface rung, so under an override that sets every key to one colour
	// it lands on that colour at 12% alpha, not on the colour itself. It still
	// has to follow the override, which is asserted separately.
	const SURFACE_SLOTS = [
		['bg-background', 'backgroundColor'],
		['bg-card', 'backgroundColor'],
		['bg-popover', 'backgroundColor'],
		['bg-muted', 'backgroundColor'],
		['bg-secondary', 'backgroundColor'],
		// border-input follows --ds-color-border-strong, bg-field --ds-color-border;
		// the scoped subtree sets both, so each must land on the override.
		['border-input', 'borderTopColor'],
		['bg-field', 'backgroundColor'],
		['text-muted-foreground', 'color']
	];
	const SLOTS = [...SURFACE_SLOTS, ['bg-accent', 'backgroundColor']];

	const measured = await page.evaluate((slots) => {
		const read = (probe) => {
			const root = document.querySelector(`[data-probe="${probe}"]`);
			return Object.fromEntries(
				slots.map(([slot, prop]) => [
					slot,
					getComputedStyle(root.querySelector(`[data-slot="${slot}"]`))[prop]
				])
			);
		};
		return { root: read('root'), scopedDsColor: read('scoped-ds-color'), scopedDark: read('scoped-dark') };
	}, SLOTS);

	// The scoped subtree set every --ds-color-* key these utilities read to the
	// SAME single colour, so every slot inside it must resolve to that one
	// value — both packages' halves of the surface, one documented lever.
	const overrideValues = new Set(
		SURFACE_SLOTS.map(([slot]) => measured.scopedDsColor[slot])
	);
	check(
		'scoped --ds-color-* override: every shadcn surface utility in the subtree resolves to it',
		overrideValues.size === 1,
		JSON.stringify(measured.scopedDsColor)
	);
	// The accent tint reaches the override too — it just arrives carrying an
	// alpha, so it is checked for the override's own colour rather than for
	// equality with the opaque surfaces.
	check(
		'scoped --ds-color-* override: the accent tint follows it as well',
		measured.scopedDsColor['bg-accent'] !== measured.root['bg-accent'] &&
			/0\.55|55%/.test(measured.scopedDsColor['bg-accent']),
		`${measured.root['bg-accent']} -> ${measured.scopedDsColor['bg-accent']}`
	);
	// And it must actually have moved something, not coincidentally matched
	// the page default (which would pass the check above for the wrong reason).
	const unmoved = SLOTS.filter(([slot]) => measured.scopedDsColor[slot] === measured.root[slot]).map(
		([slot]) => slot
	);
	check(
		'scoped --ds-color-* override: differs from the unscoped page default',
		unmoved.length === 0,
		`unchanged from root: ${JSON.stringify(unmoved)} (root ${JSON.stringify(measured.root)}, scoped ${JSON.stringify(measured.scopedDsColor)})`
	);

	// A scoped .dark wrapper must move the WHOLE surface within it — every
	// slot, both packages' keys — not just the half that happened to work
	// before #8 (bg-card's bare-name lever) or none of it (bg-background's
	// frozen theme-name lever).
	const stillLight = SLOTS.filter(([slot]) => measured.scopedDark[slot] === measured.root[slot]).map(
		([slot]) => slot
	);
	check(
		'scoped .dark wrapper: moves every shadcn utility in the subtree',
		stillLight.length === 0,
		`unchanged from the light root: ${JSON.stringify(stillLight)} (root ${JSON.stringify(measured.root)}, scoped-dark ${JSON.stringify(measured.scopedDark)})`
	);

	await context.close();
}

// ── The console-dashboard primitives (design-system#15) ────────────────────
// jsdom cannot resolve any --ds-color-status-*/--ds-color-primary var() chain
// — src/test/ proves the structural claims (which attribute carries which
// literal), and these three claims need a real cascade instead: ArcGauge's
// tone actually resolves to a distinct paint colour per tone, StatusBadge's
// new `primary` extension resolves to a real, distinct colour rather than
// falling through to an unstyled default, and BarRow's fill genuinely covers
// the percentage of its track that `pct` asked for — not just a `width`
// string that happens to say so.
{
	const { context, page, errors } = await open('surface=console');
	await page.waitForSelector('[data-probe="arc-success"] svg circle');

	const measured = await page.evaluate(
		({ tones, statuses }) => {
			const arc = Object.fromEntries(
				tones.map((tone) => {
					const svg = document.querySelector(`[data-probe="arc-${tone}"] svg`);
					const fillArc = svg.querySelectorAll('circle')[1];
					return [tone, getComputedStyle(fillArc).stroke];
				})
			);

			const badge = Object.fromEntries(
				statuses.map((status) => {
					const root = document.querySelector(`[data-probe="badge-${status}"]`);
					return [
						status,
						{
							chip: getComputedStyle(root.querySelector('.ds-chip')).color,
							icon: getComputedStyle(root.querySelector('.ds-status-icon')).color
						}
					];
				})
			);

			const barRoot = document.querySelector('[data-probe="bar-row"]');
			const track = barRoot.querySelector('.grid > span:nth-child(2)');
			const fill = track.querySelector('span');
			const trackRect = track.getBoundingClientRect();
			const fillRect = fill.getBoundingClientRect();

			return {
				arc,
				badge,
				bar: { trackWidth: trackRect.width, fillWidth: fillRect.width }
			};
		},
		{ tones: ['success', 'warning', 'error'], statuses: ['success', 'warning', 'error', 'info', 'neutral', 'primary'] }
	);

	// This package's palette is OKLCH (README's non-negotiable colour space),
	// and Chromium serialises a resolved computed colour back in whichever
	// function the specified value used — so a genuinely resolved value here
	// reads `oklch(...)`, not `rgb(...)`. Either is a real colour; only the
	// literal unresolved `var(--…)` string is the failure this guards.
	const isResolvedColour = (value) => typeof value === 'string' && !value.includes('var(');

	for (const tone of ['success', 'warning', 'error']) {
		check(
			`ArcGauge ${tone}: stroke resolves to a real colour, not the unresolved var()`,
			isResolvedColour(measured.arc[tone]),
			measured.arc[tone]
		);
	}
	check(
		'ArcGauge: the three tones resolve to three visibly different colours',
		new Set(Object.values(measured.arc)).size === 3,
		JSON.stringify(measured.arc)
	);

	for (const status of ['success', 'warning', 'error', 'info', 'neutral', 'primary']) {
		check(
			`StatusBadge ${status}: chip ink resolves to a real colour`,
			isResolvedColour(measured.badge[status].chip),
			measured.badge[status].chip
		);
		check(
			`StatusBadge ${status}: status icon ink resolves to a real colour`,
			isResolvedColour(measured.badge[status].icon),
			measured.badge[status].icon
		);
	}
	check(
		"StatusBadge primary: resolves to a colour distinct from every shared-vocabulary state's",
		!['success', 'warning', 'error', 'info', 'neutral'].some(
			(status) => measured.badge[status].chip === measured.badge.primary.chip
		),
		JSON.stringify(measured.badge)
	);

	const ratio = measured.bar.fillWidth / measured.bar.trackWidth;
	check(
		'BarRow: fill width resolves to ~42% of its track for pct=42',
		Math.abs(ratio - 0.42) < 0.02,
		`${(ratio * 100).toFixed(1)}% (${measured.bar.fillWidth}px / ${measured.bar.trackWidth}px)`
	);

	check('console primitives: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── Nested navigation ───────────────────────────────────────────────────────
// Four claims, none of which jsdom can make. The indent geometry and the guide
// border are layout facts and jsdom has no layout. The chevron's rotation is a
// resolved `transform`, and jsdom returns the unresolved literal. Whether a
// fifteen-row tree fits a 360px drawer is a question only an engine answers.
//
// The overflow check is a DOM WALK rather than `documentElement.scrollWidth`,
// and the difference is not pedantry: the nav is `overflow-y: auto`, which
// computes `overflow-x` to `auto` as well, so a child wider than the rail
// becomes a scrollbar INSIDE the nav and the document-level number never moves.
// That is the same blindness #5 was hiding behind, one component along, so the
// element-by-element measurement is the assertion and the naive number is
// printed beside it, unasserted, for contrast.
{
	// The rail at rest, wide. The tree is open with nothing clicked.
	{
		const { context, page, errors } = await open('surface=nested');
		await page.waitForSelector('.ds-nav-branch');

		const measured = await page.evaluate(() => {
			const branch = document.querySelector('.ds-nav-branch');
			const parentLink = branch.querySelector('.ds-nav-item');
			const control = branch.querySelector('[data-ds-nav-disclosure]');
			const panel = document.getElementById(control.getAttribute('aria-controls'));
			const child = panel.querySelector('.ds-nav-item');
			const parentLabel = parentLink.querySelector('span:not(.ds-nav-indicator)');
			const childLabel = child.querySelector('span');
			const panelStyle = getComputedStyle(panel);
			return {
				expanded: control.getAttribute('aria-expanded'),
				panelDisplay: panelStyle.display,
				chevronTransform: getComputedStyle(control.querySelector('svg')).transform,
				parentLabelLeft: parentLabel.getBoundingClientRect().left,
				childLabelLeft: childLabel.getBoundingClientRect().left,
				childRight: child.getBoundingClientRect().right,
				railRight: document.querySelector('.ds-shell-rail').getBoundingClientRect().right,
				activeChildren: panel.querySelectorAll('[aria-current="page"]').length,
				// Scoped to the WHOLE nav, deliberately. The panel-scoped count above
				// cannot see the parent link, which sits outside it — so it was
				// structurally incapable of catching the parent and its own child both
				// claiming to be the page, which is exactly what shipped in 2026.8.1.
				activeRows: document.querySelectorAll('.ds-nav [aria-current="page"]').length,
				activeTints: document.querySelectorAll('.ds-nav [data-active="true"]').length,
				indicators: document.querySelectorAll('.ds-nav .ds-nav-indicator').length
			};
		});

		// Derived-by-default, proved where it counts: first paint, no click.
		check(
			'nested: the group holding the current page is open on first paint',
			measured.expanded === 'true' && measured.panelDisplay !== 'none',
			`aria-expanded=${measured.expanded}, display ${measured.panelDisplay}`
		);
		check(
			'nested: exactly one child is marked the current page',
			measured.activeChildren === 1,
			`${measured.activeChildren} rows carry aria-current`
		);
		// The claim the panel-scoped check above cannot make. Two elements carrying
		// aria-current="page" is an ARIA defect on its own, and two tints plus two
		// edge bars leave the rail unable to say where you are.
		check(
			'nested: exactly ONE row in the whole nav claims to be the page',
			measured.activeRows === 1 && measured.activeTints === 1 && measured.indicators === 1,
			`aria-current ${measured.activeRows}, data-active ${measured.activeTints}, indicators ${measured.indicators}`
		);
		// The rotation IS the open state for a sighted user. A class-name check
		// passes while the transform is dead; the resolved matrix cannot.
		check(
			'nested: the open chevron is actually rotated',
			measured.chevronTransform !== 'none' && measured.chevronTransform !== '',
			measured.chevronTransform
		);
		// The alignment the CSS comment claims, measured rather than argued.
		check(
			'nested: a child label lines up under its parent’s',
			Math.abs(measured.childLabelLeft - measured.parentLabelLeft) < 1,
			`child ${measured.childLabelLeft.toFixed(1)}px vs parent ${measured.parentLabelLeft.toFixed(1)}px`
		);
		check(
			'nested: a child row stays inside the rail',
			measured.childRight <= measured.railRight + 0.5,
			`child right ${measured.childRight.toFixed(1)}px vs rail right ${measured.railRight.toFixed(1)}px`
		);
		check('nested: no page error', errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// A label, a badge and a chevron share the rail's width, and the label is the
	// content: it is never clipped. An icon badge also leaves it on one line.
	{
		const { context, page } = await open('surface=badges');
		await page.waitForSelector('.ds-nav-branch');
		const rows = await page.evaluate(() =>
			[...document.querySelectorAll('.ds-nav-branch')].map((branch) => {
				const link = branch.querySelector('.ds-nav-item');
				const label = link.querySelector('.ds-nav-label');
				const badge = link.querySelector('.ds-nav-badge');
				const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
				return {
					text: label.textContent,
					clipped: label.scrollWidth > label.clientWidth,
					ellipsis: getComputedStyle(label).textOverflow === 'ellipsis',
					lines: Math.round(label.getBoundingClientRect().height / lineHeight),
					iconBadge: badge.hasAttribute('data-icon'),
					badgeName: badge.getAttribute('aria-label'),
					badgeTitle: badge.getAttribute('title'),
					glyph: badge.querySelector('svg')?.getBoundingClientRect().width ?? null,
					rail: document.querySelector('.ds-shell-rail').getBoundingClientRect().width,
					chevron: branch.querySelector('[data-ds-nav-disclosure]').getBoundingClientRect().width
				};
			})
		);
		for (const row of rows) {
			check(
				`rail badge: "${row.text}" is not clipped beside its ${row.iconBadge ? 'icon' : 'text'} badge and chevron`,
				!row.clipped && !row.ellipsis,
				`scrollWidth > clientWidth: ${row.clipped}, ellipsis: ${row.ellipsis}, ${row.lines} line(s), rail ${row.rail}px`
			);
		}
		const [icon, text] = rows;
		check(
			'rail badge: the icon form is a 12px glyph with a tooltip and an aria-label, and leaves the label on one line',
			icon.iconBadge && icon.glyph === 12 && icon.badgeName === 'Only you' && icon.badgeTitle === 'Only you' && icon.lines === 1,
			JSON.stringify(icon)
		);
		check(
			'rail badge: the plain-string form still renders as a text chip',
			!text.iconBadge && text.badgeName === null,
			JSON.stringify(text)
		);
		await context.close();
	}

	// The phone. 360px is where a nested tree breaks if it is going to.
	for (const width of [360, 320]) {
		const { context, page } = await open('surface=nested', { width, height: 780 });
		await page.click('[data-testid="ds-shell-menu"]');
		await page.waitForSelector('[data-testid="ds-shell-drawer"]');
		await page.waitForSelector('.ds-nav-branch [data-ds-nav-disclosure]');
		// The drawer slides in from translateX(-100%), so a walk taken on the
		// frame after the click reports the entire drawer subtree as off-canvas —
		// 82 "offenders" that are the animation, not the layout. Measuring the
		// SETTLED box is the whole claim; this is what makes the number mean
		// something rather than being tuned around.
		await page.waitForFunction(() =>
			document.getAnimations().every((animation) => animation.timeline instanceof DocumentTimeline ? animation.playState !== 'running' : true)
		);

		// The drawer overlays the page: a utility on the same element (`relative`,
		// `sticky`) outranks the base-layer `position: fixed` and leaves it in
		// flow, squeezing the bar beside it.
		const drawer = await page.evaluate(() => {
			const rail = document.querySelector('.ds-shell-rail');
			return {
				position: getComputedStyle(rail).position,
				barWidth: document.querySelector('.ds-shell-bar').getBoundingClientRect().width
			};
		});
		check(
			`nested @ ${width}px: the open drawer is position:fixed and the bar keeps the full width`,
			drawer.position === 'fixed' && Math.round(drawer.barWidth) === width,
			`position ${drawer.position}, bar ${Math.round(drawer.barWidth)}px of ${width}px`
		);

		const measured = await page.evaluate((viewport) => {
			// Every element in the document, not the document's own scrollWidth: a
			// scroll container hides its contents' overflow from the naive check,
			// and the nav is one.
			const offenders = [];
			for (const el of document.querySelectorAll('body *')) {
				const rect = el.getBoundingClientRect();
				if (rect.width === 0 && rect.height === 0) continue;
				if (rect.right > viewport + 0.5 || rect.left < -0.5) {
					offenders.push({
						tag: el.tagName.toLowerCase(),
						cls: (el.getAttribute('class') ?? '').slice(0, 60),
						left: Math.round(rect.left),
						right: Math.round(rect.right)
					});
				}
			}
			const nav = document.querySelector('.ds-nav');
			const drawer = document.querySelector('[data-testid="ds-shell-drawer"]');
			const control = document.querySelector('.ds-nav-branch [data-ds-nav-disclosure]');
			return {
				offenders: offenders.slice(0, 6),
				offenderCount: offenders.length,
				navScrollsSideways: nav.scrollWidth > nav.clientWidth,
				drawerWidth: drawer.getBoundingClientRect().width,
				documentScroll: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
				childrenVisible: document.querySelectorAll('.ds-nav-children:not([hidden]) .ds-nav-item')
					.length,
				controlHit: control.getBoundingClientRect().width
			};
		}, width);

		check(
			`nested @${width}px: nothing in the document exceeds the viewport`,
			measured.offenderCount === 0,
			measured.offenderCount === 0
				? `0 offenders (drawer ${measured.drawerWidth.toFixed(0)}px)`
				: `${measured.offenderCount}: ${JSON.stringify(measured.offenders)}`
		);
		// The half a DOM walk alone would miss: contained overflow is still
		// sideways scroll, it is just scoped to a box.
		check(
			`nested @${width}px: the nav itself does not scroll sideways`,
			!measured.navScrollsSideways,
			`nav scrollWidth vs clientWidth: ${measured.navScrollsSideways ? 'scrolls' : 'fits'}`
		);
		check(
			`nested @${width}px: the drawer renders the tree, open`,
			measured.childrenVisible > 0,
			`${measured.childrenVisible} disclosed rows`
		);
		checks.push({
			name: `nested @${width}px: document-level check (the blind one)`,
			ok: true,
			detail: `documentElement.scrollWidth ${measured.documentScroll} vs innerWidth ${measured.innerWidth}`
		});
		await context.close();
	}

	// Keyboard activation, driven for real. jsdom does not implement a button's
	// activation behaviour, so no unit test there can prove Enter or Space opens
	// the group — it can only assert the element is a `<button>` and trust the
	// platform. This is where the platform actually is.
	for (const key of ['Enter', 'Space']) {
		const { context, page } = await open('surface=nested');
		await page.waitForSelector('.ds-nav-branch');
		// The second branch is the one that starts CLOSED, so an open is observable.
		const control = page.locator('[data-ds-nav-disclosure]').nth(1);
		await control.focus();
		const before = await control.getAttribute('aria-expanded');
		await page.keyboard.press(key);
		await page.waitForTimeout(100);
		const after = await control.getAttribute('aria-expanded');

		check(
			`nested: ${key} on the chevron opens the group`,
			before === 'false' && after === 'true',
			`aria-expanded ${before} → ${after}`
		);
		await context.close();
	}

	// Escape from inside an open group, in a real engine: it must close the group
	// and put focus back on the control, not strand the caret on a row that has
	// just been hidden. jsdom agrees, but jsdom also has no notion of what is
	// actually focusable, so the claim is worth making where it is real.
	{
		const { context, page } = await open('surface=nested');
		await page.waitForSelector('.ds-nav-children:not([hidden]) .ds-nav-item');
		await page.locator('.ds-nav-children:not([hidden]) .ds-nav-item').first().focus();
		await page.keyboard.press('Escape');
		await page.waitForTimeout(100);

		const measured = await page.evaluate(() => ({
			expanded: document
				.querySelector('.ds-nav-branch [data-ds-nav-disclosure]')
				?.getAttribute('aria-expanded'),
			focusIsControl:
				document.activeElement === document.querySelector('.ds-nav-branch [data-ds-nav-disclosure]'),
			focusTag: document.activeElement?.tagName.toLowerCase()
		}));

		check(
			'nested: Escape inside an open group closes it and returns focus to the control',
			measured.expanded === 'false' && measured.focusIsControl,
			`aria-expanded ${measured.expanded}, focus on <${measured.focusTag}>`
		);
		await context.close();
	}

	// Reduced motion. The chevron's rotation is how the open state reads for a
	// sighted user, so the reduced-motion rule has to kill the TRANSITION without
	// killing the transform — suppress both and the control stops saying anything.
	// Neither half is visible to jsdom or to a compiled-CSS gate: one is a media
	// query, the other a resolved matrix.
	for (const motion of ['no-preference', 'reduce']) {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			reducedMotion: motion
		});
		const page = await context.newPage();
		await page.goto(`http://127.0.0.1:${PORT}/index.html?surface=nested`, { waitUntil: 'load' });
		await page.waitForSelector('[data-ds-nav-disclosure] svg');

		const measured = await page.evaluate(() => {
			const style = getComputedStyle(document.querySelector('[data-ds-nav-disclosure] svg'));
			return { duration: style.transitionDuration, transform: style.transform };
		});

		const wantsStill = motion === 'reduce';
		check(
			`nested, prefers-reduced-motion: ${motion}: the chevron ${wantsStill ? 'does not animate' : 'animates'}`,
			wantsStill ? measured.duration === '0s' : parseFloat(measured.duration) > 0,
			`transition-duration ${measured.duration}`
		);
		check(
			`nested, prefers-reduced-motion: ${motion}: the open state still reads off the transform`,
			measured.transform !== 'none' && measured.transform !== '',
			measured.transform
		);
		await context.close();
	}

	// The collapse toggle is the sidebar's own, in its head, on its top and above
	// the nav; the brand beside it aligned on the open rail
	// and centred on the slim one. Geometry, so only a real layout can say.
	{
		const { context, page } = await open('surface=nested&collapsible=1');
		await page.waitForSelector('.ds-shell-rail');
		const read = () =>
			page.evaluate(() => {
				const r = (el) => el.getBoundingClientRect();
				const rail = document.querySelector('.ds-shell-rail');
				const bar = document.querySelector('header.ds-shell-bar');
				const toggle = document.querySelector('[data-testid="ds-rail-collapse"]');
				const nav = rail.querySelector('nav');
				const brand = rail.querySelector('a[aria-label]');
				const mark = brand.querySelector('span, svg, img') ?? brand;
				return {
					inRail: rail.contains(toggle) && !bar.contains(toggle),
					aboveNav: r(toggle).bottom <= r(nav).top + 1,
					atRailTop: r(toggle).top - r(rail).top < 80,
					withinRail: r(toggle).left >= r(rail).left && r(toggle).right <= r(rail).right,
					toggleCentreOffset: Math.abs((r(toggle).left + r(toggle).right) / 2 - (r(rail).left + r(rail).right) / 2),
					brandCentreOffset: Math.abs((r(brand).left + r(brand).right) / 2 - (r(rail).left + r(rail).right) / 2),
					markLeft: r(mark).left - r(rail).left,
					barHasToggle: !!bar.querySelector('[data-testid="ds-rail-collapse"]')
				};
			});
		const open1 = await read();
		check(
			'collapse toggle: on the sidebar, at its top above the nav, nothing of it in the top bar',
			open1.inRail && open1.aboveNav && open1.atRailTop && open1.withinRail && !open1.barHasToggle,
			`in rail ${open1.inRail}, above nav ${open1.aboveNav}, at top ${open1.atRailTop}`
		);
		check(
			'expanded rail: the brand aligns to the rail padding',
			open1.markLeft >= 12 && open1.markLeft <= 20,
			`mark ${open1.markLeft.toFixed(0)}px from the rail edge`
		);
		await page.screenshot({ path: 'harness/dist/rail-toggle-expanded.png', clip: { x: 0, y: 0, width: 900, height: 600 } });
		await page.click('[data-testid="ds-rail-collapse"]');
		await page.waitForFunction(
			() => document.querySelector('.ds-shell-rail')?.dataset.collapsed === 'true'
		);
		await page.waitForFunction(() =>
			document.getAnimations().every((animation) => animation.timeline instanceof DocumentTimeline ? animation.playState !== 'running' : true)
		);
		await page.mouse.move(700, 400);
		const slim = await read();
		check(
			'collapsed rail: the brand is centred on the slim rail',
			slim.brandCentreOffset <= 1.5,
			`brand centre ${slim.brandCentreOffset.toFixed(1)}px off the rail centre`
		);
		check(
			'collapsed rail: the toggle is centred on the slim rail, still on its top',
			slim.inRail && slim.aboveNav && slim.atRailTop && slim.withinRail && slim.toggleCentreOffset <= 1.5,
			`toggle centre ${slim.toggleCentreOffset.toFixed(1)}px off the rail centre`
		);
		await page.screenshot({ path: 'harness/dist/rail-toggle-collapsed.png', clip: { x: 0, y: 0, width: 900, height: 600 } });
		await context.close();
	}

	// The bar: the breadcrumbs on the left, then from
	// the far right the account, the day/night toggle, (alerts,) the report and a
	// SMALL search. Left to right the controls therefore run search, report,
	// theme, account. Geometry, so only a real layout can say.
	{
		const { context, page } = await open('collapsible=1');
		await page.waitForSelector('[data-testid="ds-shell-search"]');
		const x = await page.evaluate(() => {
			const left = (sel) => document.querySelector(sel)?.getBoundingClientRect();
			const crumbs = left('[data-testid="ds-shell-title"]');
			const search = left('[data-testid="ds-shell-search"]');
			const report = left('[data-testid="ds-shell-report"]');
			const theme = left('[data-testid="ds-shell-theme"]');
			const account = left('button[aria-label="Account"]') ?? left('[data-testid="identity"]');
			return {
				crumbsRight: crumbs?.right,
				search: search && { left: search.left, right: search.right, width: search.width },
				reportLeft: report?.left,
				themeLeft: theme?.left,
				accountLeft: account?.left,
				barRight: document.querySelector('header.ds-shell-bar').getBoundingClientRect().right
			};
		});
		check(
			'the bar runs breadcrumbs, then search, day/night, account from the left',
			x.crumbsRight <= x.search.left && (x.reportLeft === undefined || x.search.right <= x.reportLeft) && x.search.right <= x.themeLeft && (x.accountLeft === undefined || x.themeLeft < x.accountLeft),
			JSON.stringify(x)
		);
		check('the search is small, not a bar across the page', x.search.width <= 176, `${x.search.width.toFixed(0)}px wide`);
		await context.close();
	}

	// A collapsed rail renders no tree at all, and the parent stays a link. The
	// claim is about a real 3.5rem column, so it is measured here rather than
	// asserted off a class name.
	{
		const { context, page } = await open('surface=nested&collapsible=1');
		await page.click('[data-testid="ds-rail-collapse"]');
		await page.waitForFunction(
			() => document.querySelector('.ds-shell-rail')?.dataset.collapsed === 'true'
		);
		// The rail's width transitions over 200ms; reading it on the next frame
		// reports 243px and reads like the collapse never happened.
		await page.waitForFunction(() =>
			document.getAnimations().every((animation) => animation.timeline instanceof DocumentTimeline ? animation.playState !== 'running' : true)
		);

		const measured = await page.evaluate(() => ({
			railWidth: document.querySelector('.ds-shell-rail').getBoundingClientRect().width,
			branches: document.querySelectorAll('.ds-nav-branch').length,
			controls: document.querySelectorAll('[data-ds-nav-disclosure]').length,
			childRows: document.querySelectorAll('.ds-nav-children .ds-nav-item').length,
			parentStillLinks: !!document.querySelector('.ds-nav-item[href="#/education"]')
		}));

		check(
			'nested, collapsed rail: no disclosure control and no child rows',
			measured.branches === 0 && measured.controls === 0 && measured.childRows === 0,
			`branches ${measured.branches}, controls ${measured.controls}, child rows ${measured.childRows} at ${measured.railWidth.toFixed(0)}px`
		);
		check(
			'nested, collapsed rail: the parent is still a link to its own page',
			measured.parentStillLinks,
			`parent link present: ${measured.parentStillLinks}`
		);
		await context.close();
	}

	// A collapsed rail peeks: wider while the pointer rests on it, the page not
	// moving, and slim again when it leaves. Widths and positions, so only a
	// real layout can say.
	{
		const { context, page } = await open('surface=nested&collapsible=1');
		await page.click('[data-testid="ds-rail-collapse"]');
		await page.waitForFunction(
			() => document.querySelector('.ds-shell-rail')?.dataset.collapsed === 'true'
		);
		await page.mouse.move(700, 400);
		const settle = () =>
			page.waitForFunction(() =>
				document.getAnimations().every((animation) => animation.timeline instanceof DocumentTimeline ? animation.playState !== 'running' : true)
			);
		await settle();
		const read = () =>
			page.evaluate(() => ({
				rail: document.querySelector('.ds-shell-rail').getBoundingClientRect().width,
				mainLeft: document.querySelector('#ds-main').getBoundingClientRect().left,
				rows: [...document.querySelectorAll('.ds-shell-rail nav a, .ds-shell-rail-foot a')]
					.map((row) => `${row.getBoundingClientRect().top}:${row.getBoundingClientRect().left}`)
					.join(' '),
				peek: document.querySelector('.ds-shell-rail').dataset.peek === 'true'
			}));
		const slim = await read();
		await page.mouse.move(20, 300);
		await page.waitForFunction(() => document.querySelector('.ds-shell-rail').dataset.peek === 'true');
		await settle();
		const peeked = await read();
		await page.mouse.move(700, 400);
		await page.waitForFunction(() => !document.querySelector('.ds-shell-rail').dataset.peek);
		await settle();
		const after = await read();
		check(
			'collapsed rail peek: widens over the page without moving it, then slims again',
			peeked.rail > slim.rail * 3 && peeked.mainLeft === slim.mainLeft && after.rail === slim.rail,
			`rail ${slim.rail}px -> ${peeked.rail}px -> ${after.rail}px, content left ${slim.mainLeft} -> ${peeked.mainLeft}`
		);
		// The row under the pointer stays under it: a peek that moved the rows
		// sent a click to the row below the one aimed at (caspo#177).
		check(
			'collapsed rail peek: no nav row moves',
			peeked.rows === slim.rows && after.rows === slim.rows,
			`row top:left ${slim.rows} -> ${peeked.rows} -> ${after.rows}`
		);
		await context.close();
	}
}

// ── Page types ──────────────────────────────────────────────────────────────
// A route declares what it is (`reading`, `panel`, `tool`) and the shell owns
// every width, gutter and column that follows. Every claim is a resolved
// length measured with getBoundingClientRect against the engine's own layout,
// because jsdom reports every rect as zero and would pass against a build
// whose stylesheet was never imported. Window widths 1280, 1673 and 1920 are
// the laptop, the common desktop and the wide desktop; 390 is the phone. The
// rail is measured expanded and collapsed where the region it leaves decides
// the outcome (the reading aside's 66rem threshold is a REGION width, not a
// window's).
{
	const WIDTHS = [1280, 1673, 1920];
	const r2 = (n) => Math.round(n * 100) / 100;
	const near = (a, b, tolerance = 0.5) => Math.abs(a - b) <= tolerance;

	/** A page of the `pages` surface, settled: styles applied, fonts ready, columns registered. */
	const openPages = async (query, width, height = 900) => {
		const opened = await open(`surface=pages&${query}`, { width, height });
		// The pointer starts at the origin, over the rail, and a collapsed rail
		// peeks open under it; park it on the page's far corner.
		await opened.page.mouse.move(width - 2, height - 2);
		await opened.page.waitForSelector('.ds-page[data-page]');
		await opened.page.addStyleTag({ content: SETTLE });
		await opened.page.evaluate(() => document.fonts.ready);
		if (query.includes('collapsed=1')) {
			await opened.page.waitForSelector('.ds-shell-rail[data-collapsed="true"]');
		}
		return opened;
	};

	/** The geometry every claim below reads, from one pass over the settled page. */
	const readPage = (page) =>
		page.evaluate(() => {
			const rect = (el) => {
				if (!el) return null;
				const b = el.getBoundingClientRect();
				return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
			};
			const px = (value) => {
				const probe = document.createElement('div');
				probe.style.cssText = `position:absolute;visibility:hidden;width:${value}`;
				(document.querySelector(".ds-page") ?? document.body).appendChild(probe);
				const width = probe.getBoundingClientRect().width;
				probe.remove();
				return width;
			};
			const main = document.querySelector('[data-slot="app-shell-content"]');
			const frame = main.querySelector('.ds-page');
			const column = main.querySelector('.ds-page-main');
			const aside = main.querySelector('aside.ds-page-aside');
			const pane = main.querySelector('[data-testid="ds-page-pane"]');
			const fill = document.querySelector('[data-probe="tool-fill"]');
			const first = document.querySelector('[data-probe="page-first"]');
			const mainRect = rect(main);
			return {
				main: { ...mainRect, clientWidth: main.clientWidth, clientHeight: main.clientHeight, scrollHeight: main.scrollHeight, scrollWidth: main.scrollWidth },
				rail: rect(document.querySelector('.ds-shell-rail')),
				frame: rect(frame),
				frameAttrs: { page: frame.dataset.page, aside: frame.dataset.aside ?? null, fill: frame.hasAttribute('data-fill') },
				column: rect(column),
				columnPadding: {
					left: parseFloat(getComputedStyle(column).paddingLeft),
					right: parseFloat(getComputedStyle(column).paddingRight),
					bottom: parseFloat(getComputedStyle(column).paddingBottom)
				},
				aside: rect(aside),
				asideRule: aside ? { width: getComputedStyle(aside).borderInlineStartWidth, style: getComputedStyle(aside).borderInlineStartStyle } : null,
				pane: rect(pane),
				first: rect(first),
				fill: fill ? { ...rect(fill), scrollHeight: fill.scrollHeight, clientHeight: fill.clientHeight } : null,
				blocks: [...document.querySelectorAll('[data-probe="panel-block"]')].map((el) => rect(el)),
				readingBlocks: [...document.querySelectorAll('[data-probe="reading-block"]')].map((el) => {
					// The right-most pixel a line of text actually reaches, beside the box it sits in.
					const range = document.createRange();
					range.selectNodeContents(el);
					const lines = [...range.getClientRects()];
					return {
						right: el.getBoundingClientRect().right,
						textRight: Math.max(...lines.map((line) => line.right)),
						fontSize: parseFloat(getComputedStyle(el).fontSize)
					};
				}),
				tokens: {
					reading: px('var(--ds-page-reading)'),
					aside: px('var(--ds-page-aside)'),
					gap: px('var(--ds-page-aside-gap)'),
					panel: px('var(--ds-page-panel)'),
					pane: px('var(--ds-page-pane)'),
					paneFolded: px('var(--ds-page-pane-folded)'),
					railCollapsed: px('var(--ds-shell-rail-width-collapsed)'),
					railOpen: px('var(--ds-shell-rail-width)'),
					root: parseFloat(getComputedStyle(document.documentElement).fontSize)
				},
				location: ((el) => (el ? [...el.querySelectorAll('li')].map((li) => li.innerText.trim()).join(' › ') : null))(document.querySelector('[data-testid="ds-shell-title"]')),
				documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
			};
		});

	/** The gutter the page scale gives a region this wide: 1rem, 2rem from 40rem, 3rem from 64rem. */
	const gutterFor = (region, root) => (region >= 64 * root ? 3 * root : region >= 40 * root ? 2 * root : root);

	// ── Reading: one centred column, the aside beside it with the pair centred ──
	for (const width of WIDTHS) {
		for (const collapsed of [false, true]) {
			const where = `reading @${width}px, rail ${collapsed ? 'collapsed' : 'expanded'}`;
			const { context, page, errors } = await openPages(
				`type=reading&aside=1${collapsed ? '&collapsed=1' : ''}`,
				width
			);
			await page.waitForSelector('aside.ds-page-aside');
			const m = await readPage(page);
			const region = m.main.clientWidth;
			const mid = (m.main.left + m.main.right) / 2;
			const beside = m.aside.left > m.column.right;

			check(
				`${where}: the column is 44rem (704px)`,
				near(m.column.width, 704) && near(m.tokens.reading, 704),
				`column ${r2(m.column.width)}px, --ds-page-reading ${r2(m.tokens.reading)}px, region ${region}px`
			);
			check(
				`${where}: the content region begins at the rail's edge`,
				near(m.main.left, m.rail.right),
				`region left ${r2(m.main.left)}px, rail right ${r2(m.rail.right)}px`
			);
			check(
				`${where}: the aside ${region >= 1056 ? 'stands beside' : 'follows'} the column (region ${region}px, threshold 1056px)`,
				beside === region >= 1056,
				beside
					? `aside left ${r2(m.aside.left)}px, column right ${r2(m.column.right)}px`
					: `aside left ${r2(m.aside.left)}px = column left ${r2(m.column.left)}px, aside top ${r2(m.aside.top)}px, column bottom ${r2(m.column.bottom)}px`
			);
			if (beside) {
				const pairLeft = m.column.left;
				const pairRight = m.aside.right;
				check(
					`${where}: the pair (704 + 48 + 320) is centred in the region`,
					near(pairRight - pairLeft, 1072) &&
						near(m.aside.left - m.column.right, 48) &&
						near(m.aside.width, 320) &&
						near((pairLeft + pairRight) / 2, mid, 1),
					`pair ${r2(pairRight - pairLeft)}px, gap ${r2(m.aside.left - m.column.right)}px, aside ${r2(m.aside.width)}px, pair centre ${r2((pairLeft + pairRight) / 2)}px vs region centre ${r2(mid)}px`
				);
				check(
					`${where}: the aside's top aligns with the column's`,
					near(m.aside.top, m.column.top),
					`aside top ${r2(m.aside.top)}px, column top ${r2(m.column.top)}px`
				);
			} else {
				check(
					`${where}: the stacked aside keeps the column's left edge and sits below it`,
					near(m.aside.left, m.column.left) && m.aside.top >= m.column.bottom - 0.5,
					`aside left ${r2(m.aside.left)}px vs column ${r2(m.column.left)}px, aside top ${r2(m.aside.top)}px vs column bottom ${r2(m.column.bottom)}px`
				);
				check(
					`${where}: the column alone is centred in the region`,
					near((m.column.left + m.column.right) / 2, mid, 1),
					`column centre ${r2((m.column.left + m.column.right) / 2)}px vs region centre ${r2(mid)}px`
				);
			}
			check(
				`${where}: every text block ends at the column's one right edge (20px, 14px and 12px type)`,
				m.readingBlocks.length === 3 &&
					m.readingBlocks.every((b) => near(b.right, m.column.right) && b.textRight <= m.column.right + 0.5),
				m.readingBlocks
					.map((b) => `${b.fontSize}px box ${r2(b.right)} text ${r2(b.textRight)}`)
					.join(' / ') + ` vs column right ${r2(m.column.right)}px`
			);
			check(`${where}: no page error`, errors.length === 0, JSON.stringify(errors));
			await context.close();
		}
	}

	// A reading page with no aside: the column alone, centred, whatever the window.
	for (const width of WIDTHS) {
		const { context, page } = await openPages('type=reading', width);
		const m = await readPage(page);
		check(
			`reading @${width}px, no aside: the column is 704px and centred`,
			near(m.column.width, 704) &&
				near((m.column.left + m.column.right) / 2, (m.main.left + m.main.right) / 2, 1) &&
				m.aside === null,
			`column ${r2(m.column.width)}px, centre ${r2((m.column.left + m.column.right) / 2)}px vs region ${r2((m.main.left + m.main.right) / 2)}px`
		);
		await context.close();
	}

	// ── Panel: the pane flush against the rail, the content beside it ───────────
	for (const width of WIDTHS) {
		for (const collapsed of [false, true]) {
			const where = `panel @${width}px, rail ${collapsed ? 'collapsed' : 'expanded'}`;
			const { context, page, errors } = await openPages(
				`type=panel&pane=1${collapsed ? '&collapsed=1' : ''}`,
				width
			);
			await page.waitForSelector('[data-testid="ds-page-pane"]');
			const m = await readPage(page);
			const region = m.main.clientWidth;
			const gutter = gutterFor(region, m.tokens.root);

			check(
				`${where}: the pane's left edge is the rail's right edge, no gap`,
				near(m.pane.left, m.rail.right),
				`pane left ${r2(m.pane.left)}px, rail right ${r2(m.rail.right)}px`
			);
			check(
				`${where}: the pane is as wide as the rail's width token (15.5rem), even beside a collapsed rail`,
				near(m.pane.width, m.tokens.railOpen) && near(m.pane.width, 248),
				`pane ${r2(m.pane.width)}px, token ${r2(m.tokens.railOpen)}px, rail now ${r2(m.rail.width)}px`
			);
			check(
				`${where}: the content's first block starts at the pane's right edge plus the gutter`,
				near(m.first.left, m.pane.right + gutter) && near(m.columnPadding.left, gutter),
				`first block left ${r2(m.first.left)}px = pane right ${r2(m.pane.right)}px + ${r2(m.columnPadding.left)}px (scale gives ${gutter}px at a ${region}px region)`
			);
			const available = region - m.pane.width - 2 * gutter;
			const cap = Math.min(832, available);
			check(
				`${where}: every block is no wider than 52rem (832px)`,
				near(m.tokens.panel, 832) &&
					m.blocks.length === 3 &&
					[m.first, ...m.blocks].every((b) => near(b.width, cap, 1)),
				`blocks ${[m.first, ...m.blocks].map((b) => r2(b.width)).join(' / ')}px vs min(832, ${r2(available)}) = ${r2(cap)}px`
			);
			check(
				`${where}: the frame is the region's height and the page does not scroll`,
				near(m.frame.height, m.main.clientHeight) && m.main.scrollHeight <= m.main.clientHeight,
				`frame ${r2(m.frame.height)}px, region ${m.main.clientHeight}px, scrollHeight ${m.main.scrollHeight}px`
			);
			check(
				`${where}: the bar names the pane's location, since the nav has no row`,
				m.location === 'Sections › Section A',
				`bar: ${JSON.stringify(m.location)}`
			);
			check(`${where}: no page error`, errors.length === 0, JSON.stringify(errors));
			await context.close();
		}
	}

	// The pane folds to the rail's collapsed width, and the content stays one gutter beside it.
	{
		const { context, page } = await openPages('type=panel&pane=1', 1673);
		await page.waitForSelector('[data-testid="ds-page-pane"]');
		await page.click('[data-probe="pane-fold"]');
		await page.waitForSelector('[data-testid="ds-page-pane"][data-folded="true"]');
		const m = await readPage(page);
		const gutter = gutterFor(m.main.clientWidth, m.tokens.root);
		check(
			'panel @1673px, folded: the pane is the rail\'s collapsed width (3.5rem) and still flush',
			near(m.pane.width, m.tokens.railCollapsed) && near(m.pane.width, 56) && near(m.pane.left, m.rail.right),
			`pane ${r2(m.pane.width)}px, collapsed-rail token ${r2(m.tokens.railCollapsed)}px, pane left ${r2(m.pane.left)}px vs rail right ${r2(m.rail.right)}px`
		);
		check(
			'panel @1673px, folded: the content follows the pane, one gutter beside it',
			near(m.first.left, m.pane.right + gutter),
			`first block left ${r2(m.first.left)}px vs pane right ${r2(m.pane.right)}px + ${gutter}px`
		);
		await context.close();
	}

	// The pane is a column from 64rem of WINDOW and a sheet below it.
	for (const [width, column] of [
		[1024, true],
		[1023, false]
	]) {
		const { context, page } = await openPages('type=panel&pane=1', width);
		await page.waitForSelector(
			column ? '[data-testid="ds-page-pane"]' : '[data-testid="ds-page-pane-open"]'
		);
		const seen = await page.evaluate(() => ({
			pane: document.querySelector('[data-testid="ds-page-pane"]') !== null,
			opener: document.querySelector('[data-testid="ds-page-pane-open"]') !== null
		}));
		check(
			`panel @${width}px: the pane is a ${column ? 'column' : 'sheet opened from the bar'} (breakpoint 1024px)`,
			seen.pane === column && seen.opener === !column,
			`pane in page ${seen.pane}, bar opener ${seen.opener}`
		);
		await context.close();
	}

	// Phone: no pane in the page; the bar's button opens it as a sheet with the list.
	{
		const { context, page, errors } = await openPages('type=panel&pane=1', 390, 844);
		await page.waitForSelector('[data-testid="ds-page-pane-open"]');
		const before = await readPage(page);
		check(
			'panel @390px: there is no pane in the page',
			before.pane === null,
			`pane element ${before.pane === null ? 'absent' : 'present'}`
		);
		check(
			'panel @390px: the bar names the pane\'s location, as its trail',
			before.location === 'Sections › Section A',
			`bar: ${JSON.stringify(before.location)}`
		);
		await page.click('[data-testid="ds-page-pane-open"]');
		await page.waitForSelector('[role="dialog"] [data-probe="pane-item"]');
		const sheet = await page.evaluate(() => {
			const dialog = document.querySelector('[role="dialog"]');
			const items = [...dialog.querySelectorAll('[data-probe="pane-item"]')];
			const box = dialog.getBoundingClientRect();
			return {
				items: items.length,
				left: box.left,
				width: box.width,
				innerWidth,
				firstVisible: items[0].getBoundingClientRect().width > 0
			};
		});
		check(
			'panel @390px: the bar button opens a sheet with the 12-row list',
			sheet.items === 12 && sheet.firstVisible && sheet.left === 0 && sheet.width <= sheet.innerWidth,
			`${sheet.items} rows, sheet left ${sheet.left}px width ${sheet.width}px of ${sheet.innerWidth}px`
		);
		check('panel @390px: no page error', errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// ── Tool: the whole frame, the content filling it and scrolling inside itself ──
	for (const [width, height] of [
		[1280, 900],
		[1673, 1000],
		[1920, 1080],
		[1673, 560],
		[390, 844]
	]) {
		const where = `tool @${width}x${height}`;
		const { context, page } = await openPages('type=tool', width, height);
		await page.waitForSelector('[data-probe="tool-fill"]');
		const m = await readPage(page);
		const gutter = gutterFor(m.main.clientWidth, m.tokens.root);
		check(
			`${where}: <main> does not scroll, with a 200-row fill`,
			m.main.scrollHeight === m.main.clientHeight,
			`scrollHeight ${m.main.scrollHeight}px vs clientHeight ${m.main.clientHeight}px`
		);
		check(
			`${where}: the frame is exactly the content region's height`,
			near(m.frame.height, m.main.clientHeight) && near(m.frame.top, m.main.top),
			`frame ${r2(m.frame.height)}px at ${r2(m.frame.top)}px, region ${m.main.clientHeight}px at ${r2(m.main.top)}px`
		);
		check(
			`${where}: the fill's bottom edge sits one block-padding above the frame's bottom, and the 200 rows scroll inside it`,
			near(m.fill.bottom, m.frame.bottom - m.columnPadding.bottom) &&
				m.columnPadding.bottom > 0 &&
				m.fill.scrollHeight > m.fill.clientHeight,
			`fill bottom ${r2(m.fill.bottom)}px, frame bottom ${r2(m.frame.bottom)}px, padding ${m.columnPadding.bottom}px; fill scrollHeight ${m.fill.scrollHeight}px vs clientHeight ${m.fill.clientHeight}px`
		);
		check(
			`${where}: the content starts one gutter in from the region's edge`,
			near(m.first.left, m.main.left + gutter),
			`first block left ${r2(m.first.left)}px vs region left ${r2(m.main.left)}px + ${gutter}px`
		);
		await context.close();
	}

	// Filling is opt-in: three 400px blocks in a 900px window keep their height
	// and the frame scrolls, none crushed to make them fit.
	{
		const { context, page } = await openPages('type=tool&blocks=1', 1673, 900);
		await page.waitForSelector('[data-probe="tool-block"]');
		const m = await page.evaluate(() => {
			const column = document.querySelector('.ds-page-main');
			return {
				heights: [...document.querySelectorAll('[data-probe="tool-block"]')].map((el) => el.getBoundingClientRect().height),
				scrolls: column.scrollHeight > column.clientHeight,
				mainScrolls: document.querySelector('[data-slot="app-shell-content"]').scrollHeight > document.querySelector('[data-slot="app-shell-content"]').clientHeight
			};
		});
		check(
			'tool @1673x900: three 400px blocks keep their 400px; the frame scrolls and <main> does not',
			m.heights.length === 3 && m.heights.every((h) => near(h, 400)) && m.scrolls && !m.mainScrolls,
			`heights ${m.heights.map(r2).join(' / ')}px, content scrolls ${m.scrolls}, main scrolls ${m.mainScrolls}`
		);
		await context.close();
	}

	// A tool's aside: a column at the frame's right edge from 80rem of window,
	// a sheet from the bar below it. Rail expanded and collapsed.
	for (const width of WIDTHS) {
		for (const collapsed of [false, true]) {
			const where = `tool aside @${width}px, rail ${collapsed ? 'collapsed' : 'expanded'}`;
			const { context, page } = await openPages(
				`type=tool&aside=1${collapsed ? '&collapsed=1' : ''}`,
				width
			);
			await page.waitForSelector('aside.ds-page-aside');
			const m = await readPage(page);
			check(
				`${where}: the aside is flush with the frame's right edge and its full height`,
				(near(m.aside.right, m.frame.right) || m.frame.width > 84 * 16 + 28 * 16) && near(m.aside.top, m.frame.top) && near(m.aside.bottom, m.frame.bottom),
				`aside right ${r2(m.aside.right)}px / top ${r2(m.aside.top)}px / bottom ${r2(m.aside.bottom)}px vs frame ${r2(m.frame.right)}px / ${r2(m.frame.top)}px / ${r2(m.frame.bottom)}px`
			);
			check(
				`${where}: the aside has a left rule and a width between 20rem and 36rem`,
				m.asideRule.width === '1px' &&
					m.asideRule.style === 'solid' &&
					m.aside.width >= 320 - 0.5 &&
					m.aside.width <= 576 + 0.5,
				`rule ${m.asideRule.width} ${m.asideRule.style}, width ${r2(m.aside.width)}px, frame data-aside ${m.frameAttrs.aside}`
			);
			check(
				`${where}: <main> still does not scroll`,
				m.main.scrollHeight === m.main.clientHeight,
				`scrollHeight ${m.main.scrollHeight}px vs clientHeight ${m.main.clientHeight}px`
			);
			await context.close();
		}
	}

	// On an ultrawide window a tool's content stops at 84rem and the aside stands
	// against it, the pair centred: a short page reads as one region
	// (portcullis, radar-hooves/master-project#567). Below the cap nothing moves.
	for (const [width, capped] of [[2550, true], [1728, false]]) {
		const where = `tool aside @${width}px`;
		const { context, page } = await openPages('type=tool&aside=1', width);
		await page.waitForSelector('aside.ds-page-aside');
		const g = await page.evaluate(() => {
			const box = (s) => document.querySelector(s).getBoundingClientRect();
			const frame = box('.ds-page');
			const main = box('.ds-page-main');
			const aside = box('.ds-page-aside');
			return { left: main.left - frame.left, right: frame.right - aside.right, gap: aside.left - main.right, main: main.width, share: aside.width / (main.width + aside.width) };
		});
		check(
			capped
				? `${where}: the content stops at 84rem and the pair is centred in the frame`
				: `${where}: below the cap the content fills to the aside, flush at the edge`,
			capped ? Math.abs(g.main - 84 * 16) <= 1 && Math.abs(g.left - g.right) <= 1 && Math.abs(g.gap) <= 1 : g.right <= 1 && Math.abs(g.gap) <= 1,
			JSON.stringify(g)
		);
		if (capped) {
			check(`${where}: the aside takes about 30% of the content and aside (godswood#970/#1008, app-factory#251)`, g.share >= 0.27 && g.share <= 0.33, JSON.stringify(g));
		}
		await context.close();
	}

	// A pane beside an aside: the pane is flush against the rail, the content
	// between the two never claims the pane's width, and nothing overflows the
	// frame, wherever the layout gate judges (godswood, radar-hooves/master-project#567).
	for (const width of [2550, 1728, 411]) {
		const where = `panel pane + aside @${width}px`;
		const { context, page } = await openPages('type=panel&pane=1&aside=1', width, width === 411 ? 844 : 900);
		const g = await page.evaluate(() => {
			const box = (s) => document.querySelector(s)?.getBoundingClientRect();
			const frame = box('.ds-page');
			const main = box('.ds-page-main');
			const pane = box('.ds-page-pane');
			const aside = box('aside.ds-page-aside');
			const el = document.querySelector('.ds-page-main');
			return {
				frame: [frame.left, frame.right],
				pane: pane && [pane.left, pane.right],
				main: [main.left, main.right],
				aside: aside && [aside.left, aside.right],
				mainOverflow: el.scrollWidth - el.clientWidth,
				documentOverflow: document.documentElement.scrollWidth - innerWidth
			};
		});
		const columns = g.pane !== null && g.aside !== null;
		check(
			`${where}: no sideways scroll on the content or the document`,
			g.mainOverflow <= 0 && g.documentOverflow <= 0,
			JSON.stringify(g)
		);
		if (width >= 1280) {
			check(
				`${where}: pane flush with the frame's left edge, content between pane and aside, aside inside the frame`,
				columns &&
					near(g.pane[0], g.frame[0]) &&
					g.main[0] >= g.pane[1] - 1 &&
					g.aside[0] >= g.main[1] - 1 &&
					g.aside[1] <= g.frame[1] + 1,
				JSON.stringify(g)
			);
		}
		await context.close();
	}

	for (const [width, columnExpected] of [
		[1280, true],
		[1279, false],
		[1024, false],
		[390, false]
	]) {
		const where = `tool aside @${width}px`;
		const { context, page, errors } = await openPages('type=tool&aside=1', width, width === 390 ? 844 : 900);
		await page.waitForSelector(
			columnExpected ? 'aside.ds-page-aside' : '[data-testid="ds-page-aside-open"]'
		);
		const seen = await page.evaluate(() => ({
			aside: document.querySelector('aside.ds-page-aside') !== null,
			opener: document.querySelector('[data-testid="ds-page-aside-open"]') !== null
		}));
		check(
			`${where}: the aside is ${columnExpected ? 'a column' : 'gone from the page, opened from the bar'} (breakpoint 1280px)`,
			seen.aside === columnExpected && seen.opener === !columnExpected,
			`aside in page ${seen.aside}, bar opener ${seen.opener}`
		);
		if (!columnExpected) {
			await page.click('[data-testid="ds-page-aside-open"]');
			await page.waitForSelector('[role="dialog"]');
			const sheet = await page.evaluate(() => {
				const dialog = document.querySelector('[role="dialog"]');
				const box = dialog.getBoundingClientRect();
				return {
					hasAside: dialog.textContent.includes('What stands beside the page.'),
					right: box.right,
					innerWidth
				};
			});
			check(
				`${where}: the bar button opens the aside as a sheet on the right`,
				sheet.hasAside && near(sheet.right, sheet.innerWidth),
				`sheet carries the aside ${sheet.hasAside}, right edge ${r2(sheet.right)}px of ${sheet.innerWidth}px`
			);
		}
		check(`${where}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// ── Phone: nothing scrolls sideways, whatever the type ──────────────────────
	// The content region is its own scroller, so the document-level number is
	// blind to it (the #5 defect); both are read.
	for (const query of [
		'type=reading',
		'type=reading&aside=1',
		'type=panel&pane=1',
		'type=tool',
		'type=tool&aside=1'
	]) {
		const { context, page } = await openPages(query, 390, 844);
		const m = await readPage(page);
		check(
			`phone @390px, ${query}: no sideways scroll on the document or on the content region`,
			m.documentOverflow <= 0 && m.main.scrollWidth - m.main.clientWidth <= 0,
			`document +${m.documentOverflow}px, [data-slot=app-shell-content] scrollWidth ${m.main.scrollWidth}px vs clientWidth ${m.main.clientWidth}px`
		);
		await context.close();
	}

	// ── Large screens ───────────────────────────────────────────────────────────
	// Past 2560px the root size grows, so type and the column grow with the
	// screen; at 1440px and 2560px nothing moves. Only an engine resolves rem.
	{
		const read = async (width, height) => {
			const { context, page } = await openPages('type=reading', width, height);
			const m = await readPage(page);
			const out = { root: m.tokens.root, column: m.column.width, body: m.readingBlocks[1].fontSize };
			await context.close();
			return out;
		};
		const at1440 = await read(1440, 900);
		const at2560 = await read(2560, 1440);
		const at3840 = await read(3840, 2160);
		check(
			'large screens: nothing changes at or below 2560px',
			at1440.root === 16 && at2560.root === 16 && at1440.column === 704 && at2560.column === 704,
			`root ${at1440.root}px at 1440, ${at2560.root}px at 2560; column ${at1440.column}px / ${at2560.column}px`
		);
		check(
			'large screens: 3840px grows the root to 24px and the type with it',
			at3840.root === 24 && at3840.body === at2560.body * 1.5,
			`root ${at3840.root}px, block type ${at2560.body}px -> ${at3840.body}px`
		);
		check(
			'large screens: the reading column grows with the root (44rem = 1056px at 24px)',
			at3840.column === 1056,
			`column ${at2560.column}px at 2560, ${at3840.column}px at 3840`
		);
	}
}

// ── The content texture ─────────────────────────────────────────────────────
// Almost nothing this feature claims survives outside an engine. The picture is
// a resolved `background-image` — two `color-mix()` gradients over the app's own
// palette — so jsdom reports an empty string for it whether the stylesheet was
// imported or not. "Sits behind content" is a paint order. "Travels with the
// scroll" is `background-attachment`, which has no DOM trace whatsoever and can
// only be seen by scrolling and looking twice. "Does not print" is a media
// state. Every one of those is measured here.
{
	/** Read what the browser actually resolved on the shell's content region. */
	const readTexture = (page) =>
		page.evaluate(() => {
			const main = document.querySelector('#ds-main');
			const box = main.firstElementChild;
			const style = getComputedStyle(main);
			return {
				backgroundImage: style.backgroundImage,
				backgroundColor: style.backgroundColor,
				backgroundAttachment: style.backgroundAttachment,
				backgroundRepeat: style.backgroundRepeat,
				backgroundSize: style.backgroundSize,
				overflowY: style.overflowY,
				position: style.position,
				hasClass: main.classList.contains('ds-shell-texture'),
				attribute: main.getAttribute('data-texture'),
				children: main.children.length,
				boxBackgroundImage: getComputedStyle(box).backgroundImage,
				boxHasTexture: box.classList.contains('ds-shell-texture'),
				scrollable: main.scrollHeight - main.clientHeight,
				sideways: main.scrollWidth - main.clientWidth
			};
		});

	// ── It paints, and it paints on the region that scrolls ──────────────────
	{
		const { context, page } = await open('surface=texture&texture=grid');
		await page.waitForSelector('#ds-main');
		const on = await readTexture(page);

		check(
			'texture: a named texture resolves to two real gradient layers on the content region',
			on.backgroundImage !== 'none' &&
				(on.backgroundImage.match(/radial-gradient/g) ?? []).length === 2,
			`background-image ${on.backgroundImage.slice(0, 120)}…`
		);

		// The dead-affordance failure this package gates for everywhere else, in
		// its CSS-custom-property form: a var() chain that resolves to nothing
		// leaves the declaration invalid at computed-value time, and the element
		// silently paints no background at all. So the claim is that the inks
		// RESOLVED — no `var(` and no `color-mix(` survive in the computed value.
		check(
			'texture: both inks resolve through their var()/color-mix() fallbacks',
			!on.backgroundImage.includes('var(') && !on.backgroundImage.includes('color-mix('),
			`computed still contains var( ${on.backgroundImage.includes('var(')}, color-mix( ${on.backgroundImage.includes('color-mix(')}`
		);

		check(
			'texture: it travels with the content, not with the box (attachment: local, local)',
			on.backgroundAttachment === 'local, local',
			`background-attachment ${on.backgroundAttachment}, repeat ${on.backgroundRepeat}, size ${on.backgroundSize}`
		);

		// Which element carries it is the feature. The reading column is narrower
		// than the region, so a texture painted on the page frame would stop at
		// the column and read as a stripe rather than as the floor the page sits on.
		check(
			'texture: the scroller carries it and the page frame does not',
			on.hasClass &&
				on.attribute === 'grid' &&
				!on.boxHasTexture &&
				on.boxBackgroundImage === 'none',
			`main class ${on.hasClass}/attr ${on.attribute}, box class ${on.boxHasTexture}/image ${on.boxBackgroundImage}`
		);

		// A background rather than a layer: nothing was added to the flex column,
		// and the region is still the scroller it was.
		check(
			'texture: no element is added to the content region, and it still scrolls',
			on.children === 1 && on.overflowY === 'auto' && on.scrollable > 0,
			`${on.children} child, overflow-y ${on.overflowY}, ${on.scrollable}px of scroll`
		);

		await context.close();
	}

	// ── A pane with more below says so, and stops at the end ─────────────────
	{
		const { context, page } = await open('surface=texture&texture=grid', { width: 411, height: 800 });
		await page.waitForSelector('#ds-main');
		const fade = () =>
			page.evaluate(() => {
				const main = document.querySelector('#ds-main');
				const s = getComputedStyle(main, '::after');
				return { opacity: Number(s.opacity), content: s.content, position: s.position };
			});
		const top = await fade();
		await page.evaluate(() => {
			const main = document.querySelector('#ds-main');
			main.scrollTop = main.scrollHeight;
		});
		await page.waitForTimeout(100);
		const end = await fade();
		check(
			'foot fade: shown at the top of a long pane, gone at its end',
			top.opacity > 0.9 && end.opacity < 0.1 && top.position === 'sticky',
			`top ${top.opacity}, end ${end.opacity}, ${top.position}`
		);
		await context.close();
	}

	// ── A list's own scroller says there is more below, and stops at the end ──
	// Only where the list is a pane: a phone's list scrolls with the page (checked below).
	for (const w of [1728]) {
		const { context, page } = await open('surface=records&long=1', { width: w, height: 700 });
		await page.waitForSelector('[data-slot="record-rows"]');
		const fade = () =>
			page.evaluate(() => {
				const el = document.querySelector('[data-slot="record-rows"]');
				const s = getComputedStyle(el);
				return {
					depth: parseFloat(s.getPropertyValue('--ds-more')),
					masked: s.maskImage !== 'none',
					over: el.scrollHeight > el.clientHeight
				};
			});
		const top = await fade();
		await page.evaluate(() => {
			const el = document.querySelector('[data-slot="record-rows"]');
			el.scrollTop = el.scrollHeight;
		});
		await page.waitForTimeout(100);
		const end = await fade();
		check(
			`list foot fade @${w}: a 16px mask on an overflowing list, gone at its end`,
			top.over && top.masked && top.depth > 15 && end.depth < 1,
			`over ${top.over}, top ${top.depth}px, end ${end.depth}px, masked ${top.masked}`
		);
		await page.evaluate(() => (document.querySelector('[data-slot="record-rows"]').scrollTop = 0));
		await page.waitForTimeout(100);
		await page.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/list-foot-fade-${w}.png` });
		await context.close();
	}

	// ── An app retunes the inks in one declaration ───────────────────────────
	// The whole reason the four knobs are read through var() fallbacks at the
	// point of use rather than aliased at :root (design-system#8): an alias
	// resolves once, at :root, and a later or scoped override never reaches the
	// result. Read live, one declaration moves the picture.
	{
		const { context, page } = await open('surface=texture&texture=grid');
		await page.waitForSelector('#ds-main');
		const before = await readTexture(page);
		await page.addStyleTag({
			content: ':root { --ds-shell-texture-grid-ink: rgb(11, 22, 33); }'
		});
		const after = await readTexture(page);

		check(
			'texture: an app override of --ds-shell-texture-grid-ink reaches the painted grid',
			after.backgroundImage !== before.backgroundImage &&
				after.backgroundImage.includes('rgb(11, 22, 33)'),
			`override present in computed value: ${after.backgroundImage.includes('rgb(11, 22, 33)')}`
		);

		await page.addStyleTag({ content: ':root { --ds-shell-texture-grid-pitch: 48px; }' });
		const pitched = await readTexture(page);
		check(
			'texture: an app override of --ds-shell-texture-grid-pitch reaches the tile size',
			pitched.backgroundSize.includes('48px'),
			`background-size ${pitched.backgroundSize}`
		);

		// The corner is a knob because a radial-gradient position is PHYSICAL —
		// there is no logical form of `at 85%` — so an RTL app that wants the glow
		// at the reading-start corner has no other way to reach it short of
		// redeclaring the whole rule.
		await page.addStyleTag({ content: ':root { --ds-shell-texture-vignette-at: 15% -10%; }' });
		const moved = await readTexture(page);
		check(
			'texture: an app override of --ds-shell-texture-vignette-at moves the corner glow',
			moved.backgroundImage.includes('at 15%') && !moved.backgroundImage.includes('at 85%'),
			`vignette position in the computed value: ${moved.backgroundImage.slice(0, 60)}…`
		);

		await context.close();
	}

	// ── Configurations a real user reaches ───────────────────────────────────
	// `73-verification.md` names RTL and the largest font scale explicitly, and
	// forced-colors is where a decorative background is most likely to be
	// stripped by the UA rather than by anything in this package. None of the
	// three may cost the region its texture, its scroll, or its horizontal
	// containment.
	for (const [label, options, setup] of [
		['RTL', {}, (page) => page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'))],
		['a 24px root font size', {}, (page) => page.addStyleTag({ content: 'html { font-size: 24px }' })],
		['forced-colors: active', { forcedColors: 'active' }, null]
	]) {
		const { context, page } = await open('surface=texture&texture=grid', {
			width: 1280,
			height: 800,
			...options
		});
		await page.waitForSelector('#ds-main');
		if (setup) await setup(page);
		const under = await readTexture(page);
		const scrolls = await page.evaluate(() => {
			const main = document.querySelector('#ds-main');
			main.scrollTop = 400;
			const moved = main.scrollTop;
			main.scrollTop = 0;
			return moved;
		});

		check(
			`texture under ${label}: still painted, still scrolling, still contained`,
			under.backgroundImage !== 'none' && under.sideways <= 0 && scrolls === 400,
			`image ${under.backgroundImage === 'none' ? 'none' : 'present'}, sideways ${under.sideways}px, scrollTop ${scrolls}`
		);
		await context.close();
	}

	// ── It travels with the content, observed rather than asserted ───────────
	// The failure this is here to rule out is the one both surveyed apps have
	// shipped at some point: a texture pinned to the scroll container's border
	// box, hanging motionless while the page slides over it. That is invisible to
	// every other check in this repo — the DOM is identical either way and so is
	// the class — so it is observed at TWO instants, by photographing a strip of
	// bare floor before and after scrolling half a grid pitch.
	//
	// The control is the point. The same two photographs are taken again with
	// `background-attachment: scroll` forced on, where they MUST come back
	// identical; without it, "the buffers differ" would be an unfalsifiable claim
	// about a probe that might simply be noisy.
	{
		const STRIP = { x: 400, y: 400, width: 600, height: 200 };
		const HALF_PITCH = 15;

		/** Photograph a strip of floor, scroll half a pitch, photograph it again. */
		const shootAcrossScroll = async (page) => {
			await page.evaluate(() => {
				document.querySelector('#ds-main').scrollTop = 0;
			});
			await page.waitForTimeout(50);
			const atRest = await page.screenshot({ clip: STRIP });
			await page.evaluate((by) => {
				document.querySelector('#ds-main').scrollTop = by;
			}, HALF_PITCH);
			await page.waitForTimeout(50);
			const scrolled = await page.screenshot({ clip: STRIP });
			return { atRest, scrolled };
		};

		const { context, page } = await open('surface=texture&texture=grid&blank=1');
		await page.waitForSelector('#ds-main');
		const travelling = await shootAcrossScroll(page);
		check(
			`texture: the floor moves when the page is scrolled ${HALF_PITCH}px (half a grid pitch)`,
			!travelling.atRest.equals(travelling.scrolled),
			`strip ${STRIP.width}×${STRIP.height} of bare floor, ${travelling.atRest.length} vs ${travelling.scrolled.length} bytes, identical: ${travelling.atRest.equals(travelling.scrolled)}`
		);

		// The control, on the same page, same strip, same scroll.
		await page.addStyleTag({
			content: `.ds-shell-texture[data-texture='grid'] { background-attachment: scroll, scroll; }`
		});
		const frozen = await shootAcrossScroll(page);
		check(
			'texture: the same probe reports NO movement once attachment is forced back to `scroll`',
			frozen.atRest.equals(frozen.scrolled),
			`control with background-attachment: scroll — identical: ${frozen.atRest.equals(frozen.scrolled)}`
		);
		await context.close();
	}

	// ── It sits behind content, and eats no events ───────────────────────────
	// The sharpest form of "behind": a card with an opaque surface must
	// photograph IDENTICALLY with the texture on and off, while the floor beside
	// it must not. An absolutely positioned `::before` — the shape both surveyed
	// apps reached for first — paints above non-positioned content at `z-index:
	// auto` and would tint the card too, faintly enough that nobody notices by
	// eye and not at all faintly enough to be identical.
	{
		const shootRegions = async (texture) => {
			const { context, page } = await open(`surface=texture&texture=${texture}`);
			await page.waitForSelector('[data-probe="texture-card"]');
			await page.evaluate(() => document.fonts.ready);
			const rect = await page.evaluate(() => {
				const r = document.querySelector('[data-probe="texture-card"]').getBoundingClientRect();
				return { x: r.x, y: r.y, width: r.width, height: r.height };
			});
			const inside = await page.screenshot({
				clip: { x: rect.x + 4, y: rect.y + 4, width: rect.width - 8, height: rect.height - 8 }
			});
			const beside = await page.screenshot({
				clip: { x: rect.x + 4, y: rect.y + rect.height + 20, width: rect.width - 8, height: 120 }
			});
			await context.close();
			return { inside, beside };
		};

		const off = await shootRegions('none');
		const on = await shootRegions('grid');

		check(
			'texture: an opaque card renders identically with the texture on — it is BEHIND content',
			off.inside.equals(on.inside),
			`card interior identical: ${off.inside.equals(on.inside)} (${off.inside.length} vs ${on.inside.length} bytes)`
		);
		check(
			'texture: the floor beside that card does change — the comparison above can see a texture',
			!off.beside.equals(on.beside),
			`floor beside the card identical: ${off.beside.equals(on.beside)}`
		);

		// A background cannot be hit-tested at all, which is what buys
		// `pointer-events: none` for free rather than as a declaration someone has
		// to remember. Asserted at the point that matters: the control the texture
		// runs underneath.
		const { context, page } = await open('surface=texture&texture=grid');
		await page.waitForSelector('[data-probe="texture-button"]');
		const hit = await page.evaluate(() => {
			const button = document.querySelector('[data-probe="texture-button"]');
			const r = button.getBoundingClientRect();
			const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
			const main = document.querySelector('#ds-main');
			const floor = document.elementFromPoint(r.x + 10, r.y + r.height + 80);
			return {
				overButton: el === button || button.contains(el),
				overFloorTag: floor?.tagName.toLowerCase() ?? 'none',
				floorIsInMain: main.contains(floor)
			};
		});
		check(
			'texture: the texture intercepts no pointer events over a control or over bare floor',
			hit.overButton && hit.floorIsInMain,
			`over the button: ${hit.overButton}; over floor hit <${hit.overFloorTag}> inside main: ${hit.floorIsInMain}`
		);
		await context.close();
	}

	// ── It does not print ────────────────────────────────────────────────────
	// A 30px dot grid prints as banding and a vignette as a corner smudge. Both
	// surveyed apps had learned that and written the suppression into their own
	// print rules; the package takes that copy over, so the claim is checked in
	// the media state it is made about rather than by reading the stylesheet.
	{
		const { context, page } = await open('surface=texture&texture=grid');
		await page.waitForSelector('#ds-main');
		const onScreen = await readTexture(page);
		await page.emulateMedia({ media: 'print' });
		const onPaper = await readTexture(page);
		await page.emulateMedia({ media: 'screen' });
		const backOnScreen = await readTexture(page);

		check(
			'texture: on paper the grid and the vignette are suppressed and the region goes white',
			onScreen.backgroundImage !== 'none' &&
				onPaper.backgroundImage === 'none' &&
				// The shell's own print rule strips the region's background (!important),
				// so it prints as the paper: transparent, or the texture's #fff.
				['rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)'].includes(onPaper.backgroundColor),
			`screen ${onScreen.backgroundImage.slice(0, 40)}… → print image ${onPaper.backgroundImage}, colour ${onPaper.backgroundColor}`
		);
		check(
			'texture: the print suppression is a media state, not a one-way trip',
			backOnScreen.backgroundImage === onScreen.backgroundImage,
			`restored on screen: ${backOnScreen.backgroundImage === onScreen.backgroundImage}`
		);
		await context.close();
	}

	// ── No scroll-containment or stacking regression ─────────────────────────
	// A texture on a box carrying `overflow-y: auto` is easy to get subtly wrong,
	// and #5 established that this region's sideways scroll is invisible at the
	// document level. So it is measured on the region itself, at the width where
	// it bites, and the drawer — the one thing that must paint OVER the content
	// region — is opened on top of a textured page to prove the paint order is
	// untouched.
	for (const width of [1440, 360]) {
		const { context, page } = await open(`surface=texture&texture=grid`, { width, height: 780 });
		await page.waitForSelector('#ds-main');
		const measured = await readTexture(page);

		check(
			`texture @${width}px: the content region gains no sideways scroll`,
			measured.sideways <= 0,
			`main scrollWidth − clientWidth = ${measured.sideways}px`
		);

		const scrolls = await page.evaluate(() => {
			const main = document.querySelector('#ds-main');
			main.scrollTop = 500;
			const moved = main.scrollTop;
			main.scrollTop = 0;
			return moved;
		});
		check(
			`texture @${width}px: the content region still scrolls under the texture`,
			scrolls === 500,
			`scrollTop settled at ${scrolls} after asking for 500`
		);
		await context.close();
	}
	{
		const { context, page } = await open('surface=texture&texture=grid', {
			width: 360,
			height: 780
		});
		await page.getByTestId('ds-shell-menu').click();
		await page.waitForSelector('[data-testid="ds-shell-drawer"]');
		// The drawer slides in over 200ms (`ds-drawer-in`), and mid-animation it is
		// still translated off-screen — hit-testing it before it lands reports it
		// as missing rather than as behind the texture. The first run of this
		// driver failed here for exactly that reason and not for a paint-order one.
		await page.waitForTimeout(300);
		const overDrawer = await page.evaluate(() => {
			const drawer = document.querySelector('[data-testid="ds-shell-drawer"]');
			const r = drawer.getBoundingClientRect();
			const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
			return drawer.contains(el);
		});
		check(
			'texture: the nav drawer still paints over a textured content region',
			overDrawer,
			`a point inside the open drawer hit-tests inside it: ${overDrawer}`
		);
		await context.close();
	}

	// ── The default, in the browser ──────────────────────────────────────────
	// `surface=shell` names no texture, and since the household skin
	// (app-factory#171) that is a plain ground at every width: a dot grid and a
	// glow behind the page are the stock generated look. `grid` stays the one
	// sanctioned atmosphere an app asks for by name.
	for (const width of [2560, 1440, 360]) {
		const { context, page } = await open('surface=shell', { width, height: 900 });
		await page.waitForSelector('#ds-main');
		const bare = await readTexture(page);
		await context.close();

		check(
			`texture @${width}px: a shell that never names texture paints a plain ground`,
			!bare.hasClass && bare.attribute === null && bare.backgroundImage === 'none',
			`class ${bare.hasClass}, attribute ${bare.attribute}, background-image ${bare.backgroundImage}`
		);
	}

	// `none` is the opt-out, and it has to be complete: an app that turns the floor
	// off must land on the region as it was before the feature existed, not on a
	// class with a neutered rule behind it.
	{
		const { context, page } = await open('surface=texture&texture=none');
		await page.waitForSelector('#ds-main');
		const explicit = await readTexture(page);
		await context.close();

		check(
			'texture: texture="none" leaves a genuinely bare region',
			explicit.backgroundImage === 'none' &&
				explicit.attribute === null &&
				!explicit.hasClass &&
				explicit.children === 1,
			`background-image ${explicit.backgroundImage}, attribute ${explicit.attribute}, class ${explicit.hasClass}`
		);
	}
}

// ── The loud-unknown rule, PAINTED ──────────────────────────────────────────
// `src/test/schema-form-loud-unknown.test.ts` proves the flagged fallback is in
// the markup. That is not the same claim as "renders loudly": a block styled
// into invisibility — zero height, a border colour that resolved to nothing,
// tinted with the page's own background — would satisfy every jsdom assertion
// and reproduce the exact defect the component exists to end, which is a field
// that is present in principle and absent on screen. jsdom cannot tell those
// apart: it returns the unresolved `var(--…)` literal and a zero rect for
// everything. So the claim made here is about paint and layout.
{
	const { context, page, errors } = await open('surface=schema-form');
	await page.waitForSelector('[data-probe="schema-form"]');
	await page.addStyleTag({ content: SETTLE });
	await page.addScriptTag({ content: PROBE });

	const flagged = await page.evaluate(() => {
		const nodes = [...document.querySelectorAll('[data-schema-form-unknown]')];
		return nodes.map((node) => {
			const style = getComputedStyle(node);
			const box = node.getBoundingClientRect();
			return {
				reason: node.getAttribute('data-unknown-reason'),
				width: Math.round(box.width),
				height: Math.round(box.height),
				borderColor: style.borderTopColor,
				borderStyle: style.borderTopStyle,
				background: style.backgroundColor,
				// Contrast of the flag's own border against everything behind it: a
				// border the same colour as the page is a border nobody sees.
				borderContrast: window.__probe.contrast(
					window.__probe.composite([...window.__probe.stack(node, false), style.borderTopColor]),
					window.__probe.composite(window.__probe.stack(node, false))
				)
			};
		});
	});

	// The three live defect shapes are all on this surface, on purpose.
	const reasons = flagged.map((entry) => entry.reason).sort();
	check(
		'schema-form: every unrenderable control is flagged in the DOM',
		reasons.join(',') === 'not-in-layout,unknown-element,unknown-widget',
		`reasons ${reasons.join(', ') || '(none)'}`
	);

	check(
		'schema-form: each flag occupies real space on the page',
		flagged.length > 0 && flagged.every((entry) => entry.width > 100 && entry.height > 40),
		flagged.map((entry) => `${entry.reason} ${entry.width}x${entry.height}`).join('; ')
	);

	check(
		'schema-form: each flag paints a resolved, visible warning border',
		flagged.length > 0 &&
			flagged.every(
				(entry) =>
					entry.borderStyle === 'dashed' &&
					!entry.borderColor.includes('var(') &&
					entry.borderContrast >= 1.3
			),
		flagged
			.map((entry) => `${entry.reason} ${entry.borderStyle} ${entry.borderColor} @${entry.borderContrast}:1`)
			.join('; ')
	);

	// A rule that evaluates but changes nothing on screen would make the whole
	// choice of JSON Forms pointless — the 36 conditional-visibility rules in the
	// upstream config models are the reason it was chosen over RJSF.
	const ruled = await page.evaluate(() => ({
		// enabled=true and engine=bedrock, so both SHOW rules hold.
		depth: !!document.querySelector('[data-schema-form-field="tuning.depth"]'),
		endpoint: !!document.querySelector('[data-schema-form-field="tuning.endpoint"]')
	}));
	check(
		'schema-form: both SHOW rules put their fields on the page',
		ruled.depth && ruled.endpoint,
		`depth ${ruled.depth}, endpoint ${ruled.endpoint}`
	);

	// Toggling the value a rule reads must take the whole Group with it.
	await page.getByRole('switch', { name: /Enabled/ }).click();
	await page.waitForTimeout(50);
	const afterToggle = await page.evaluate(
		() => !!document.querySelector('[data-schema-form-field="tuning.depth"]')
	);
	check(
		'schema-form: a Group whose rule stops holding leaves the page',
		afterToggle === false,
		`depth field present after toggle: ${afterToggle}`
	);

	check('schema-form: renders with no page errors', errors.length === 0, errors.join(' | ') || 'none');
	await context.close();
}

// ── The library surfaces (#30) ──────────────────────────────────────────────
// browse → document → collection, driven the way a user drives it. jsdom can
// fire every one of these handlers; what it cannot do is show that a legible
// detail surface actually LANDS — real paint, resolved type faces, a facet
// press whose chip visibly appears — and it has no layout with which to answer
// whether the catalogue table pushes sideways scroll into the shell at 375px.
{
	const { context, page, errors } = await open('surface=library');
	await page.waitForSelector('[data-probe="library-browse"] table');

	const rows = await page.evaluate(
		() => document.querySelectorAll('[data-probe="library-browse"] tbody tr').length
	);
	check('library: the catalogue renders a row per document', rows === 3, `${rows} rows`);

	// A facet press is only a callback; the page re-rendering with the
	// selection — pressed option, visible chip — is the proof the loop closed.
	await page.getByRole('button', { name: 'property 2' }).click();
	let chipVisible = true;
	try {
		await page.getByText('tags: property', { exact: true }).waitFor({ state: 'visible', timeout: 4000 });
	} catch {
		chipVisible = false;
	}
	check('library: a facet press comes back as a visible filter chip', chipVisible, chipVisible ? 'chip visible' : 'never appeared');
	const pressed = await page.evaluate(() => {
		const buttons = [...document.querySelectorAll('[aria-pressed="true"]')];
		return buttons.map((b) => b.textContent.trim().replace(/\s+/g, ' '));
	});
	check(
		'library: the pressed option is marked pressed',
		pressed.some((t) => t.startsWith('property')),
		JSON.stringify(pressed)
	);

	// Browse to detail — the interaction #30 requires driven, not rendered.
	await page.getByRole('button', { name: 'Trust deed — Rivers Family Trust, deed of variation' }).click();
	await page.waitForSelector('[data-probe="library-document"]');
	const docMeasured = await page.evaluate(() => {
		const root = document.querySelector('[data-probe="library-document"]');
		const title = root.querySelector('h2');
		const hash = [...root.querySelectorAll('dd')].find((dd) =>
			dd.textContent.includes('a3f81c92d4e5b60718aa')
		);
		const box = root.getBoundingClientRect();
		return {
			title: title?.textContent.trim(),
			titleFont: title ? getComputedStyle(title).fontFamily : null,
			hashFont: hash ? getComputedStyle(hash).fontFamily : null,
			width: Math.round(box.width),
			height: Math.round(box.height)
		};
	});
	check(
		'library: clicking a catalogue row lands the document detail, painted',
		docMeasured.title === 'Trust deed — Rivers Family Trust, deed of variation' &&
			docMeasured.width > 300 &&
			docMeasured.height > 100,
		`"${docMeasured.title}" at ${docMeasured.width}x${docMeasured.height}`
	);
	// The name-shaped title resolves the display face, and the machine value
	// the code face — resolved families, not class names (#9's lesson).
	check(
		'library: the document title resolves the display family',
		docMeasured.titleFont?.includes('system-ui'),
		docMeasured.titleFont
	);
	check(
		'library: the content hash resolves the mono family',
		docMeasured.hashFont?.includes('Menlo'),
		docMeasured.hashFont
	);

	// One hop further: a membership press lands the collection detail.
	await page.getByRole('button', { name: /household-legal/ }).click();
	await page.waitForSelector('[data-probe="library-collection"]');
	const colMeasured = await page.evaluate(() => {
		const root = document.querySelector('[data-probe="library-collection"]');
		return {
			title: root.querySelector('h2')?.textContent.trim(),
			rows: root.querySelectorAll('tbody tr').length,
			statValue: [...root.querySelectorAll('dd')].some((dd) => dd.textContent.trim() === '3')
		};
	});
	check(
		'library: a membership press lands the collection detail with its documents',
		colMeasured.title === 'household-legal' && colMeasured.rows === 3 && colMeasured.statValue,
		JSON.stringify(colMeasured)
	);

	check('library: no page error across the whole flow', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// The catalogue at phone width: the table must scroll inside its own
// container, never widen the shell's content region — #5's exact blindness,
// measured on this surface because the browse grid's min-w-0 is the only
// thing standing between the two.
{
	const { context, page } = await open('surface=library', { width: 375, height: 800 });
	await page.waitForSelector('[data-probe="library-browse"] table');
	const measured = await page.evaluate(() => {
		const main = document.querySelector('#ds-main');
		const scroller = document.querySelector('[data-slot="table-container"]');
		return {
			mainScroll: main.scrollWidth,
			mainClient: main.clientWidth,
			tableScroll: scroller?.scrollWidth ?? 0,
			tableClient: scroller?.clientWidth ?? 0
		};
	});
	check(
		'library @ 375px: the content region does not scroll sideways',
		measured.mainScroll <= measured.mainClient,
		`main scrollWidth ${measured.mainScroll} vs clientWidth ${measured.mainClient} (+${measured.mainScroll - measured.mainClient}px)`
	);
	// Recorded, not gated: whether the fixture table is wider than a phone is a
	// fixture fact, but when it is, the excess must be inside the scroller.
	checks.push({
		name: 'library @ 375px: the table scroller (recorded)',
		ok: true,
		detail: `table scrollWidth ${measured.tableScroll} vs clientWidth ${measured.tableClient}`
	});
	await context.close();
}

// ── SearchResults, designed not extracted (#30) ─────────────────────────────
// The highlight is the component's whole reason to exist, and "renders a
// tint" is a paint claim: a <mark> whose colour resolved to nothing, or to
// the page's own background, satisfies every jsdom assertion and highlights
// nothing — SchemaForm's silent-fallback defect wearing a different mask. And
// the acceptance's "under a consumer's own tokens" is measured here: the
// sanctioned accent knob is turned, and the painted pixel must move.
{
	const { context, page, errors } = await open('surface=search-results');
	await page.waitForSelector('[data-probe="search-results"] mark');
	await page.addStyleTag({ content: SETTLE });
	await page.addScriptTag({ content: PROBE });

	const before = await page.evaluate(() => {
		const { composite, stack } = window.__probe;
		const mark = document.querySelector('mark');
		const box = mark.getBoundingClientRect();
		const style = getComputedStyle(mark);
		const behind = composite(stack(mark, false));
		const painted = composite([...stack(mark, false), style.backgroundColor]);
		const score = [...document.querySelectorAll('[data-probe="search-results"] span')].find(
			(el) => el.textContent.trim() === '92%'
		);
		return {
			width: Math.round(box.width),
			height: Math.round(box.height),
			background: style.backgroundColor,
			moved: JSON.stringify(painted) !== JSON.stringify(behind),
			painted: painted.map((c) => Math.round(c * 255)),
			scoreFont: score ? getComputedStyle(score).fontFamily : null,
			scoreNumeric: score ? getComputedStyle(score).fontVariantNumeric : null
		};
	});
	check(
		'search-results: the highlight occupies real space',
		before.width > 10 && before.height > 10,
		`${before.width}x${before.height}`
	);
	check(
		'search-results: the highlight paints a resolved tint distinct from its ground',
		!before.background.includes('var(') && before.moved,
		`background ${before.background}, painted rgb(${before.painted.join(' ')})`
	);
	check(
		'search-results: the relevance figure is the text face with tabular numerals, never mono',
		Boolean(before.scoreFont?.includes('system-ui')) &&
			Boolean(before.scoreNumeric?.includes('tabular-nums')),
		`${before.scoreFont} / ${before.scoreNumeric}`
	);

	// The consumer's one sanctioned personality knob, turned the way an app
	// turns it. The highlight must follow it — proof no colour is baked in.
	await page.addStyleTag({
		content: ':root { --ds-color-primary: oklch(0.62 0.18 250); }'
	});
	const after = await page.evaluate(() => {
		const { composite, stack } = window.__probe;
		const mark = document.querySelector('mark');
		return composite([...stack(mark, false), getComputedStyle(mark).backgroundColor]).map((c) =>
			Math.round(c * 255)
		);
	});
	check(
		"search-results: the highlight follows the consumer's own accent",
		JSON.stringify(after) !== JSON.stringify(before.painted),
		`rgb(${before.painted.join(' ')}) -> rgb(${after.join(' ')})`
	);

	check('search-results: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── The prose face for HTML the app never authored (#32) ────────────────────
// A compiled-CSS gate proves the rules exist; only an engine proves they REACH
// content the app did not write, which is the whole case — three consumers had
// each built one of these and typography degrades worst when re-derived.
{
	const { context, page } = await open('surface=prose', {
		width: 2560,
		height: 1440
	});
	await page.waitForSelector('[data-probe="prose"]');
	await page.addStyleTag({ content: SETTLE });
	await page.evaluate(() => document.fonts.ready);

	const prose = await page.evaluate(() => {
		const read = (probe) => document.querySelector(`[data-probe="${probe}"]`);
		const table = read('prose-table');
		return {
			headingFamily: getComputedStyle(read('prose-h2')).fontFamily,
			codeFamily: getComputedStyle(read('prose-code')).fontFamily,
			listStyle: getComputedStyle(read('prose-list')).listStyleType,
			quoteBorder: getComputedStyle(read('prose-quote')).borderInlineStartWidth,
			linkColour: getComputedStyle(read('prose-link')).color,
			proseH2Margin: getComputedStyle(read('prose-h2')).marginTop,
			notProseH2Margin: getComputedStyle(read('not-prose-h2')).marginTop,
			notProseTableDisplay: getComputedStyle(read('not-prose-table')).display,
			tableScrolls: table.scrollWidth > table.clientWidth,
			tableOverflowX: getComputedStyle(table).overflowX,
			// The claim that matters most: a wide table must not take the PAGE
			// sideways with it.
			pageSideways: document.documentElement.scrollWidth - document.documentElement.clientWidth
		};
	});

	check(
		'prose: a heading in rendered content resolves the display face',
		prose.headingFamily.includes('system-ui'),
		`heading ${prose.headingFamily}`
	);
	check(
		'prose: inline code resolves the code face',
		prose.codeFamily.includes('Menlo'),
		prose.codeFamily
	);
	check(
		'prose: a list keeps its marker despite the preflight reset',
		prose.listStyle === 'disc',
		`list-style-type ${prose.listStyle}`
	);
	check(
		'prose: a blockquote takes a real rule and a link takes the accent',
		parseFloat(prose.quoteBorder) >= 2 && prose.linkColour !== 'rgb(0, 0, 238)',
		`quote rule ${prose.quoteBorder}, link ${prose.linkColour}`
	);
	check(
		'prose: a table wider than the column scrolls in its own box',
		prose.tableScrolls && prose.tableOverflowX === 'auto',
		`table scrollWidth > clientWidth: ${prose.tableScrolls}, overflow-x ${prose.tableOverflowX}`
	);
	check(
		'prose: a not-prose wrapper keeps its heading and table out of the face',
		prose.proseH2Margin !== '0px' && prose.notProseH2Margin === '0px' && prose.notProseTableDisplay === 'table',
		`h2 margin-top ${prose.proseH2Margin} vs ${prose.notProseH2Margin}, table ${prose.notProseTableDisplay}`
	);
	check(
		'prose: and does not take the page sideways with it',
		prose.pageSideways === 0,
		`document gained ${prose.pageSideways}px of sideways scroll`
	);
	await context.close();
}

// ── The keyboard focus indicator on Button (#18) ────────────────────────────
// Reported as "the box-shadow never renders, regardless of ring colour". It
// does render. The report was a measurement artefact, and an instructive one:
// Button's base carries `transition-all` at 150ms, so a `getComputedStyle` read
// taken in the same turn as the focus returns the transition's START value —
// a fully transparent shadow and a transparent border-top-color, which is
// exactly the symptom described, and which no change to the ring COLOUR can
// move. That is why swapping the ring colour "had no effect".
//
// The suggested guard is kept anyway, because it is the right one and its
// absence is what let an afternoon go into this: assert the COMPUTED box-shadow
// on a genuinely Tab-focused button, not the custom property. A test on
// `--tw-ring-shadow` passes whether or not anything is painted.
{
	const { context, page } = await open('surface=palette');
	await page.waitForSelector('[data-probe="button-default-default"]');

	// A real keyboard traversal. `.focus()` does not reliably set the keyboard
	// modality, so `:focus-visible` can fail to match and give a false negative.
	await page.keyboard.press('Tab');
	let reached = false;
	for (let hop = 0; hop < 400 && !reached; hop += 1) {
		reached = await page.evaluate(
			() => document.activeElement?.getAttribute('data-probe') === 'button-default-default'
		);
		if (!reached) await page.keyboard.press('Tab');
	}
	// Deliberately not SETTLE-d, and deliberately waited out: the transition is
	// the thing that produced the false report, so this check has to live with it
	// rather than switch it off.
	await page.waitForTimeout(400);

	const focus = await page.evaluate(() => {
		const el = document.activeElement;
		const style = getComputedStyle(el);
		return {
			probe: el?.getAttribute('data-probe'),
			focusVisible: el.matches(':focus-visible'),
			boxShadow: style.boxShadow,
			borderTopColor: style.borderTopColor,
			// The property a naive test would have asserted on. Reported, never
			// asserted, so the difference between the two stays visible here.
			ringShadowProperty: style.getPropertyValue('--tw-ring-shadow').trim()
		};
	});

	check(
		'button focus: real Tab navigation matches :focus-visible',
		focus.probe === 'button-default-default' && focus.focusVisible,
		`focus on ${focus.probe}, :focus-visible ${focus.focusVisible}`
	);
	// The claim, and it is about the COMPUTED shadow: at least one layer with a
	// non-zero spread and a colour that is not fully transparent.
	const painted = /(?:rgba?|oklab|oklch)\([^)]*\)\s+0px 0px 0px [1-9]/.test(focus.boxShadow);
	const transparent = /\/\s*0\)/.test(focus.boxShadow.split(',').find((l) => /[1-9]px/.test(l)) ?? '');
	check(
		'button focus: the computed box-shadow actually paints a ring',
		painted && !transparent,
		focus.boxShadow
	);
	check(
		'button focus: the border takes the ring colour too',
		!/\/\s*0\)|rgba\(0, 0, 0, 0\)/.test(focus.borderTopColor),
		`border-top-color ${focus.borderTopColor} (--tw-ring-shadow resolved to "${focus.ringShadowProperty}", which is what a property-based test would have asserted on — it reads correct even when nothing is painted)`
	);
	await context.close();
}

// ── A clickable card's hover affordance (#24) ───────────────────────────────
// The defect this gates compiles, type-checks, passes every structural test and
// satisfies every contrast check on text. It is wrong only when a human moves a
// mouse, because `--color-accent` and `--color-card` resolved to the same rung,
// so `hover:bg-accent/50` mixed a colour at 50% over a ground identical to it.
//
// A rest-state screenshot cannot catch that, and neither can a test asserting on
// the class list or on the custom property. This drives a real pointer and
// compares two RESOLVED, COMPOSITED colours — the only comparison that can fail
// when the two happen to be the same value.
for (const scheme of ['light', 'dark']) {
	const { context, page, errors } = await open(
		'surface=palette',
		{ width: 1440, height: 900 },
		scheme
	);
	await page.waitForSelector('[data-probe="card-interactive"]');
	// Deliberately NOT settled. `transition: none` is the right instrument
	// everywhere else, but a hover fill that only ever exists mid-transition
	// would then read as painted; each state is allowed to land on its own.
	await page.addScriptTag({ content: PROBE });

	const card = page.locator('[data-probe="card-interactive"]');
	const paint = () =>
		page.evaluate(() => {
			const el = document.querySelector('[data-probe="card-interactive"]');
			const { composite, stack } = window.__probe;
			// Composite the element's own fill over everything behind it: a hover
			// fill is usually translucent, so the declared value is not the colour
			// a reader sees.
			return composite([...stack(el, false), getComputedStyle(el).backgroundColor]).map((c) =>
				Math.round(c * 255)
			);
		});

	await page.mouse.move(5, 5);
	await page.waitForTimeout(250);
	const rest = await paint();
	await card.hover();
	await page.waitForTimeout(250);
	const hover = await paint();

	const distance = Math.max(...rest.map((c, i) => Math.abs(c - hover[i])));
	check(
		`card hover (${scheme}): the hovered fill is not the resting fill`,
		JSON.stringify(rest) !== JSON.stringify(hover),
		`rest rgb(${rest.join(' ')}) -> hover rgb(${hover.join(' ')})`
	);
	// Distinct-but-imperceptible is the failure mode one rung up from the original
	// defect, and a strict inequality would sail straight past it.
	check(
		`card hover (${scheme}): the difference is big enough to see`,
		distance >= 4,
		`largest channel shift ${distance}/255`
	);
	// The check that actually pins the FIX rather than the symptom, and it exists
	// because the first version of this gate passed against the broken build.
	// Once the ladder lifted the card off the page, `bg-accent/50` differed from
	// rest for the wrong reason — 50% alpha over a card whose fill equalled the
	// accent simply let the PAGE show through, so the card faded toward the page
	// on hover instead of taking a tint. Distinctness alone cannot tell those
	// apart. Retuning the app's accent can: a hover fill that is really the
	// accent moves with it, and a surface rung wearing the accent's name does not.
	await page.addStyleTag({
		content: ':root, .dark { --ds-color-primary: oklch(0.62 0.24 25) !important; }'
	});
	await page.waitForTimeout(250);
	const retuned = await paint();
	check(
		`card hover (${scheme}): the hover fill follows the app's own accent`,
		JSON.stringify(retuned) !== JSON.stringify(hover),
		`hover rgb(${hover.join(' ')}) -> rgb(${retuned.join(' ')}) once --ds-color-primary is retuned`
	);

	check(`card hover (${scheme}): no page error`, errors.length === 0, JSON.stringify(errors));
	await context.close();
}


// ── The control density ramp (the fork this package was losing to) ──────────
// Button's heights were hard-coded Tailwind classes, so no token could reach
// them: an app whose controls run at 28-32px could not adopt this package's
// Button without every one of its rows growing, and it forked six directories
// rather than take that. The ramp is `--ds-control-*` tokens now, moved as a
// set by `data-ds-density` on any ancestor.
//
// Two claims, and the second is the one that protects every existing consumer:
// the compact preset moves every rung, and the DEFAULT is the previous scale to
// the pixel. The comfortable numbers below are transcribed from the classes
// this change deleted (h-10 is 40, px-4 is 16, pr-3 is 12) — so a "tidy-up" of
// the ramp fails here rather than in somebody's app.
//
// Only an engine can make either claim: the value is a var() chain, and jsdom
// hands back the literal `var(--ds-control-height-md)` for every one of them.
{
	const RAMP = {
		comfortable: {
			xs: { height: 28, pad: 10, trim: 6 },
			sm: { height: 36, pad: 14, trim: 8 },
			default: { height: 40, pad: 16, trim: 12 },
			lg: { height: 44, pad: 20, trim: 12 }
		},
		compact: {
			xs: { height: 24, pad: 8, trim: 4 },
			sm: { height: 28, pad: 10, trim: 6 },
			default: { height: 32, pad: 12, trim: 8 },
			lg: { height: 36, pad: 16, trim: 10 }
		}
	};
	const ICON_OF = { xs: 'icon-xs', sm: 'icon-sm', default: 'icon', lg: 'icon-lg' };

	for (const [density, rungs] of Object.entries(RAMP)) {
		const query =
			density === 'comfortable' ? 'surface=palette' : `surface=palette&density=${density}`;
		const { context, page, errors } = await open(query);
		await page.waitForSelector('[data-probe="buttons"]');
		await page.addStyleTag({ content: SETTLE });

		const measured = await page.evaluate(() => {
			const read = (probe) => {
				const el = document.querySelector(`[data-probe="${probe}"]`);
				if (!el) return null;
				const style = getComputedStyle(el);
				return {
					height: Math.round(el.getBoundingClientRect().height),
					padStart: Math.round(parseFloat(style.paddingInlineStart)),
					padEnd: Math.round(parseFloat(style.paddingInlineEnd)),
					width: Math.round(el.getBoundingClientRect().width)
				};
			};
			const out = {};
			for (const probe of document.querySelectorAll('[data-probe^="button-"]')) {
				out[probe.getAttribute('data-probe')] = read(probe.getAttribute('data-probe'));
			}
			out.__input = read('input');
			return out;
		});

		for (const [rung, want] of Object.entries(rungs)) {
			const text = measured[`button-default-${rung}`];
			check(
				`density ${density}: a ${rung} button is ${want.height}px tall`,
				text?.height === want.height,
				`${text?.height}px`
			);
			check(
				`density ${density}: a ${rung} button pads ${want.pad}px inline`,
				text?.padStart === want.pad && text?.padEnd === want.pad,
				`${text?.padStart}/${text?.padEnd}px`
			);
			// The rung that goes wrong quietly. A preset that moves the side padding
			// and leaves the icon trim behind gives an icon MORE room than a word,
			// which reads as a broken button rather than as a density.
			const withIcon = measured[`button-icon-inline-end-${rung}`];
			check(
				`density ${density}: a ${rung} button trims to ${want.trim}px beside an icon`,
				withIcon?.padEnd === want.trim,
				`${withIcon?.padEnd}px (leading edge ${withIcon?.padStart}px)`
			);
			// An icon button is a square of the same height, so an icon button and a
			// text button in one row cannot disagree about how tall a control is.
			const icon = measured[`button-${ICON_OF[rung]}`];
			check(
				`density ${density}: the ${ICON_OF[rung]} button is a ${want.height}px square`,
				icon?.height === want.height && icon?.width === want.height,
				`${icon?.width}x${icon?.height}px`
			);
		}

		// The knob is Button's, and only Button's. Input never read these tokens
		// and must not start moving with them — if it did, "compact" would be a
		// second, undeclared design rather than a density.
		check(
			`density ${density}: the text input stays at its own 32px`,
			measured.__input?.height === 32,
			`${measured.__input?.height}px`
		);
		check(`density ${density}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// Why the compact numbers are those numbers rather than picked ones: at
	// `compact`, a default Button and an Input are the same height. That is the
	// alignment the forking app was hand-pinning on 75 call sites.
	{
		const { context, page } = await open('surface=palette&density=compact');
		await page.waitForSelector('[data-probe="buttons"]');
		const pair = await page.evaluate(() => {
			const h = (probe) =>
				Math.round(
					document.querySelector(`[data-probe="${probe}"]`).getBoundingClientRect().height
				);
			return { button: h('button-default-default'), input: h('input') };
		});
		check(
			'density compact: a default button and a text input are the same height',
			pair.button === pair.input,
			`button ${pair.button}px, input ${pair.input}px`
		);
		await context.close();
	}

	// Scoped density. The rules declare on the element carrying the attribute
	// rather than at :root, so a subtree can differ from its page — and an app
	// that has gone compact can still render one ordinary control row. A cascade
	// fact, so it needs an engine: nothing about the markup says which won.
	{
		const { context, page } = await open('surface=palette&density=compact');
		// The button animates its height (`transition-all`), which raced the wait
		// below: 39px at 200ms on a loaded runner. The fact is a cascade one, so
		// the transition goes, as SETTLE says, rather than being waited out.
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-probe="buttons"]');
		const before = await page.evaluate(() =>
			Math.round(
				document.querySelector('[data-probe="button-default-default"]').getBoundingClientRect()
					.height
			)
		);
		await page.evaluate(() => {
			document
				.querySelector('[data-probe="buttons"]')
				.setAttribute('data-ds-density', 'comfortable');
		});
		// Deliberately a separate turn, and the reason is worth carrying: reading
		// the box in the SAME task as the attribute write returns the old height
		// while `getPropertyValue` already returns the new token — 2.5rem on the
		// element, 32px in the layout. It reads exactly like a dead knob, and it
		// is the measurement trap this file keeps rediscovering in a new costume
		// (see SETTLE above, and the #18 focus-ring note below).
		await page.waitForTimeout(200);
		const after = await page.evaluate(() =>
			Math.round(
				document.querySelector('[data-probe="button-default-default"]').getBoundingClientRect()
					.height
			)
		);
		check(
			'density: a comfortable subtree inside a compact page returns to 40px',
			before === 32 && after === 40,
			`${before}px -> ${after}px`
		);
		await context.close();
	}
}

// ── The data-state values that were never mapped (checked, active) ──────────
// `data-checked:` compiled to `&[data-checked]`, and bits-ui emits
// `data-state="checked"`. So every checked checkbox in a consuming app painted
// no fill — grey border, dark tick on a transparent ground — and every tab strip
// rendered its selected trigger identically to the rest. Nine checkboxes on one
// route, eleven routes of tabs, months in production, because the class was in
// the DOM the whole time and only the rule was missing.
//
// Distinctness alone is not the claim, for the same reason it was not enough for
// the card hover (#24): two things can differ for the wrong reason. Each state
// is also retuned against `--ds-color-primary`, which a real primary fill
// follows and a coincidence does not.
for (const scheme of ['light', 'dark']) {
	const { context, page, errors } = await open(
		'surface=palette',
		{ width: 1440, height: 900 },
		scheme
	);
	await page.waitForSelector('[data-probe="checkbox"]');
	await page.addStyleTag({ content: SETTLE });
	await page.addScriptTag({ content: PROBE });

	const fills = () =>
		page.evaluate(() => {
			const { composite, stack } = window.__probe;
			const paint = (probe) => {
				const el = document.querySelector(`[data-probe="${probe}"]`);
				return composite([...stack(el, false), getComputedStyle(el).backgroundColor]).map((c) =>
					Math.round(c * 255)
				);
			};
			return {
				checked: paint('checkbox'),
				unchecked: paint('checkbox-unchecked'),
				indeterminate: paint('checkbox-indeterminate')
			};
		});

	const rest = await fills();
	const apart = (a, b) => Math.max(...a.map((c, i) => Math.abs(c - b[i])));

	check(
		`checkbox (${scheme}): a checked box does not paint the same as an unchecked one`,
		apart(rest.checked, rest.unchecked) >= 16,
		`checked rgb(${rest.checked.join(' ')}) vs unchecked rgb(${rest.unchecked.join(' ')})`
	);
	check(
		`checkbox (${scheme}): an indeterminate box paints the same fill as a checked one`,
		JSON.stringify(rest.indeterminate) === JSON.stringify(rest.checked),
		`indeterminate rgb(${rest.indeterminate.join(' ')}) vs checked rgb(${rest.checked.join(' ')})`
	);
	// The selected tab is marked by its underline and its ink, not a fill
	// (app-factory#171: no tinted track with a raised pill).
	const tabs = await page.evaluate(() => {
		const read = (probe) => {
			const style = getComputedStyle(document.querySelector(`[data-probe="${probe}"]`));
			return { rule: style.borderBottomColor, ink: style.color };
		};
		return { active: read('tab-active'), inactive: read('tab-inactive') };
	});
	check(
		`tabs (${scheme}): the selected trigger carries a rule and an ink an unselected one does not`,
		tabs.active.rule !== tabs.inactive.rule && tabs.active.ink !== tabs.inactive.ink,
		`rule ${tabs.active.rule} vs ${tabs.inactive.rule}; ink ${tabs.active.ink} vs ${tabs.inactive.ink}`
	);

	// The check that pins the FIX rather than the symptom: a fill that is really
	// the app's primary moves when the app's primary moves.
	await page.addStyleTag({
		content: ':root, .dark { --ds-color-primary: oklch(0.62 0.24 25) !important; }'
	});
	const retuned = await fills();
	check(
		`checkbox (${scheme}): the checked fill follows the app's own accent`,
		JSON.stringify(retuned.checked) !== JSON.stringify(rest.checked),
		`rgb(${rest.checked.join(' ')}) -> rgb(${retuned.checked.join(' ')})`
	);
	check(`checkbox (${scheme}): no page error`, errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── The pointer target on a 16px control ────────────────────────────────────
// WCAG 2.5.8 asks for 24x24. A checkbox is 16 and a switch track is 20, and
// neither is going to grow — the tick has to sit where a reader expects it and
// the row's rhythm is built around the painted size. The answer is a
// transparent `::after` skirt, and the only honest test of it is hit-testing: a
// class assertion cannot tell a skirt that paints from one that receives a
// click, and `getBoundingClientRect` cannot see a pseudo-element at all.
//
// The target is MEASURED rather than probed at a chosen offset. The first
// version of this check hit-tested at ±14px and reported the switch as failing;
// the skirt is inset from the PADDING box, so a `border-2` track's real reach is
// 4px outside its border box, and ±14 was landing exactly on the boundary. A
// number someone picks is a number that can be wrong about the thing it is
// measuring — so this walks outward a pixel at a time and reports what it finds.
{
	const { context, page } = await open('surface=palette');
	await page.waitForSelector('[data-probe="checkbox"]');

	const probed = await page.evaluate(() => {
		// `elementFromPoint` returns null outside the viewport, and null is
		// indistinguishable from "nothing there", so every control is scrolled to
		// the middle before it is walked.
		const measure = (probe) => {
			const el = document.querySelector(`[data-probe="${probe}"]`);
			el.scrollIntoView({ block: 'center', inline: 'center' });
			const r = el.getBoundingClientRect();
			const cx = r.left + r.width / 2;
			const cy = r.top + r.height / 2;
			const hits = (x, y) => {
				const at = document.elementFromPoint(x, y);
				return at !== null && (at === el || el.contains(at));
			};
			const reach = (dx, dy) => {
				let k = 0;
				while (k < 60 && hits(cx + dx * (k + 1), cy + dy * (k + 1))) k += 1;
				return k;
			};
			return {
				painted: [Math.round(r.width), Math.round(r.height)],
				target: [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)]
			};
		};
		return { checkbox: measure('checkbox'), switch: measure('switch') };
	});

	// The painted size is half the claim: a skirt that worked by growing the
	// control would have solved the wrong problem.
	check(
		'checkbox: the painted control is still 16px',
		JSON.stringify(probed.checkbox.painted) === '[16,16]',
		`${probed.checkbox.painted.join('x')}px`
	);
	check(
		'checkbox: the pointer target clears the 24px minimum on both axes',
		probed.checkbox.target[0] >= 24 && probed.checkbox.target[1] >= 24,
		`target ${probed.checkbox.target.join('x')}px around a ${probed.checkbox.painted.join('x')}px control`
	);
	check(
		'switch: the painted track is still 36x20px',
		JSON.stringify(probed.switch.painted) === '[36,20]',
		`${probed.switch.painted.join('x')}px`
	);
	// The switch grows on the block axis only — it is already 36px wide, and an
	// inline skirt would reach into the label beside it.
	check(
		'switch: the pointer target clears 24px on the block axis',
		probed.switch.target[1] >= 24,
		`target ${probed.switch.target.join('x')}px around a ${probed.switch.painted.join('x')}px track`
	);
	await context.close();
}

// ── The dropdown menu's edge, and the --bits-* variables ────────────────────
// `border-[--border-strong]` compiles — to `border-color: --border-strong`,
// which is not a colour. The declaration is dropped and the border falls back to
// `currentColor`, so a dropdown menu drew its edge in whatever ink its text
// happened to be. Nothing reports it: the class is in the DOM and a rule exists.
// The only reading that can fail is the RESOLVED border colour, against the
// resolved ink it would have taken.
//
// The `--bits-*` variables ride along here for the same reason. They are the
// popover's documented height cap and zoom origin, and a name bits-ui does not
// set makes the whole declaration invalid at computed-value time — the cap
// simply does not apply, silently. `theme-coverage.test.ts` now derives the
// valid names from node_modules; this is where they are shown to RESOLVE.
{
	const { context, page } = await open('surface=long-lists');
	await page.getByText('Open menu', { exact: true }).click();
	await page.waitForSelector('[data-slot="dropdown-menu-content"]');
	await page.addStyleTag({ content: SETTLE });

	const menu = await page.evaluate(() => {
		const el = document.querySelector('[data-slot="dropdown-menu-content"]');
		const style = getComputedStyle(el);
		const probe = document.createElement('div');
		probe.style.color = 'var(--ds-color-border-strong)';
		el.appendChild(probe);
		const wanted = getComputedStyle(probe).color;
		probe.remove();
		return {
			borderTopColor: style.borderTopColor,
			ink: style.color,
			wanted,
			maxHeight: style.maxHeight
		};
	});

	check(
		'dropdown menu: the border is not currentColor',
		menu.borderTopColor !== menu.ink,
		`border ${menu.borderTopColor}, ink ${menu.ink}`
	);
	check(
		'dropdown menu: the border resolves to --ds-color-border-strong',
		menu.borderTopColor === menu.wanted,
		`border ${menu.borderTopColor}, token ${menu.wanted}`
	);
	// A `max-height` of `none` is exactly what an unset `--bits-*` name produces,
	// and it is what let a long menu run off the bottom of the window.
	check(
		'dropdown menu: --bits-dropdown-menu-content-available-height resolves to a length',
		/^[0-9.]+px$/.test(menu.maxHeight),
		`max-height: ${menu.maxHeight}`
	);
	await context.close();
}

{
	const { context, page } = await open('surface=long-lists');
	await page.getByText('Open popover', { exact: true }).click();
	await page.waitForSelector('[data-slot="popover-content"]');
	await page.addStyleTag({ content: SETTLE });

	const popover = await page.evaluate(() => {
		const el = document.querySelector('[data-slot="popover-content"]');
		const style = getComputedStyle(el);
		return {
			maxHeight: style.maxHeight,
			transformOrigin: style.transformOrigin,
			available: style.getPropertyValue('--bits-popover-content-available-height').trim(),
			origin: style.getPropertyValue('--bits-popover-content-transform-origin').trim()
		};
	});

	check(
		'popover: --bits-popover-content-available-height resolves to a length',
		/^[0-9.]+px$/.test(popover.available) && /^[0-9.]+px$/.test(popover.maxHeight),
		`variable ${popover.available || '(empty)'}, max-height ${popover.maxHeight}`
	);
	// The origin is what makes the zoom grow out of the trigger rather than out
	// of the box centre. bits-ui writes it as a pair of lengths; an unset name
	// leaves the property at its 50% 50% default.
	check(
		'popover: --bits-popover-content-transform-origin resolves to a real origin',
		popover.origin.length > 0 && !/^(?:50% 50%|)$/.test(popover.origin),
		`variable "${popover.origin}", computed transform-origin ${popover.transformOrigin}`
	);
	await context.close();
}

// ---------------------------------------------------------------------------
// The settings destination (#39): its sections are the app rail's own list
// (SettingsShell registers a rail; AppNav is the rail's body), under one row
// back to the app, and the page registers no pane of its own.
//
// Every claim here is a layout fact, which is exactly why it is not in
// src/test/: whether the page's content scrolls INDEPENDENTLY of the rail
// (`overflow-y: auto` does nothing unless a height bounds the box, and jsdom
// reports every scrollHeight as 0 either way), whether the content sits one
// gutter from the rail, and whether the same sections reach a phone through
// the drawer.
// ---------------------------------------------------------------------------
{
	const { context, page, errors } = await open('surface=settings', { width: 1440, height: 900 });
	await page.waitForSelector('.ds-shell-rail .ds-nav-item');
	await page.addStyleTag({ content: SETTLE });

	const desktop = await page.evaluate(() => {
		const rect = (el) => el.getBoundingClientRect();
		const main = document.querySelector('[data-slot="app-shell-content"]');
		const rail = document.querySelector('.ds-shell-rail');
		const list = rail.querySelector('nav[aria-label="Settings sections"]');
		const content = main.querySelector('.ds-page-main');
		const active = list.querySelector('a[aria-current="page"]');
		const links = [...list.querySelectorAll('a')];
		return {
			railNavs: [...rail.querySelectorAll('nav')].map((n) => n.getAttribute('aria-label')),
			back: links[0] ? { label: links[0].textContent.trim(), href: links[0].getAttribute('href') } : null,
			paneInPage: document.querySelector('[data-testid="ds-page-pane"]') !== null,
			contentOverflowY: getComputedStyle(content).overflowY,
			contentScrolls: content.scrollHeight > content.clientHeight,
			mainScrolls: main.scrollHeight > main.clientHeight,
			// The content starts where the rail ends: one column beside it.
			contentLeft: rect(content).left,
			railRight: rect(rail).right,
			activeIndicatorWidth: active
				? getComputedStyle(active.querySelector('.ds-nav-indicator')).width
				: null,
			// The one row that says which section you are in.
			activeCount: list.querySelectorAll('a[aria-current="page"]').length,
			// The personal group is present in the data and EMPTY; it must not
			// render an eyebrow with nothing under it.
			headings: [...list.querySelectorAll('.ds-nav-heading')].map((h) => h.textContent.trim()),
			location: ((el) => (el ? [...el.querySelectorAll('li')].map((li) => li.innerText.trim()).join(' › ') : null))(document.querySelector('[data-testid="ds-shell-title"]'))
		};
	});

	check(
		'settings: the rail carries the sections list and no second navigation in its place',
		desktop.railNavs.join('|') === 'Settings sections',
		desktop.railNavs.join(' | ')
	);
	check(
		'settings: the first row is the one way back to the app',
		desktop.back?.label === 'Back to Harness' && desktop.back.href === '/',
		JSON.stringify(desktop.back)
	);
	check(
		'settings: the page carries no pane of its own, the content sits beside the rail',
		!desktop.paneInPage && desktop.contentLeft >= desktop.railRight - 0.5,
		`pane in page ${desktop.paneInPage}, content left ${desktop.contentLeft.toFixed(1)}px, rail right ${desktop.railRight.toFixed(1)}px`
	);
	check(
		'settings: the content scrolls inside itself, the page does not',
		desktop.contentOverflowY === 'auto' && desktop.contentScrolls && !desktop.mainScrolls,
		`content ${desktop.contentOverflowY}, content scrollable ${desktop.contentScrolls}, main scrollable ${desktop.mainScrolls}`
	);
	// Colour alone never carries the active state (WCAG 1.4.1). The edge bar is
	// the rail's own element, so this also proves the list is AppNav rather than
	// a hand-rolled copy that forgot it.
	check(
		'settings: exactly one row is the page, and it carries the rail edge bar',
		desktop.activeCount === 1 && parseFloat(desktop.activeIndicatorWidth) > 0,
		`${desktop.activeCount} current row(s), indicator ${desktop.activeIndicatorWidth}`
	);
	check(
		'settings: an empty group renders no eyebrow',
		!desktop.headings.includes('Yours') && desktop.headings.join('|') === 'This company|About',
		desktop.headings.join(' | ') || '(none)'
	);
	check(
		'settings: the bar names where you are, "Settings › Users"',
		desktop.location === 'Settings › Users',
		`bar: ${JSON.stringify(desktop.location)}`
	);
	check('settings: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// The content's gutter is the page scale's: 1rem, 2rem from 40rem of region,
// 3rem from 64rem. If settings ever drifted, it would become the one route
// whose text sits somewhere else, invisible until two pages sit side by side.
for (const width of [1440, 800, 375]) {
	const { context, page } = await open('surface=settings', { width, height: 900 });
	await page.waitForSelector('.ds-page-main');
	const measured = await page.evaluate(() => {
		const main = document.querySelector('[data-slot="app-shell-content"]');
		const style = getComputedStyle(main.querySelector('.ds-page-main'));
		return { region: main.clientWidth, left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) };
	});
	await context.close();
	const expected = measured.region >= 1024 ? 48 : measured.region >= 640 ? 32 : 16;
	check(
		`settings @ ${width}px: the content takes the page scale's gutter (${expected}px)`,
		measured.left === expected && measured.right === expected,
		`padding ${measured.left}px / ${measured.right}px in a ${measured.region}px region`
	);
}

// The phone. The sections are the drawer's list, behind the bar's menu: the
// page keeps the whole width and no second control opens them.
for (const width of [375, 320]) {
	const { context, page, errors } = await open('surface=settings', { width, height: 780 });
	await page.waitForSelector('[data-testid="ds-shell-menu"]');
	await page.addStyleTag({ content: SETTLE });

	const phone = await page.evaluate(() => {
		const main = document.querySelector('[data-slot="app-shell-content"]');
		const content = main.querySelector('.ds-page-main');
		return {
			paneInPage: document.querySelector('[data-testid="ds-page-pane"]') !== null,
			paneOpen: document.querySelector('[data-testid="ds-page-pane-open"]') !== null,
			contentWidth: content.getBoundingClientRect().width,
			contentScrolls: content.scrollHeight > content.clientHeight,
			mainScrolls: main.scrollHeight > main.clientHeight,
			documentWidth: document.documentElement.scrollWidth,
			mainOverflow: main.scrollWidth - main.clientWidth
		};
	});
	check(
		`settings @ ${width}px: no pane and no sheet action, the content takes the whole width`,
		!phone.paneInPage && !phone.paneOpen && Math.round(phone.contentWidth) === width,
		`pane in page ${phone.paneInPage}, pane action ${phone.paneOpen}, content ${phone.contentWidth.toFixed(1)}px of ${width}px`
	);
	check(
		`settings @ ${width}px: one scroller, the content — the page itself does not scroll`,
		phone.contentScrolls && !phone.mainScrolls,
		`content ${phone.contentScrolls}, main ${phone.mainScrolls}`
	);
	check(
		`settings @ ${width}px: nothing scrolls sideways`,
		phone.documentWidth <= width && phone.mainOverflow <= 0,
		`document ${phone.documentWidth}px in ${width}px, main +${phone.mainOverflow}px`
	);

	await page.click('[data-testid="ds-shell-menu"]');
	await page.waitForSelector('[data-testid="ds-shell-drawer"] .ds-nav-item');
	const drawer = await page.evaluate(() => {
		const dialog = document.querySelector('[data-testid="ds-shell-drawer"]');
		return [...dialog.querySelectorAll('nav[aria-label="Settings sections"] .ds-nav-item')].map((row) => {
			const rect = row.getBoundingClientRect();
			return { label: row.textContent.trim(), width: rect.width, left: rect.left, right: rect.right };
		});
	});
	// Every section reachable: the way back and each section are in the drawer,
	// have a real box, and are inside the viewport horizontally.
	check(
		`settings @ ${width}px: the drawer lists the way back and every section as a real box inside the viewport`,
		drawer.length === 6 && drawer.every((r) => r.width > 0 && r.left >= -0.5 && r.right <= width + 0.5),
		drawer.map((r) => `${r.label} ${r.width.toFixed(0)}px@${r.left.toFixed(0)}`).join(', ')
	);
	check(`settings @ ${width}px: no page error`, errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// Panel's settings-section props, which have no meaning without a layout: a
// description that WRAPS (the whole reason it is not `subtitle`), a footer over
// a hairline at the foot of the section, and a destructive tone that is
// actually a different colour from the default one.
{
	const { context, page, errors } = await open('surface=settings', { width: 900, height: 900 });
	await page.waitForSelector('.ds-page-main > section');
	await page.addStyleTag({ content: SETTLE });

	const panels = await page.evaluate(() => {
		const sections = [...document.querySelectorAll('.ds-page-main > section')];
		const users = sections[0];
		const danger = sections.find((s) => s.dataset.tone === 'destructive');
		const description = users.querySelector('header p');
		const footer = users.querySelector('[data-slot="panel-footer"]');
		const footerBox = footer.getBoundingClientRect();
		const footerStyle = getComputedStyle(footer);
		const action = footer.lastElementChild.getBoundingClientRect();
		const line = parseFloat(getComputedStyle(description).lineHeight);
		return {
			descriptionHeight: description.getBoundingClientRect().height,
			descriptionLine: line,
			footerTop: footerBox.top,
			bodyBottom: users.querySelector('header').nextElementSibling.getBoundingClientRect().bottom,
			footerBorderTop: footerStyle.borderTopWidth,
			actionRightInset: footerBox.right - action.right - parseFloat(footerStyle.paddingRight),
			defaultBorder: getComputedStyle(users.querySelector('header')).borderBottomColor,
			dangerBorder: getComputedStyle(danger.querySelector('header')).borderBottomColor,
			dangerTitle: getComputedStyle(danger.querySelector('h2')).color,
			defaultTitle: getComputedStyle(users.querySelector('h2')).color
		};
	});

	check(
		'settings: a section description WRAPS rather than truncating to one line',
		panels.descriptionHeight > panels.descriptionLine * 1.5,
		`${panels.descriptionHeight.toFixed(1)}px over a ${panels.descriptionLine.toFixed(1)}px line`
	);
	check(
		'settings: the footer sits below the body over a hairline, right-aligned',
		panels.footerTop >= panels.bodyBottom - 0.5 &&
			panels.footerBorderTop === '1px' &&
			Math.abs(panels.actionRightInset) <= 0.5,
		`footer top ${panels.footerTop.toFixed(1)} vs body bottom ${panels.bodyBottom.toFixed(1)}, border ${panels.footerBorderTop}, action ${panels.actionRightInset.toFixed(1)}px from right edge`
	);
	// A tone that resolved to the same colour is the dead affordance this package
	// treats as worse than an absent one, and `border-destructive/25` compiling
	// to nothing would look exactly like this passing.
	check(
		'settings: the destructive tone actually paints a different rule and title',
		panels.dangerBorder !== panels.defaultBorder && panels.dangerTitle !== panels.defaultTitle,
		`rule ${panels.dangerBorder} vs ${panels.defaultBorder}; title ${panels.dangerTitle} vs ${panels.defaultTitle}`
	);
	check('settings: no page error (panels)', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// Density. The need (#39) asks that the destination follow `data-ds-density`,
// and the two halves of that answer differently, which is worth pinning rather
// than leaving a consumer to discover:
//
//   - the CONTROLS in the content ride the `--ds-control-*` ramp, so a
//     compact app's Save button is 28px here as it is everywhere else;
//   - the LIST ROWS do not move, because `.ds-nav-item` carries its own padding
//     and always has. That is not the settings list opting out — it is the rail,
//     and the requirement was that this list read as the rail's does. A row that
//     shrank here and not in the rail would be the drift, not the fix.
//
// So the claim measured is equality with the rail at BOTH densities, in the one
// document that holds both.
for (const density of ['comfortable', 'compact']) {
	const { context, page, errors } = await open(`surface=settings&density=${density}`, {
		width: 1440,
		height: 900
	});
	await page.waitForSelector('.ds-shell-rail .ds-nav-item');
	await page.addStyleTag({ content: SETTLE });

	const measured = await page.evaluate(() => ({
		railRow: document.querySelector('.ds-shell-rail nav .ds-nav-item').getBoundingClientRect().height,
		settingsRow: document
			.querySelector('.ds-shell-rail nav[aria-label="Settings sections"] [aria-current="page"]')
			.getBoundingClientRect().height,
		paneButton: document
			.querySelector('.ds-page-main [data-slot="panel-footer"] button')
			.getBoundingClientRect().height
	}));

	check(
		`settings @ density=${density}: a section row is the way-back row's height, to the pixel`,
		Math.abs(measured.settingsRow - measured.railRow) < 0.5,
		`settings ${measured.settingsRow.toFixed(1)}px vs rail ${measured.railRow.toFixed(1)}px`
	);
	check(
		`settings @ density=${density}: a control in the content takes the density ramp`,
		Math.round(measured.paneButton) === (density === 'compact' ? 28 : 36),
		`${measured.paneButton.toFixed(1)}px`
	);
	check(`settings @ density=${density}: no page error`, errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── PageCanvas: the fit/zoom/focus overlay geometry (#839) ──────────────────
// This component's whole reason to exist is pixel geometry — the whole-page
// fit, the beside/above choice for a region's label, and the focus-and-centre
// zoom — and jsdom cannot see any of it: it never lays anything out, so
// `bind:clientWidth`/`clientHeight` on the stage read 0 there and the
// component's own `layout` derivation never leaves null (src/test/
// page-canvas.test.ts covers everything that IS provable without one: the
// pager, the zoom control, the keyboard wiring, the empty state).
//
// Two panes (App.svelte, ?surface=page-canvas): a tall receipt in a pane WIDE
// enough that the whole-page view has room beside it for a label, and an A4
// page in one narrow enough that it never does. Both consumer call sites
// (godswood's DocumentViewer, pebblestone's PdfViewer) size this component
// with an explicit `class="h-full w-full"` on a flex-sized ancestor — the
// harness panes reproduce that contract with a fixed-size block instead of a
// flex ancestor, which is the more demanding case: a block box gives a
// zero-size child no size at all unless the child itself is told to fill it.
{
	const { context, page, errors } = await open('surface=page-canvas');
	await page.waitForSelector('[data-probe="receipt"] img');
	await page.waitForTimeout(300);

	const rect = (sel) =>
		page.evaluate((s) => {
			const el = document.querySelector(s);
			return el ? el.getBoundingClientRect().toJSON() : null;
		}, sel);

	// The whole-page fit: an explicit `h-full w-full` on the component reaches
	// all the way down to a real box, and the fitted page is centred inside it
	// on both axes (never flush left/top, never overflowing the pane).
	const receiptPane = await rect('[data-probe="receipt"]');
	const receiptImg = await rect('[data-probe="receipt"] img');
	check(
		'PageCanvas: an explicit h-full w-full reaches a real box (no size is 0)',
		receiptPane.width > 0 && receiptImg.width > 0 && receiptImg.height > 0,
		`pane ${receiptPane.width}x${receiptPane.height}, page ${receiptImg.width.toFixed(1)}x${receiptImg.height.toFixed(1)}`
	);
	check(
		'PageCanvas: the fitted page never exceeds its pane',
		receiptImg.width <= receiptPane.width && receiptImg.height <= receiptPane.height,
		`page ${receiptImg.width.toFixed(1)}x${receiptImg.height.toFixed(1)} vs pane ${receiptPane.width}x${receiptPane.height}`
	);
	check(
		'PageCanvas: the fitted page is centred, not flush to a corner',
		Math.abs(receiptImg.x - receiptPane.x) > 20 && Math.abs(receiptImg.x + receiptImg.width - (receiptPane.x + receiptPane.width)) > 20,
		`left gap ${(receiptImg.x - receiptPane.x).toFixed(1)}px, right gap ${(receiptPane.x + receiptPane.width - receiptImg.x - receiptImg.width).toFixed(1)}px`
	);

	// Hovering the region beside the page (the app's own list, here a single
	// button standing in for it) outlines it AND, because this pane is wide
	// enough, puts the label beside the outline rather than above it.
	await page.click('[data-action="hover-header"]');
	await page.waitForTimeout(200);
	const outlineWrap = await page.evaluate(() => {
		const el = document.querySelector('[data-probe="receipt"] [role="button"]');
		return el ? el.parentElement.getBoundingClientRect().toJSON() : null;
	});
	const outlineTag = await page.evaluate(() => {
		const wrap = document.querySelector('[data-probe="receipt"] [role="button"]')?.parentElement;
		const tag = wrap?.querySelector('span:not([role])');
		return tag ? { text: tag.textContent.trim(), rect: tag.getBoundingClientRect().toJSON() } : null;
	});
	check(
		'PageCanvas: hovering a region draws a real outline box on the page',
		!!outlineWrap && outlineWrap.width > 0 && outlineWrap.height > 0,
		JSON.stringify(outlineWrap)
	);
	check(
		'PageCanvas: the label carries the region\'s own text',
		outlineTag?.text === 'Header',
		outlineTag?.text
	);
	check(
		'PageCanvas: with room beside the page, the label sits beside the outline, not above it',
		outlineTag.rect.x >= outlineWrap.x + outlineWrap.width,
		`tag left ${outlineTag.rect.x.toFixed(1)} vs outline right ${(outlineWrap.x + outlineWrap.width).toFixed(1)}`
	);

	// The dashed "where it looked" region draws independently of hover/focus.
	const lookedBox = await rect('[data-probe="receipt"] [aria-hidden="true"]');
	check(
		'PageCanvas: the "where it looked" region draws even with nothing hovered or focused',
		!!lookedBox && lookedBox.width > 0 && lookedBox.height > 0,
		JSON.stringify(lookedBox)
	);

	// Clicking the outlined region focuses it: the page zooms in and centres on
	// the region, a "Whole page" affordance appears, and it returns exactly to
	// the prior fit on click.
	await page.click('[data-probe="receipt"] [role="button"]');
	await page.waitForTimeout(300);
	const focusedImg = await rect('[data-probe="receipt"] img');
	const wholePageBtn = () =>
		page.evaluate(
			() =>
				!!Array.from(document.querySelectorAll('[data-probe="receipt"] button')).find(
					(b) => b.textContent.trim() === 'Whole page'
				)
		);
	check(
		'PageCanvas: focusing a region zooms in past the whole-page fit',
		focusedImg.width > receiptImg.width * 1.5,
		`${focusedImg.width.toFixed(1)}px vs whole-page ${receiptImg.width.toFixed(1)}px`
	);
	check('PageCanvas: a "Whole page" way back appears once focused', await wholePageBtn(), 'present');

	await page.locator('[data-probe="receipt"]').getByText('Whole page').click();
	await page.waitForTimeout(300);
	const unfocusedImg = await rect('[data-probe="receipt"] img');
	check(
		'PageCanvas: "Whole page" returns to exactly the prior fit',
		Math.abs(unfocusedImg.width - receiptImg.width) < 0.5 && Math.abs(unfocusedImg.height - receiptImg.height) < 0.5,
		`${unfocusedImg.width.toFixed(1)}x${unfocusedImg.height.toFixed(1)} vs ${receiptImg.width.toFixed(1)}x${receiptImg.height.toFixed(1)}`
	);
	check('PageCanvas: "Whole page" is gone once left', !(await wholePageBtn()), 'gone');

	// The A4 pane is deliberately narrow: even the WHOLE-PAGE view has no room
	// beside it, so a focused region's label must fall back above the outline
	// instead — the same room-check, a different answer.
	const a4WholeImg = await rect('[data-probe="a4"] img');
	await page.click('[data-action="focus-invoice"]');
	await page.waitForTimeout(300);
	const a4FocusedImg = await rect('[data-probe="a4"] img');
	const a4Tag = await page.evaluate(() => {
		const wrap = document.querySelector('[data-probe="a4"] [role="button"]')?.parentElement;
		const tag = wrap?.querySelector('span:not([role])');
		return tag ? { text: tag.textContent.trim(), rect: tag.getBoundingClientRect().toJSON() } : null;
	});
	const a4OutlineWrap = await page.evaluate(() => {
		const el = document.querySelector('[data-probe="a4"] [role="button"]');
		return el ? el.parentElement.getBoundingClientRect().toJSON() : null;
	});
	check(
		'PageCanvas: focusing in the narrow pane still zooms in past the whole-page fit',
		a4FocusedImg.width > a4WholeImg.width * 1.5,
		`${a4FocusedImg.width.toFixed(1)}px vs whole-page ${a4WholeImg.width.toFixed(1)}px`
	);
	check(
		'PageCanvas: with no room beside the page, the label falls back ABOVE the outline',
		a4Tag.rect.y + a4Tag.rect.height <= a4OutlineWrap.y + 1,
		`tag bottom ${(a4Tag.rect.y + a4Tag.rect.height).toFixed(1)} vs outline top ${a4OutlineWrap.y.toFixed(1)}`
	);

	// Escape is the keyboard way back, proved on the pane already focused.
	await page.locator('[data-probe="a4"] [role="document"]').focus();
	await page.keyboard.press('Escape');
	await page.waitForTimeout(200);
	const a4WholePageBtn = await page.evaluate(
		() =>
			!!Array.from(document.querySelectorAll('[data-probe="a4"] button')).find(
				(b) => b.textContent.trim() === 'Whole page'
			)
	);
	check('PageCanvas: Escape is also a way back to the whole page', !a4WholePageBtn, 'gone');

	// ── Fix 2 (review of 6a5e2fe): focusing a region on ANOTHER page turns to
	// it, as the approved canvas does (`pg = pinned ? line.page : st.pg`);
	// hovering (never decisive enough to leave the page being read) must not.
	// The receipt pane is a second page (App.svelte) with its OWN image, since
	// reusing one <img src> across pages never re-fires `onload` — the exact
	// shape of bug that would have hidden this fix behind an unmeasured page.
	await page.click('[data-action="focus-page2"]');
	await page.waitForTimeout(300);
	const crossPageTag = await page.evaluate(() => {
		const wrap = document.querySelector('[data-probe="receipt"] [role="button"]')?.parentElement;
		return wrap?.querySelector('span:not([role])')?.textContent?.trim();
	});
	const crossPageWholeBtn = await page.evaluate(
		() =>
			!!Array.from(document.querySelectorAll('[data-probe="receipt"] button')).find(
				(b) => b.textContent.trim() === 'Whole page'
			)
	);
	check(
		'PageCanvas: focusing a region on another page turns to that page and focuses it',
		crossPageTag === 'On page 2' && crossPageWholeBtn,
		`tag "${crossPageTag}", Whole page ${crossPageWholeBtn ? 'present' : 'absent'}`
	);

	// The pager is not on screen while focused ("Whole page" takes its place),
	// so clear the focus before paging back.
	await page.locator('[data-probe="receipt"]').getByText('Whole page').click();
	await page.waitForTimeout(300);
	await page.click('[data-probe="receipt"] [aria-label="Previous page"]');
	await page.waitForTimeout(300);
	await page.click('[data-action="hover-page2"]');
	await page.waitForTimeout(200);
	const pageAfterHoveringElsewhere = await page
		.evaluate(() => document.querySelector('[data-probe="receipt"] .tabular-nums')?.textContent)
		.then((t) => t?.trim());
	check(
		'PageCanvas: hovering (activeRegionId), unlike focusing, does NOT turn the page',
		pageAfterHoveringElsewhere === '1 of 2',
		pageAfterHoveringElsewhere
	);
	await page.click('[data-action="hover-page2"]');

	// ── Fix 3 (review of 6a5e2fe): a dashed region's label must land at the
	// same spot beside the page regardless of the region's OWN x offset — the
	// pre-fix formula (`left: layout.width + 10`, inside a box already offset
	// by the region's x) put a region starting away from the page's left edge
	// past the page's right edge by that same offset. Two "looked" regions on
	// this page (App.svelte): one at x=0, one at x=0.3.
	const lookedTagLefts = await page.evaluate(() =>
		Array.from(document.querySelectorAll('[data-probe="receipt"] .border-dashed span')).map(
			(el) => el.getBoundingClientRect().x
		)
	);
	check(
		"PageCanvas: a dashed region's label sits beside the PAGE's edge, not offset by the region's own x",
		lookedTagLefts.length === 2 && Math.abs(lookedTagLefts[0] - lookedTagLefts[1]) < 1,
		JSON.stringify(lookedTagLefts)
	);

	// ── Fix 1 (review of 6a5e2fe): zoomed past 100%, the page must scroll
	// inside the pane rather than clip with no way to reach its edges, and
	// the pager/zoom controls must stay pinned to the pane's corners rather
	// than scrolling away with it. The receipt (tall, narrow) overflows
	// VERTICALLY at 300%; the A4 pane (wider) below overflows HORIZONTALLY —
	// between the two, both axes of the fix are exercised for real.
	const zoomCtrlBeforeScroll = await page.evaluate(() =>
		document.querySelector('[data-probe="receipt"] [aria-label="Zoom in"]').getBoundingClientRect().toJSON()
	);
	await page.click('[data-action="zoom-300-receipt"]');
	await page.waitForTimeout(300);
	const receiptScroll = await page.evaluate(() => {
		const stage = document.querySelector('[data-probe="receipt"] .overflow-auto');
		return { scrollHeight: stage.scrollHeight, clientHeight: stage.clientHeight };
	});
	check(
		'PageCanvas: zoomed past the pane, the stage genuinely scrolls (vertical)',
		receiptScroll.scrollHeight > receiptScroll.clientHeight + 10,
		JSON.stringify(receiptScroll)
	);
	const receiptScrolledTop = await page.evaluate(() => {
		const stage = document.querySelector('[data-probe="receipt"] .overflow-auto');
		stage.scrollTo({ top: stage.scrollHeight - stage.clientHeight });
		return stage.scrollTop;
	});
	check(
		"PageCanvas: the page's far (bottom) edge is actually reachable by scrolling",
		receiptScrolledTop > 0,
		`scrollTop ${receiptScrolledTop}`
	);
	const zoomCtrlAfterScroll = await page.evaluate(() =>
		document.querySelector('[data-probe="receipt"] [aria-label="Zoom in"]').getBoundingClientRect().toJSON()
	);
	check(
		'PageCanvas: the zoom control stays pinned to the pane corner while the page scrolls under it',
		zoomCtrlBeforeScroll.x === zoomCtrlAfterScroll.x && zoomCtrlBeforeScroll.y === zoomCtrlAfterScroll.y,
		`before ${JSON.stringify(zoomCtrlBeforeScroll)}, after ${JSON.stringify(zoomCtrlAfterScroll)}`
	);

	await page.click('[data-action="zoom-300-a4"]');
	await page.waitForTimeout(300);
	const a4Scroll = await page.evaluate(() => {
		const stage = document.querySelector('[data-probe="a4"] .overflow-auto');
		return { scrollWidth: stage.scrollWidth, clientWidth: stage.clientWidth };
	});
	check(
		'PageCanvas: zoomed past the pane, the stage genuinely scrolls (horizontal)',
		a4Scroll.scrollWidth > a4Scroll.clientWidth + 10,
		JSON.stringify(a4Scroll)
	);
	const a4ScrolledLeft = await page.evaluate(() => {
		const stage = document.querySelector('[data-probe="a4"] .overflow-auto');
		stage.scrollTo({ left: stage.scrollWidth - stage.clientWidth });
		return stage.scrollLeft;
	});
	check(
		"PageCanvas: the page's far (right) edge is actually reachable by scrolling",
		a4ScrolledLeft > 0,
		`scrollLeft ${a4ScrolledLeft}`
	);

	check('PageCanvas: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── FactGrid inside a Panel: no box at all (#839, app-factory#171) ───────────
// A Panel is an open section, a heading over a hairline, and FactGrid draws no
// border of its own either — a claim about a resolved border WIDTH, which jsdom
// cannot make (fact-grid.test.ts already covers the
// class-name half: numeric-vs-plain-words and the long-value row span).
{
	const { context, page, errors } = await open('surface=fact-grid');
	await page.waitForSelector('dl');

	const measured = await page.evaluate(() => {
		const panel = document.querySelector('section');
		const dl = document.querySelector('dl');
		const cells = Array.from(dl.children);
		const find = (text) => cells.find((c) => c.textContent.includes(text));
		return {
			panelBorder: getComputedStyle(panel).borderWidth,
			panelRule: getComputedStyle(panel.querySelector('header')).borderBottomWidth,
			gridBorder: getComputedStyle(dl).borderWidth,
			addressWidth: find('Address').getBoundingClientRect().width,
			gridWidth: dl.getBoundingClientRect().width,
			totalFont: getComputedStyle(find('Total').querySelector('dd')).fontFamily,
			totalNumeric: getComputedStyle(find('Total').querySelector('dd')).fontVariantNumeric,
			storeFont: getComputedStyle(find('Store').querySelector('dd')).fontFamily
		};
	});

	check(
		'FactGrid: the Panel is open, its heading over a real hairline',
		measured.panelBorder === '0px' && measured.panelRule !== '0px',
		`border ${measured.panelBorder}, rule ${measured.panelRule}`
	);
	check('FactGrid: FactGrid itself draws none — no box in a box', measured.gridBorder === '0px', measured.gridBorder);
	check(
		'FactGrid: a long value spans the full grid row width',
		Math.abs(measured.addressWidth - measured.gridWidth) < 1,
		`${measured.addressWidth.toFixed(1)}px vs grid ${measured.gridWidth.toFixed(1)}px`
	);
	check(
		'FactGrid: a numeric fact is the text face with tabular numerals, never mono',
		measured.totalFont === measured.storeFont && measured.totalNumeric.includes('tabular-nums'),
		`${measured.totalFont} / ${measured.totalNumeric}`
	);
	check(
		'FactGrid: a plain-words fact does NOT resolve the mono face',
		!measured.storeFont.includes('Menlo'),
		measured.storeFont
	);
	check('FactGrid: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── DataTableTanstack: the sticky header actually sticks on WebKit, and a row
// beneath it stays tappable (radar-hooves/godswood, 30/09/2026) ────────────
// godswood's Workshop list — a plain DataTableTanstack with row click — could
// not be tapped on Mobile Safari (E2E, 31/08/2026, `@poodle64/ui@2026.8.11`).
// The actual mechanism, found by driving the unmodified component in a real
// engine rather than guessing from the label: table.svelte's own scroll
// container (`data-slot=table-container`) carries `overflow-x-auto`, and per
// the CSS Overflow spec `overflow-x` other than `visible` forces `overflow-y`
// to compute `auto` too — making that div a scroll container in its own right
// even though it never actually scrolls (it is always sized to its own
// content). A `position: sticky` element's containing block is its NEAREST
// ancestor scroll container, so the header pinned to that inert box and never
// visibly stuck AT ALL — measured here in BOTH engines, not only WebKit, so
// this is not the WebKit-only hit-testing fault it was reported as; it is a
// universal defect this package shipped since the component's creation.
// Folding DataTableTanstack's own scroll region into table.svelte's own
// `containerClass` (rather than wrapping a second scrolling div around it),
// and moving `sticky` from `<thead>` onto each `<th>` (WebKit has a long
// history of not reliably keeping sticky positioning on a table-section box),
// fixes it: confirmed directly against this repo's own pinned Playwright
// (1.62.0) on both chromium and webkit — before, a header cell's bounding-box
// top drifted 1:1 with scroll; after, it holds constant.
{
	const { context, page, errors } = await openWebkit('surface=row-tap');
	await page.waitForSelector('[data-probe="row-tap-wrap"] tbody tr');

	const geometry = await page.evaluate(() => {
		const wrap = document.querySelector('[data-probe="row-tap-wrap"]');
		const scroller = wrap.querySelector('[data-slot="table-container"]');
		const th = wrap.querySelector('thead th');
		const beforeTop = th.getBoundingClientRect().top;
		scroller.scrollTop = 300;
		const afterTop = th.getBoundingClientRect().top;
		const thBottom = th.getBoundingClientRect().bottom;
		const rows = [...wrap.querySelectorAll('tbody tr')].map((tr) => {
			const r = tr.getBoundingClientRect();
			return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
		});
		// The first row NOT covered by the (now correctly pinned) sticky header —
		// i.e. genuinely visible, tappable content immediately beneath it.
		const firstVisible = rows.find((r) => r.top >= thBottom);
		return { beforeTop, afterTop, firstVisible };
	});

	check(
		'DataTableTanstack on WebKit: the sticky header stays pinned after scrolling',
		Math.abs(geometry.afterTop - geometry.beforeTop) < 1,
		`top went from ${geometry.beforeTop.toFixed(1)}px to ${geometry.afterTop.toFixed(1)}px`
	);

	const x = (geometry.firstVisible.left + geometry.firstVisible.right) / 2;
	const y = (geometry.firstVisible.top + geometry.firstVisible.bottom) / 2;
	await page.touchscreen.tap(x, y);
	const selectedByTouch = await page.textContent('[data-probe="row-tap-selected"]');
	check(
		'DataTableTanstack on WebKit: a row beneath the sticky header is tappable (touch)',
		selectedByTouch !== 'none',
		`selected = "${selectedByTouch}"`
	);

	check('DataTableTanstack on WebKit: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── The ledger (radar-hooves/godswood, 01/10/2026) ──────────────────────────
// Every look the shell fixes is a layout or paint fact, so it is measured
// here and nowhere else: the head card exactly as wide as the group cards with
// its columns on theirs to the pixel, each group its own rounded card on the
// raised surface with its label on the page ground above it, a row's text
// centred on the row whether or not it carries a note, the checkbox, dot, date
// and amount centred too, money in painted the status-success ink, figures in
// the body face with tabular numerals, and the head held at the top while the
// rows scroll under it. Then the same at a phone's width (no overflow) and at
// the operator's 3360px desk (the wide tracks).
{
	/** Every geometry and paint fact one ledger page answers, in one evaluate. */
	const measureLedger = () =>
		page.evaluate(() => {
			const box = (el) => {
				const r = el.getBoundingClientRect();
				return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
			};
			const mid = (el) => {
				const r = el.getBoundingClientRect();
				return (r.top + r.bottom) / 2;
			};
			const head = document.querySelector('[data-slot="ledger-head"]');
			const cards = [...document.querySelectorAll('[data-slot="ledger-card"]')];
			const groups = [...document.querySelectorAll('[data-slot="ledger-group"]')];
			const rows = [...document.querySelectorAll('[data-slot="ledger-row"]')];
			const row = (text) => rows.find((r) => r.textContent.includes(text));
			const inkOf = (value) => {
				const probe = document.createElement('span');
				probe.style.color = value;
				document.body.append(probe);
				const c = getComputedStyle(probe).color;
				probe.remove();
				return c;
			};
			// A row's cells are its grid's children after the gutter (and the
			// row's open button, which spans every column).
			const cellsOf = (r) => [...r.children].filter((c) => c.tagName !== 'BUTTON').slice(1);
			const headCells = head ? [...head.children].slice(1) : [];
			const first = rows[0];
			const noNote = head && rows.find((r) => r.textContent.includes('Ray White') && !r.querySelector('[data-slot="ledger-title"] > span:nth-child(2)'));
			const withNote = head && row('Urban Utilities');
			const titleOf = (r) => r.querySelector('[data-slot="ledger-title"]');
			const income = rows.map((r) => r.querySelector('[data-slot="ledger-amount"]')).find((a) => !a.textContent.includes('('));
			const outgo = rows.map((r) => r.querySelector('[data-slot="ledger-amount"]')).find((a) => a.textContent.includes('('));
			const region = document.querySelector('[data-slot="ledger-rows"]');
			// Where the first column's text starts, from the card's inner edge.
			const edge = cards[0] && cards[0].getBoundingClientRect().left + parseFloat(getComputedStyle(cards[0]).borderLeftWidth);
			const lead = (el) => (el ? el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft) - edge : null);
			return {
				rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
				lead: edge !== undefined && {
					head: lead(headCells[0]?.classList.contains('relative') ? headCells[0].firstElementChild : headCells[0]), // a resizable head wraps its cell
					row: first ? lead(cellsOf(first)[0]) : null,
					group: lead(groups[0]?.children[1])
				},
				head: head ? box(head) : null,
				cards: cards.map(box),
				cardRadius: cards[0] ? getComputedStyle(cards[0]).borderTopLeftRadius : '',
				cardBorder: cards[0] ? getComputedStyle(cards[0]).borderTopWidth : '',
				cardBg: cards[0] ? getComputedStyle(cards[0]).backgroundColor : '',
				groundBg: getComputedStyle(document.querySelector('[data-slot="ledger"]').parentElement).backgroundColor,
				// Each label with the card right after it, where the window has mounted one.
				groups: groups.map((g) => {
					const next = g.parentElement.nextElementSibling;
					return {
						...box(g),
						bg: getComputedStyle(g).backgroundColor,
						text: g.textContent.replace(/\s+/g, ' ').trim(),
						card: next && next.dataset.slot === 'ledger-card' ? box(next) : null
					};
				}),
				headTexts: headCells.map((c) => c.textContent.trim()),
				headEdges: headCells.map(box).map((b) => [b.left, b.right]),
				rowEdges: first ? cellsOf(first).map(box).map((b) => [b.left, b.right]) : [],
				noNote: noNote && {
					row: mid(noNote),
					title: mid(titleOf(noNote).firstElementChild),
					box: noNote.querySelector('[data-slot="checkbox"]') ? mid(noNote.querySelector('[data-slot="checkbox"]')) : null,
					amount: mid(noNote.querySelector('[data-slot="ledger-amount"]')),
					dot: noNote.querySelector('[data-slot="ledger-review"]') ? mid(noNote.querySelector('[data-slot="ledger-review"]')) : null
				},
				withNote: withNote && {
					row: mid(withNote),
					block: mid(titleOf(withNote)),
					lines: titleOf(withNote).children.length,
					date: [...withNote.children].find((c) => /^\d+ \w{3}/.test(c.textContent.trim())) ? mid([...withNote.children].find((c) => /^\d+ \w{3}/.test(c.textContent.trim()))) : null
				},
				incomeInk: income ? getComputedStyle(income).color : '',
				outgoInk: outgo ? getComputedStyle(outgo).color : '',
				outgoText: outgo ? outgo.textContent.trim() : '',
				successInk: inkOf('var(--ds-color-status-success)'),
				amountFont: income ? getComputedStyle(income).fontFamily : '',
				amountNumeric: income ? getComputedStyle(income).fontVariantNumeric : '',
				bodyFont: getComputedStyle(document.body).fontFamily,
				overflow: region ? region.scrollWidth - region.clientWidth : null,
				docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
				dateTrack: head && headCells[0] ? box(headCells[0]).width : 0,
				layout: document.querySelector('[data-slot="ledger"]').dataset.layout
			};
		});

	let { context, page, errors } = await open('surface=ledger', { width: 1440, height: 900 }, 'dark');
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="ledger-row"]');
	let m = await measureLedger();

	check('Ledger: no panel wraps it — the toolbar sits on the page ground', m.groundBg !== m.cardBg, `ground ${m.groundBg}, card ${m.cardBg}`);
	check(
		'Ledger: the head card is exactly as wide as every group card',
		m.cards.every((c) => Math.abs(c.width - m.head.width) < 0.5 && Math.abs(c.left - m.head.left) < 0.5),
		`head ${m.head.left.toFixed(1)}+${m.head.width.toFixed(1)}; cards ${m.cards.map((c) => `${c.left.toFixed(1)}+${c.width.toFixed(1)}`).join(', ')}`
	);
	check(
		'Ledger: every head column sits on its row column to the pixel',
		m.headEdges.length > 0 &&
			m.headEdges.length === m.rowEdges.length &&
			m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5),
		`head ${JSON.stringify(m.headEdges.map((e) => e.map(Math.round)))} rows ${JSON.stringify(m.rowEdges.map((e) => e.map(Math.round)))}`
	);
	check(
		'Ledger: each group is a rounded card with a hairline border on the raised surface',
		parseFloat(m.cardRadius) >= 6 && m.cardBorder === '1px' && m.cardBg !== m.groundBg,
		`radius ${m.cardRadius}, border ${m.cardBorder}, card ${m.cardBg}`
	);
	check(
		'Ledger: a group’s label sits on the page ground just above its own card, with ground between cards',
		m.groups.filter((g) => g.card).length >= 2 &&
			m.groups.every((g) => g.bg === 'rgba(0, 0, 0, 0)' && (!g.card || (g.bottom <= g.card.top + 0.5 && g.card.top - g.bottom < 12))) &&
			m.cards.slice(1).every((c, i) => c.top - m.cards[i].bottom > 16),
		m.groups.map((g) => `${g.text}: label ${g.bottom.toFixed(0)} card ${g.card?.top.toFixed(0) ?? '(not mounted)'}`).join('; ')
	);
	check(
		'Ledger: a row with no note centres its title on the row',
		m.noNote && Math.abs(m.noNote.title - m.noNote.row) < 1,
		m.noNote ? `title ${m.noNote.title.toFixed(1)} row ${m.noNote.row.toFixed(1)}` : 'no such row'
	);
	check(
		'Ledger: a two-line row centres its title and note as one block',
		m.withNote && m.withNote.lines === 2 && Math.abs(m.withNote.block - m.withNote.row) < 1,
		m.withNote ? `block ${m.withNote.block.toFixed(1)} row ${m.withNote.row.toFixed(1)}, ${m.withNote.lines} lines` : 'no such row'
	);
	check(
		'Ledger: the checkbox, the review chip, the date and the amount centre on the row',
		m.noNote && [m.noNote.box, m.noNote.dot, m.noNote.amount].every((y) => y !== null && Math.abs(y - m.noNote.row) < 1) && m.withNote.date !== null && Math.abs(m.withNote.date - m.withNote.row) < 1,
		m.noNote ? `row ${m.noNote.row.toFixed(1)}: box ${m.noNote.box?.toFixed(1)}, dot ${m.noNote.dot?.toFixed(1)}, amount ${m.noNote.amount.toFixed(1)}; date ${m.withNote.date?.toFixed(1)} on ${m.withNote.row.toFixed(1)}` : 'no such row'
	);
	check('Ledger: money in is painted the status-success ink', m.incomeInk === m.successInk, `${m.incomeInk} vs ${m.successInk}`);
	check(
		'Ledger: money out is bracketed and not green',
		/^\(\$[\d,]+\.\d\d\)$/.test(m.outgoText) && m.outgoInk !== m.successInk,
		`${m.outgoText} in ${m.outgoInk}`
	);
	check(
		'Ledger: figures are the body face with tabular numerals, never mono',
		m.amountFont === m.bodyFont && m.amountNumeric.includes('tabular-nums'),
		`${m.amountFont} / ${m.amountNumeric}`
	);

	// The bars above the list end where its cards do, clear of the scroll bar's gutter.
	const trigger = await page.evaluate(() => document.querySelector('[data-slot="ledger-columns-trigger"]').getBoundingClientRect().right);
	check('Ledger: the toolbar ends where the cards do', Math.abs(trigger - m.head.right) < 0.5, `toolbar ${trigger.toFixed(1)}, cards ${m.head.right.toFixed(1)}`);
	await page.click('[aria-label^="Select Ray White"]');
	const bulk = await page.evaluate(() => {
		const r = document.querySelector('[data-slot="ledger-bulk"]').getBoundingClientRect();
		return { left: r.left, right: r.right };
	});
	check(
		'Ledger: a tick swaps the toolbar for a bulk bar as wide as the cards',
		Math.abs(bulk.left - m.head.left) < 0.5 && Math.abs(bulk.right - m.head.right) < 0.5,
		`bar ${bulk.left.toFixed(1)}–${bulk.right.toFixed(1)}, cards ${m.head.left.toFixed(1)}–${m.head.right.toFixed(1)}`
	);
	await page.click('[data-slot="ledger-bulk"] button[aria-label="Clear the ticks"]');

	// A row's own Open control carries the house focus ring when the keyboard reaches it.
	const ring = await page.evaluate(() => {
		const row = [...document.querySelectorAll('[data-slot="ledger-row"]')].find((r) => r.textContent.includes('Ray White'));
		const button = [...row.children].find((c) => c.tagName === 'BUTTON');
		return { rest: getComputedStyle(button).boxShadow };
	});
	await page.focus('[aria-label^="Select Ray White"]');
	await page.keyboard.press('Tab');
	const focused = await page.evaluate(() => ({
		label: document.activeElement.getAttribute('aria-label') ?? '',
		shadow: getComputedStyle(document.activeElement).boxShadow,
		visible: document.activeElement.matches(':focus-visible')
	}));
	check(
		'Ledger: the keyboard reaches a row’s Open control and it wears the house ring',
		focused.label.startsWith('Open Ray White') && focused.visible && focused.shadow !== ring.rest && /inset/.test(focused.shadow),
		`${focused.label}: ${focused.shadow} (at rest ${ring.rest})`
	);

	// The head stays at the top while the rows scroll under it.
	const headTop = m.head.top;
	await page.evaluate(() => (document.querySelector('[data-slot="ledger-rows"]').scrollTop = 600));
	const afterScroll = await page.evaluate(() => document.querySelector('[data-slot="ledger-head"]').getBoundingClientRect().top);
	check('Ledger: the head card stays put while the rows scroll', Math.abs(afterScroll - headTop) < 0.5, `top ${headTop.toFixed(1)} → ${afterScroll.toFixed(1)}`);
	// Needs 1–4 of 02/10/2026: sorting heads, one control for every group, the review chip, conversions.
	await page.evaluate(() => (document.querySelector('[data-slot="ledger-rows"]').scrollTop = 0));
	const grouping = await page.evaluate(() => {
		const centreX = (el) => {
			const r = el.getBoundingClientRect();
			return (r.left + r.right) / 2;
		};
		const all = document.querySelector('[data-slot="ledger-all-groups"] svg');
		const chev = document.querySelector('[data-slot="ledger-group"] svg');
		const row = [...document.querySelectorAll('[data-slot="ledger-row"]')].find((r) => r.textContent.includes('Ray White'));
		const chip = row.querySelector('[data-slot="ledger-review"]');
		const title = row.querySelector('[data-slot="ledger-title"]');
		const first = title.firstElementChild;
		const text = first.firstElementChild;
		const rows = [...document.querySelectorAll('[data-slot="ledger-row"]')];
		const plain = rows.find((r) => r.textContent.includes('Bitcoin'))?.querySelector('[data-slot="ledger-amount"]');
		const green = rows.find((r) => r.textContent.includes('Ray White') && !r.textContent.includes('Bitcoin'))?.querySelector('[data-slot="ledger-amount"]');
		return {
			allX: centreX(all),
			chevX: centreX(chev),
			chipMid: (chip.getBoundingClientRect().top + chip.getBoundingClientRect().bottom) / 2,
			lineMid: (first.getBoundingClientRect().top + first.getBoundingClientRect().bottom) / 2,
			chipAfterTitle: chip.getBoundingClientRect().left >= text.getBoundingClientRect().right - 0.5,
			chipInLineOne: first.contains(chip),
			plainInk: plain ? getComputedStyle(plain).color : '',
			greenInk: green ? getComputedStyle(green).color : ''
		};
	});
	check('Ledger: the all-groups chevron sits over the group chevrons in the one gutter', Math.abs(grouping.allX - grouping.chevX) < 1, `head ${grouping.allX.toFixed(1)}, group ${grouping.chevX.toFixed(1)}`);
	check('Ledger: the review chip sits on line one, after the title and centred with it', grouping.chipInLineOne && grouping.chipAfterTitle && Math.abs(grouping.chipMid - grouping.lineMid) < 1.5, `chip ${grouping.chipMid.toFixed(1)}, line ${grouping.lineMid.toFixed(1)}`);
	check('Ledger: a conversion’s amount is plain, not income green', grouping.plainInk !== m.successInk && grouping.greenInk === m.successInk, `plain ${grouping.plainInk}, income ${grouping.greenInk}`);
	await page.click('[data-slot="ledger-all-groups"]');
	check('Ledger: the head control closes every group at once', (await page.locator('[data-slot="ledger-row"]').count()) === 0 && (await page.locator('[data-slot="ledger-group"]').count()) >= 3);
	await page.click('[data-slot="ledger-all-groups"]');
	check('Ledger: and opens them all again', (await page.locator('[data-slot="ledger-row"]').count()) > 0);
	const before = await measureLedger();
	await page.click('[aria-label="Sort by Amount"]');
	m = await measureLedger();
	const sorted = await page.evaluate(() =>
		[...document.querySelectorAll('[data-slot="ledger-card"]')].map((card) =>
			[...card.querySelectorAll('[data-slot="ledger-amount"]')].map((a) => Number(a.textContent.replace(/[^\d.-]/g, '').replace(/^\(?(.*)$/, '$1')) * (a.textContent.includes('(') ? -1 : 1))
		)
	);
	check(
		'Ledger sorted: the groups and their cards stay, head still on the rows to the pixel, largest first inside each group',
		m.cards.length === before.cards.length && m.groups.length === before.groups.length && m.groups.length > 1 && m.cards[0].left === m.head.left && Math.abs(m.cards[0].width - m.head.width) < 0.5 && m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5) && sorted.every((card) => card.slice(1).every((v, i) => card[i] >= v)),
		`${m.cards.length} cards, ${m.groups.length} groups, ${sorted.map((c) => c.slice(0, 3).join('/')).join(' | ')}`
	);
	await page.click('[aria-label^="Sorted by Amount, descending"]');
	const asc = await page.getAttribute('[data-slot="ledger-sort"][data-sort]', 'data-sort');
	await page.click('[aria-label^="Sorted by Amount, ascending"]');
	check('Ledger: a third click on the head clears the sort', asc === 'asc' && (await page.locator('[data-slot="ledger-sort"][data-sort]').count()) === 0 && (await page.locator('[aria-label="Sort by Amount"]').count()) === 1);
	check('Ledger: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// A long title gives way to the review chip, on a phone and on a laptop.
	for (const [w, label] of [[390, 'phone'], [1000, 'narrow']]) {
		({ context, page, errors } = await open('surface=ledger&longchip=1', { width: w, height: 900 }, 'light'));
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-slot="ledger-row"]');
		const fit = await page.evaluate(() => {
			const row = [...document.querySelectorAll('[data-slot="ledger-row"]')].find((r) => r.textContent.includes('Ray White Real'));
			const chip = row.querySelector('[data-slot="ledger-review"]');
			const text = chip.parentElement.firstElementChild;
			const card = row.closest('[data-slot="ledger-card"]').getBoundingClientRect();
			const c = chip.getBoundingClientRect();
			return { lines: Math.round(text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight)), whole: text.scrollHeight <= text.clientHeight + 1, chipWide: c.width, chipWithin: c.right <= card.right && c.left >= card.left, label: chip.textContent.trim() };
		});
		// The fixture's payee needs four lines at 390px, so there the second line is the last and ends in an
		// ellipsis; at 1000px it fits in one or two, by the face the machine has.
		const fits = w > 390 ? fit.lines <= 2 && fit.whole : fit.lines === 2 && !fit.whole;
		check(`Ledger ${label}: the title ${w > 390 ? 'is whole on two lines at most' : 'wraps to two lines and is clamped there'} beside the review chip, which keeps its width`, fits && fit.chipWithin && fit.chipWide > 40 && fit.label === 'Review', JSON.stringify(fit));
		await context.close();
	}

	// The attachment paperclip stays with the payee's last word however it wraps.
	for (const w of [411, 1440]) {
		({ context, page, errors } = await open('surface=ledger&longclip=1', { width: w, height: 900 }, 'light'));
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-slot="ledger-row"]');
		const clip = await page.evaluate(() => {
			const row = [...document.querySelectorAll('[data-slot="ledger-row"]')].find((r) => r.textContent.includes('Bunnings Warehouse Albion'));
			const icon = row.querySelector('[data-slot="ledger-attachment"]');
			const run = icon.parentElement;
			const lastWord = document.createRange();
			lastWord.selectNodeContents(run.firstChild);
			const lines = [...lastWord.getClientRects()];
			const word = lines.at(-1);
			const i = icon.getBoundingClientRect();
			const text = run.parentElement.getBoundingClientRect();
			return { onLastLine: (i.top + i.bottom) / 2 > word.top && (i.top + i.bottom) / 2 < word.bottom && word.top > Math.min(...lines.map((l) => l.top)) - 1, mid: Math.abs((i.top + i.bottom) / 2 - (word.top + word.bottom) / 2), gap: i.left - word.right, whole: run.parentElement.scrollHeight <= run.parentElement.clientHeight + 1, inside: i.right <= text.right + 0.5, lines: Math.round(text.height / parseFloat(getComputedStyle(run.parentElement).lineHeight)) };
		});
		await page.screenshot({ path: `harness/dist/ledger-clip-${w}.png` });
		check(`Ledger ${w}px: the paperclip sits on the payee's last line, beside its last word`, clip.onLastLine && clip.mid < 3 && clip.gap >= 0 && clip.gap < 12 && clip.inside && clip.whole, JSON.stringify(clip));
		await context.close();
	}

	// By day, the date heads the group and its column goes; the head still lines up.
	({ context, page, errors } = await open('surface=ledger&period=day&balance=1', { width: 1440, height: 900 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="ledger-row"]');
	m = await measureLedger();
	check(
		'Ledger by day: the date heads each group and the Date column goes, the balance last',
		!m.headTexts.includes('Date') &&
			m.headTexts.at(-1) === 'Balance' &&
			/^Thursday 1 Oct/.test(m.groups[0]?.text ?? '') &&
			m.groups.every((g) => !g.text.includes('In $')),
		`${m.headTexts.join(' | ')}; first group "${m.groups[0]?.text}"`
	);
	check(
		'Ledger by day, light: the head still sits on the rows and the cards on the raised surface',
		m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5) && m.cardBg !== m.groundBg,
		`card ${m.cardBg}, ground ${m.groundBg}`
	);
	check('Ledger by day: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// The gutter holds the group chevron and the tick boxes; holding neither, it is the card's inset
	// alone, and the column heads, the rows and the group headings start there together (godswood, 25/11/2026).
	for (const [query, gutter, holds] of [
		['period=day&ticks=0', 0.5, 'nothing'],
		['period=none&ticks=0', 0.5, 'nothing'],
		['period=month&ticks=0', 2.5, 'the chevron'],
		['period=day', 3.5, 'the tick box'],
		['period=month', 3.5, 'the chevron and the tick box']
	]) {
		({ context, page, errors } = await open(`surface=ledger&${query}`, { width: 1440, height: 900 }, 'dark'));
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-slot="ledger-row"]');
		m = await measureLedger();
		const want = (gutter + 0.5) * m.rem; // the gutter and a cell's own padding
		const starts = [m.lead.head, m.lead.row, ...(query.includes('none') ? [] : [m.lead.group])];
		check(
			`Ledger ${query}: a gutter holding ${holds} starts the head, the rows and the headings ${gutter + 0.5}rem in`,
			starts.every((x) => x !== null && Math.abs(x - want) < 0.5),
			`want ${want}px; ${JSON.stringify(m.lead)}`
		);
		check(`Ledger ${query}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// A row opened in place lifts out of its card: the card splits around it.
	({ context, page, errors } = await open('surface=ledger&open=3', { width: 1440, height: 900 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-probe="ledger-editor"]');
	const lifted = await page.evaluate(() => {
		const open = document.querySelector('[data-slot="ledger-open"]');
		const r = open.getBoundingClientRect();
		const above = open.parentElement.previousElementSibling.getBoundingClientRect();
		const below = open.parentElement.nextElementSibling.getBoundingClientRect();
		const probe = document.createElement('span');
		probe.style.color = 'var(--color-primary)';
		document.body.append(probe);
		const accent = getComputedStyle(probe).color;
		probe.remove();
		const style = getComputedStyle(open);
		return {
			gapAbove: r.top - above.bottom,
			gapBelow: below.top - r.bottom,
			rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
			shadow: style.boxShadow,
			edge: style.borderTopColor,
			accent
		};
	});
	check(
		'Ledger: an opened row lifts out of its card, a clear 1rem from the rows either side, with shadow and the accent edge',
		lifted.gapAbove >= lifted.rem - 0.5 && lifted.gapBelow >= lifted.rem - 0.5 && lifted.shadow !== 'none' && lifted.edge === lifted.accent,
		`gap ${lifted.gapAbove.toFixed(1)}/${lifted.gapBelow.toFixed(1)} on a ${lifted.rem}px rem, shadow ${lifted.shadow}, edge ${lifted.edge} (accent ${lifted.accent})`
	);
	check('Ledger opened: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// A module's cell holding a control: the click is the control's, and a plain cell still opens the row.
	({ context, page, errors } = await open('surface=ledger&labels=1', { width: 1440, height: 900 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-probe="ledger-label"]');
	// By coordinates, not by locator: a control the row's button swallows must fail this check, not time out.
	const at = await page.evaluate(() => {
		const r = document.querySelector('[data-probe="ledger-label"]').getBoundingClientRect();
		return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
	});
	await page.mouse.click(at.x, at.y);
	const chip = await page.evaluate(() => ({
		clicked: document.querySelector('[data-probe="ledger-label-clicked"]').textContent,
		opened: !!document.querySelector('[data-probe="ledger-editor"]')
	}));
	check('Ledger: a control in a module’s cell takes its own click', chip.clicked === '4:tax' && !chip.opened, JSON.stringify(chip));
	if (!chip.opened) {
		const bunnings = await page.evaluate(() => {
			const row = [...document.querySelectorAll('[data-slot="ledger-row"]')].find((r) => r.textContent.includes('Bunnings'));
			const r = row.querySelector('[data-slot="ledger-amount"]').getBoundingClientRect();
			return { x: r.left + 4, y: (r.top + r.bottom) / 2 };
		});
		await page.mouse.click(bunnings.x, bunnings.y);
	}
	const opened = await page.evaluate(() => document.querySelector('[data-probe="ledger-editor"]')?.textContent.trim() ?? '');
	check('Ledger: a click on a plain cell still opens the row', !chip.opened && opened.startsWith('Editing Bunnings'), opened);
	check('Ledger with a control in a cell: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// An account with years of history: only the rows near the view mount, wherever it scrolls.
	for (const period of ['none', 'month']) {
		const t0 = Date.now();
		({ context, page, errors } = await open(`surface=ledger&many=5000&period=${period}`, { width: 1440, height: 900 }, 'dark'));
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-slot="ledger-row"]');
		const firstRow = Date.now() - t0;
		const atTop = await measureLedger();
		const mountedAtTop = await page.evaluate(() => document.querySelectorAll('[data-slot="ledger-row"]').length);
		// Halfway down, then at the very end: rows under the head, the head still on them.
		await page.evaluate(() => {
			const el = document.querySelector('[data-slot="ledger-rows"]');
			el.scrollTop = el.scrollHeight / 2;
		});
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const middle = await page.evaluate(() => {
			const list = document.querySelector('[data-slot="ledger-rows"]').getBoundingClientRect();
			const head = document.querySelector('[data-slot="ledger-head"]');
			const below = head.getBoundingClientRect().bottom;
			const row = [...document.querySelectorAll('[data-slot="ledger-row"]')].find((r) => r.getBoundingClientRect().top >= below);
			const cells = [...row.children].filter((c) => c.tagName !== 'BUTTON').slice(1).map((c) => c.getBoundingClientRect());
			const heads = [...head.children].slice(1).map((c) => c.getBoundingClientRect());
			return {
				mounted: document.querySelectorAll('[data-slot="ledger-row"]').length,
				rowTop: row.getBoundingClientRect().top - below,
				inView: row.getBoundingClientRect().bottom <= list.bottom,
				aligned: heads.length === cells.length && heads.every((h, i) => Math.abs(h.left - cells[i].left) < 0.5 && Math.abs(h.right - cells[i].right) < 0.5)
			};
		});
		await page.evaluate(() => {
			const el = document.querySelector('[data-slot="ledger-rows"]');
			el.scrollTop = el.scrollHeight;
		});
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const end = await page.evaluate(() => {
			const list = document.querySelector('[data-slot="ledger-rows"]');
			const rows = [...document.querySelectorAll('[data-slot="ledger-row"]')];
			const lastRow = rows.at(-1).getBoundingClientRect();
			return {
				padBottom: document.querySelector('[data-slot="ledger-body"]').style.paddingBottom,
				lastInView: lastRow.bottom <= list.getBoundingClientRect().bottom && lastRow.bottom > list.getBoundingClientRect().top
			};
		});
		check(
			`Ledger at 5,000 rows by ${period}: a screen of rows mounts, not the account`,
			mountedAtTop > 10 && mountedAtTop < 100 && middle.mounted < 100,
			`${mountedAtTop} rows mounted at the top, ${middle.mounted} halfway; first row in ${firstRow}ms`
		);
		check(
			`Ledger at 5,000 rows by ${period}: the head sits on the rows at the top and halfway down`,
			atTop.headEdges.every(([l, r], i) => Math.abs(l - atTop.rowEdges[i][0]) < 0.5 && Math.abs(r - atTop.rowEdges[i][1]) < 0.5) &&
				middle.aligned &&
				middle.inView &&
				middle.rowTop < 120,
			`halfway: first row ${middle.rowTop.toFixed(1)}px under the head, aligned ${middle.aligned}`
		);
		check(
			`Ledger at 5,000 rows by ${period}: the last row is reached at the end`,
			end.padBottom === '0px' && end.lastInView,
			JSON.stringify(end)
		);
		check(`Ledger at 5,000 rows by ${period}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// A laptop's ledger: the narrow tracks, and still the head on the rows.
	({ context, page, errors } = await open('surface=ledger&balance=1', { width: 1000, height: 800 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="ledger-row"]');
	m = await measureLedger();
	check(
		'Ledger at 1000px: the narrow tracks, the head on the rows, nothing sideways',
		m.layout === 'narrow' &&
			Math.abs(m.dateTrack - 68) < 1 &&
			m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5) &&
			m.overflow <= 0,
		`layout ${m.layout}, date track ${m.dateTrack.toFixed(1)}px, overflow ${m.overflow}px`
	);
	check('Ledger at 1000px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// A phone: the phone's list, and nothing sideways.
	({ context, page, errors } = await open('surface=ledger&balance=1', { width: 390, height: 844 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="ledger-row"]');
	m = await measureLedger();
	check(
		'Ledger at 390px: the phone’s list, with nothing sideways',
		m.layout === 'phone' && m.head === null && m.overflow <= 0 && m.docOverflow <= 0,
		`layout ${m.layout}, rows overflow ${m.overflow}px, document ${m.docOverflow}px`
	);
	check('Ledger at 390px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// A touch phone: a row's own controls are above its open button, 44px of them for the paperclip.
	{
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		await page.goto(`http://127.0.0.1:${PORT}/index.html?surface=ledger`, { waitUntil: 'load' });
		await page.waitForSelector('[data-slot="ledger-attachment"]');
		const hit = await page.evaluate(() =>
			['ledger-attachment', 'ledger-not-printed'].map((slot) => {
				const el = document.querySelector(`[data-slot="${slot}"]`);
				el.scrollIntoView({ block: 'center' });
				const r = el.getBoundingClientRect();
				const reach = slot === 'ledger-attachment' ? 21 : r.height / 2 - 1;
				return [-reach, 0, reach].every((dy) => el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + dy)));
			})
		);
		check('Ledger on a touch phone: the paperclip and the badge take their own taps', hit.every(Boolean), JSON.stringify(hit));
		await context.close();
	}

	// The operator's desk: the wide tracks, and the head still on the rows.
	({ context, page, errors } = await open('surface=ledger&balance=1', { width: 3360, height: 1400 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="ledger-row"]');
	m = await measureLedger();
	check(
		'Ledger at 3360px: the wide tracks, and the head on the rows',
		m.layout === 'wide' &&
			Math.abs(m.dateTrack - 7 * 21) < 1 && // 7rem on a root grown to 21px (3360 / 160)
			m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5),
		`layout ${m.layout}, date track ${m.dateTrack.toFixed(1)}px`
	);
	check('Ledger at 3360px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── The ledger's look for lists that are not money, and a record's page (radar-hooves/godswood, 08/10/2026) ──
// RecordList wears the Ledger's look, so the same layout facts are held: the
// head card's columns on the rows' to the pixel, nothing sideways at a phone's
// width, the wide-only columns arriving at the operator's 3360px desk. A
// record page's aside (a `tool` page's, at the frame's right edge) holds one
// opened item that is as tall as what it holds up to the column and then
// scrolls inside itself; its document takes the item's place at every width,
// never a third pane beside the column.
{
	const measureRecords = (page) =>
		page.evaluate(() => {
			const list = document.querySelector('[data-slot="record-list"]');
			const head = document.querySelector('[data-slot="record-head"]');
			const row = document.querySelector('[data-slot="record-row"]');
			const cells = (el) =>
				[...el.children].filter((c) => !c.matches('[data-slot="record-open"]')).map((c) => {
					const r = c.getBoundingClientRect();
					return [r.left, r.right];
				});
			const region = document.querySelector('[data-slot="app-shell-content"]');
			return {
				layout: list?.dataset.layout,
				listWidth: list?.getBoundingClientRect().width,
				heads: head ? [...head.children].map((c) => c.textContent.trim()) : null,
				headEdges: head ? cells(head) : [],
				rowEdges: row && head ? cells(row) : [],
				overflow: region.scrollWidth - region.clientWidth,
				docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
			};
		});

	let { context, page, errors } = await open('surface=records', { width: 1440, height: 900 }, 'light');
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-row"]');
	let m = await measureRecords(page);
	check(
		'RecordList at 1440px: the head card’s columns on the rows’, the wide-only columns held back',
		m.layout === 'narrow' &&
			JSON.stringify(m.heads) === JSON.stringify(['Property', 'Value', 'LVR', 'Rent / wk']) &&
			m.headEdges.length === m.rowEdges.length &&
			m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5),
		`layout ${m.layout}, heads ${JSON.stringify(m.heads)}, head ${JSON.stringify(m.headEdges)} vs row ${JSON.stringify(m.rowEdges)}`
	);
	check('RecordList at 1440px: nothing sideways', m.overflow <= 0 && m.docOverflow <= 0, `${m.overflow}px, document ${m.docOverflow}px`);
	// A row is a link; a module's control in a cell is its own.
	const target = await page.evaluate(() => {
		const row = document.querySelector('[data-slot="record-row"]');
		const r = row.getBoundingClientRect();
		return document.elementFromPoint(r.left + r.width * 0.6, (r.top + r.bottom) / 2)?.closest('a')?.getAttribute('href') ?? 'none';
	});
	check('RecordList: a click on a row’s cells reaches its link', target === '#/property/3', target);
	check('RecordList at 1440px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	({ context, page, errors } = await open('surface=records&list=tools', { width: 1440, height: 900 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-probe="tool-run"]');
	await page.getByRole('button', { name: 'Open', exact: true }).click({ timeout: 3000 });
	check(
		'RecordList: a control in a module’s cell takes its own click',
		(await page.locator('[data-probe="tool-ran"]').textContent()) === 'split',
		await page.locator('[data-probe="tool-ran"]').textContent()
	);
	await context.close();

	({ context, page, errors } = await open('surface=records&list=managers', { width: 1440, height: 700 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-group"]');
	const held = await page.evaluate(() => {
		const rows = document.querySelector('[data-slot="record-rows"]');
		const head = document.querySelector('[data-slot="record-head"]');
		const before = head.getBoundingClientRect().top;
		rows.scrollTop = 200;
		const label = document.querySelector('[data-slot="record-group"]');
		const card = label.parentElement.nextElementSibling;
		return {
			scrolls: rows.scrollHeight > rows.clientHeight,
			drift: Math.abs(head.getBoundingClientRect().top - before),
			labelOutside: !label.closest('[data-slot="record-card"]') && card?.matches('[data-slot="record-card"]')
		};
	});
	check(
		'RecordList, grouped: its rows scroll under a head that stays, each label on the ground above its card',
		held.scrolls && held.drift < 0.5 && held.labelOutside,
		JSON.stringify(held)
	);
	// The viewer's grouping sits in the Columns menu beside the columns, as the Ledger's period does.
	const groupLabels = () =>
		page.$$eval('[data-slot="record-group"] h3', (hs) => hs.map((h) => h.textContent.trim()));
	const byStatus = await groupLabels();
	await page.getByRole('button', { name: 'Columns and grouping' }).click({ timeout: 3000 });
	const groupMenu = page.locator('[data-slot="record-columns"]');
	await groupMenu.getByRole('radio', { name: 'Fee' }).click({ timeout: 3000 });
	const byFee = await groupLabels();
	const groupMenuBox = await groupMenu.boundingBox();
	await page.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/records-grouping-fee.png` });
	check(
		'RecordList: the viewer regroups from the Columns menu, by status first, then by fee A to Z',
		JSON.stringify(byStatus) === JSON.stringify(['Managing now', 'Before', 'No property on record']) &&
			JSON.stringify(byFee) === JSON.stringify(['8.5%', '9%', 'No fee on file']) &&
			(await groupMenu.getByRole('radio', { name: 'None' }).count()) === 1 &&
			groupMenuBox !== null && groupMenuBox.x + groupMenuBox.width <= 1440,
		`status ${JSON.stringify(byStatus)}, fee ${JSON.stringify(byFee)}, menu ${JSON.stringify(groupMenuBox)}`
	);
	// Every choice a row of its own inside the menu, however long its label: none overlaps another or clips.
	const choiceBoxes = await groupMenu.getByRole('radio').evaluateAll((els) =>
		els.map((el) => {
			const r = el.getBoundingClientRect();
			const t = el.querySelector('span:last-child');
			return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, clipped: t.scrollWidth > t.clientWidth };
		})
	);
	const menuBox = await groupMenu.boundingBox();
	check(
		'RecordList: the Group by choices stack one a row inside the menu, a long label wrapping, none overlapping or clipped',
		choiceBoxes.length === 4 &&
			choiceBoxes.every(
				(b, i) =>
					!b.clipped && b.left >= menuBox.x && b.right <= menuBox.x + menuBox.width && (i === 0 || b.top >= choiceBoxes[i - 1].bottom - 0.5)
			),
		JSON.stringify(choiceBoxes)
	);
	check('RecordList, grouped: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	({ context, page, errors } = await open('surface=records', { width: 390, height: 844 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-row"]');
	m = await measureRecords(page);
	check(
		'RecordList at 390px: the phone’s list, with nothing sideways',
		m.layout === 'phone' && m.heads === null && m.overflow <= 0 && m.docOverflow <= 0,
		`layout ${m.layout}, overflow ${m.overflow}px, document ${m.docOverflow}px`
	);
	const bar = await page.evaluate(() => {
		const b = document.querySelector('[data-slot="list-toolbar"]');
		const texts = [...b.querySelectorAll('h2, h2 + span')];
		const title = b.querySelector('h2').getBoundingClientRect();
		const controls = b.querySelector('[data-slot="list-toolbar-controls"]').getBoundingClientRect();
		const end = b.getBoundingClientRect().right - parseFloat(getComputedStyle(b).paddingRight);
		return {
			n: texts.length,
			cut: texts.filter((t) => getComputedStyle(t).textOverflow === 'ellipsis' || t.scrollWidth > t.clientWidth).length,
			over: b.scrollWidth > b.clientWidth,
			dropped: controls.top >= title.bottom,
			atEnd: Math.abs(controls.right - end) < 1
		};
	});
	check(
		'ListToolbar at 390px: crowded, the controls drop together to a line of their own at the end, and the title and count stay whole',
		bar.n === 2 && bar.cut === 0 && !bar.over && bar.dropped && bar.atEnd,
		JSON.stringify(bar)
	);
	await context.close();

	// godswood, via the master-project orchestrator (app-factory#35): a 1280px
	// window with the rail open and the ContextColumn standing leaves the list
	// a laptop's width, which is a laptop's list, not a phone's.
	({ context, page, errors } = await open('surface=records', { width: 1280, height: 800 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-row"]');
	m = await measureRecords(page);
	const columnWidth = await page.evaluate(() => document.querySelector('aside.ds-page-aside').getBoundingClientRect().width);
	check(
		'RecordList at 1280px beside the ContextColumn: the desktop layout, head card and columns',
		columnWidth >= 320 && m.layout === 'narrow' && m.heads !== null && m.heads.length >= 4,
		`list ${m.listWidth}px, column ${columnWidth}px, layout ${m.layout}, heads ${JSON.stringify(m.heads)}`
	);
	await context.close();

	({ context, page, errors } = await open('surface=records', { width: 3360, height: 1400 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-row"]');
	m = await measureRecords(page);
	check(
		'RecordList at 3360px: the wide columns arrive, the heads still on the rows',
		m.layout === 'wide' &&
			m.heads.includes('Loan') &&
			m.heads.includes('Manager') &&
			m.headEdges.every(([l, r], i) => Math.abs(l - m.rowEdges[i][0]) < 0.5 && Math.abs(r - m.rowEdges[i][1]) < 0.5),
		`layout ${m.layout}, heads ${JSON.stringify(m.heads)}`
	);
	await context.close();

	// The record page.
	const measureRecord = (page) =>
		page.evaluate(() => {
			const box = (el) => {
				if (!el) return null;
				const r = el.getBoundingClientRect();
				return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
			};
			const aside = document.querySelector('aside.ds-page-aside');
			const item = aside?.querySelector('[data-slot="context-column-item"]');
			const body = item?.querySelector('[data-slot="panel-body"]');
			// A third pane beside the column no longer exists; its absence is the claim.
			const third = document.querySelector('[data-slot="context-column-document"]');
			const pane = document.querySelector('[data-slot="document-pane"]');
			const pageImg = pane?.querySelector('img');
			const primary = aside?.previousElementSibling;
			const region = document.querySelector('[data-slot="app-shell-content"]');
			return {
				aside: box(aside),
				asidePad: aside
					? ['paddingTop', 'paddingBottom'].reduce((sum, side) => sum + parseFloat(getComputedStyle(aside.querySelector('.ds-page-aside-body'))[side]), 0)
					: 0,
				item: box(item),
				bodyScrolls: body ? body.scrollHeight > body.clientHeight + 1 : null,
				third: box(third),
				pane: box(pane),
				paneInAside: !!(pane && aside?.contains(pane)),
				page: box(pageImg),
				primary: box(primary),
				overflow: region.scrollWidth - region.clientWidth
			};
		});

	({ context, page, errors } = await open('surface=record', { width: 1440, height: 1100 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="context-column-item"]');
	let r = await measureRecord(page);
	check(
		'Record page, tall: the opened item is as tall as what it holds, short of the column',
		r.item && r.aside && r.item.height < r.aside.height - 20 && r.bodyScrolls === false,
		`item ${r.item?.height}px in a ${r.aside?.height}px column, scrolls ${r.bodyScrolls}`
	);
	await context.close();

	({ context, page, errors } = await open('surface=record', { width: 1440, height: 600 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="context-column-item"]');
	r = await measureRecord(page);
	check(
		'Record page, short: the opened item stops at the column and scrolls inside itself',
		r.item && r.aside && r.item.bottom <= r.aside.bottom + 0.5 && r.bodyScrolls === true,
		`item bottom ${r.item?.bottom} vs column ${r.aside?.bottom}, scrolls ${r.bodyScrolls}`
	);
	// A click on another section swaps the item; nothing in the left pane moves.
	const before = await page.evaluate(() => document.querySelector('[data-probe="sections"]').getBoundingClientRect().top);
	await page.getByRole('button', { name: 'Open Insurance' }).click();
	const swapped = await page.evaluate(() => ({
		title: document.querySelector('[data-slot="context-column-item"] h2')?.textContent?.trim(),
		top: document.querySelector('[data-probe="sections"]').getBoundingClientRect().top,
		current: document.querySelector('[data-slot="record-open"][aria-current="true"]')?.getAttribute('aria-label')
	}));
	check(
		'Record page: a click on a section swaps the column, marks the line, moves nothing else',
		swapped.title === 'Insurance' && swapped.current === 'Open Insurance' && Math.abs(swapped.top - before) < 0.5,
		JSON.stringify(swapped)
	);
	check('Record page: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	({ context, page, errors } = await open('surface=record&doc=1', { width: 1440, height: 900 }, 'dark'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="document-pane"] img');
	await page.waitForFunction(() => document.querySelector('[data-slot="document-pane"] img')?.getBoundingClientRect().width > 0);
	r = await measureRecord(page);
	check(
		'Record page at 1440px: the document takes the item’s place in the aside, fills it to its padding, its page fitted inside',
		r.paneInAside &&
			!r.third &&
			Math.abs(r.pane.height + r.asidePad - r.aside.height) < 1 &&
			r.page.width > 0 &&
			r.page.left >= r.pane.left &&
			r.page.right <= r.pane.right &&
			r.page.bottom <= r.pane.bottom,
		JSON.stringify({ pane: r.pane, aside: r.aside, page: r.page })
	);
	await context.close();

	({ context, page, errors } = await open('surface=record&doc=1', { width: 1920, height: 1080 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="document-pane"] img');
	await page.waitForFunction(() => document.querySelector('[data-slot="document-pane"] img')?.getBoundingClientRect().width > 0);
	r = await measureRecord(page);
	check(
		'Record page, a 1920px screen: the document still takes the item’s place in the one aside, never a third pane beside it',
		r.paneInAside &&
			!r.third &&
			r.primary.right <= r.aside.left &&
			r.overflow <= 0,
		JSON.stringify({ primary: r.primary, aside: r.aside, third: r.third, overflow: r.overflow })
	);
	check('Record page at 1920px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	({ context, page, errors } = await open('surface=record', { width: 1440, height: 900 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-switcher-trigger"]');
	const trigger = await page.evaluate(() => {
		const t = document.querySelector('[data-slot="record-switcher-trigger"]');
		const s = getComputedStyle(t);
		return { border: s.borderTopWidth, chevronInside: !!t.querySelector('svg') && t.querySelector('svg').getBoundingClientRect().right <= t.getBoundingClientRect().right };
	});
	const step = await page.evaluate(() => {
		const box = (s) => document.querySelector(s).getBoundingClientRect();
		const crumb = box('[data-testid="ds-shell-title"] li:last-child > span');
		const mark = box('[data-slot="record-switcher-separator"]');
		const picker = box('[data-slot="record-switcher-trigger"]');
		return { chevron: !!document.querySelector('[data-slot="record-switcher-separator"] svg'), before: mark.left - crumb.right, after: picker.left - mark.right };
	});
	check(
		'RecordSwitcher in the bar: the breadcrumbs’ chevron, spaced as theirs, directly after the trail',
		step.chevron && Math.abs(step.before - 6) < 1 && Math.abs(step.after - 6) < 1,
		JSON.stringify(step)
	);
	await page.getByRole('button', { name: '4. Banksia: switch to another property' }).click();
	await page.waitForSelector('[data-slot="record-switcher-item"]');
	const menu = await page.evaluate(() => ({
		highlighted: document.querySelector('[data-slot="record-switcher-item"][aria-selected="true"]')?.textContent?.trim(),
		thumbs: document.querySelectorAll('[data-slot="record-switcher-item"] [data-slot="record-thumbnail"]').length,
		focused: document.activeElement?.getAttribute('role')
	}));
	check(
		'RecordSwitcher: a raised control with its chevron inside, opening on the open record with the search focused',
		trigger.border !== '0px' && trigger.chevronInside && menu.highlighted?.startsWith('4. Banksia') && menu.thumbs === 5 && menu.focused === 'combobox',
		JSON.stringify({ trigger, menu })
	);
	await page.keyboard.type('eum');
	await page.keyboard.press('Enter');
	const went = await page
		.waitForFunction(() => location.hash === '#/property/1', null, { timeout: 3000 })
		.then(() => true, () => false);
	check('RecordSwitcher: typed and chosen by keyboard, it goes to that record', went, await page.evaluate(() => location.hash));
	check('RecordSwitcher: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// A phone: the bar's second row is the switcher and its tabs, no breadcrumb, and every page reachable.
	({ context, page, errors } = await open('surface=record', { width: 390, height: 844 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-switcher-trigger"]');
	const phone = await page.evaluate(() => {
		const row = document.querySelector('[data-testid="ds-shell-controls"]');
		const title = document.querySelector('[data-testid="ds-shell-title"] li:last-child > span');
		const nav = row.querySelector('nav');
		const vis = (el) => el && el.getBoundingClientRect().width > 0;
		const last = nav.lastElementChild;
		last.scrollIntoView({ inline: 'end' });
		const r = row.getBoundingClientRect();
		const l = last.getBoundingClientRect();
		const trigger = row.querySelector('[data-slot="record-switcher-trigger"]').getBoundingClientRect();
		return {
			title: !!title && vis(title) && title.getBoundingClientRect().right <= innerWidth && title.getBoundingClientRect().top < row.getBoundingClientRect().top && getComputedStyle(title).textOverflow === 'ellipsis',
			separator: vis(row.querySelector('[data-slot="record-switcher-separator"]')),
			scrolls: nav.scrollWidth > nav.clientWidth,
			lastInRow: l.right <= r.right + 1 && l.left >= r.left,
			triggerInRow: trigger.right <= r.right + 1,
			pageOverflow: document.documentElement.scrollWidth - innerWidth
		};
	});
	check(
		'RecordSwitcher at 390px: the title leads the bar in the first row, no breadcrumb, the tabs scroll in the second row and the last page is reachable',
		phone.title && !phone.separator && phone.scrolls && phone.lastInRow && phone.triggerInRow && phone.pageOverflow <= 0,
		JSON.stringify(phone)
	);
	// A tab out of sight is never silent: the strip fades the edge that has more, and the fade follows the scroll.
	const edge = async () =>
		page.evaluate(() => {
			const nav = document.querySelector('[data-testid="ds-shell-controls"] nav');
			const css = getComputedStyle(nav);
			const mask = css.maskImage || css.webkitMaskImage;
			return {
				before: nav.hasAttribute('data-more-before'),
				after: nav.hasAttribute('data-more-after'),
				masked: !!mask && mask !== 'none',
				start: css.getPropertyValue('--fade-start').trim(),
				end: css.getPropertyValue('--fade-end').trim()
			};
		});
	await page.evaluate(() => (document.querySelector('[data-testid="ds-shell-controls"] nav').scrollLeft = 0));
	await page.waitForFunction(() => !document.querySelector('[data-testid="ds-shell-controls"] nav').hasAttribute('data-more-before'));
	const atStart = await edge();
	await page.evaluate(() => document.querySelector('[data-testid="ds-shell-controls"] nav').lastElementChild.scrollIntoView({ inline: 'end' }));
	await page.waitForFunction(() => !document.querySelector('[data-testid="ds-shell-controls"] nav').hasAttribute('data-more-after'));
	const atEnd = await edge();
	check(
		'RecordSwitcher at 390px: the strip fades the edge with more tabs beyond it, and the fade moves with the scroll',
		atStart.after && !atStart.before && atEnd.before && !atEnd.after && atStart.masked &&
			atStart.start === '0px' && atStart.end === '1.5rem' && atEnd.start === '1.5rem' && atEnd.end === '0px',
		JSON.stringify({ atStart, atEnd })
	);
	const sub = await page.evaluate(() => {
		const p = [...document.querySelectorAll('header p')].find((e) => e.textContent.startsWith('House and granny flat'));
		return { lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)), whole: p.scrollWidth <= p.clientWidth };
	});
	check('Panel at 390px: a long subtitle wraps, whole', sub.lines > 1 && sub.whole, JSON.stringify(sub));
	await context.close();

	// Opened on its last page, the strip starts scrolled to it: the open tab is in view, the fade on the edge behind it.
	({ context, page, errors } = await open('surface=record&page=Tenancy', { width: 390, height: 844 }, 'light'));
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-slot="record-switcher-trigger"]');
	const opened = await page.evaluate(() => {
		const nav = document.querySelector('[data-testid="ds-shell-controls"] nav');
		const n = nav.getBoundingClientRect();
		const t = nav.querySelector('[aria-current="page"]').getBoundingClientRect();
		return { tab: nav.querySelector('[aria-current="page"]').textContent.trim(), inView: t.left >= n.left - 1 && t.right <= n.right + 1, before: nav.hasAttribute('data-more-before') };
	});
	check('RecordSwitcher at 390px: opened on a page past the edge, the strip scrolls to it', opened.tab === 'Tenancy' && opened.inView && opened.before, JSON.stringify(opened));
	await context.close();
}

// The shell's own chrome never takes a click meant for an app's control. Both
// were app CI failures on 04/10/2026: a crowded bar painted the next item over
// mission-command's workspace menu, and the report button sat on earworm's last
// control in a 180px-tall window. The bar's claim is Playwright's own
// actionability check, which refuses a control another element intercepts; the
// button's is geometric, since a round disc misses a control's centre by luck.
for (const [height, long] of [
	[720, 1],
	[180, 0]
]) {
	const { context, page, errors } = await open(`surface=chrome&long=${long}`, { width: 1280, height });
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-testid="chrome-context"]');
	const target = await page
		.getByTestId('chrome-context')
		.click({ trial: true, timeout: 3000 })
		.then(
			() => 'clickable',
			(error) => error.message.match(/<[^>]+> (from .+ subtree )?intercepts pointer events/)?.[0] ?? error.message.split('\n')[0]
		);
	check(`chrome at 1280x${height}: a crowded bar leaves the context control its own`, target === 'clickable', target);
	const floating = await page.evaluate(() => {
		const main = document.querySelector('[data-slot="app-shell-content"]');
		main.scrollTop = main.scrollHeight;
		const last = document.querySelector('[data-testid="chrome-last"]');
		const r = last.getBoundingClientRect();
		const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
		return {
			covered: top !== last && !last.contains(top),
			fixed: [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).position === 'fixed' && el.getBoundingClientRect().width > 0 && !el.closest('[role="dialog"]')).map((el) => el.tagName + (el.getAttribute('aria-label') ?? ''))
		};
	});
	check(`chrome at 1280x${height}: scrolled to its end, the last control is clear and nothing floats over the page`, !floating.covered && floating.fixed.length === 0, JSON.stringify(floating));
	check(`chrome at 1280x${height}: no page error`, errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// At phone width a context control beside the trail once left it a few pixels
// (portcullis#373, 09/12/2026), then hid it, and a sighted reader saw no page
// name. Below sm the trail is the bar's own last row, readable and unclipped;
// wide windows show it whole.
for (const width of [360, 390, 411, 1728, 2550]) {
	const phone = width < 500;
	const { context, page, errors } = await open('surface=chrome', { width, height: 800 });
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-testid="ds-shell-title"]');
	// A store switcher as wide as portcullis's would squeeze a trail beside it.
	await page.evaluate(() => {
		const control = document.querySelector('[data-testid="chrome-context"]');
		control.style.cssText = 'width: 300px; flex: none';
		control.parentElement.style.flex = 'none';
	});
	const trail = await page.evaluate(() => {
		const nav = document.querySelector('[data-testid="ds-shell-title"]');
		const ol = nav.querySelector('ol');
		const last = nav.querySelector('li:last-child span');
		const menu = document.querySelector('[data-testid="ds-shell-menu"]');
		return {
			navWidth: Math.round(nav.getBoundingClientRect().width),
			navTop: Math.round(nav.getBoundingClientRect().top),
			menuBottom: menu ? Math.round(menu.getBoundingClientRect().bottom) : null,
			shown: getComputedStyle(ol).visibility === 'visible',
			clipped: last.scrollWidth > last.clientWidth + 1,
			lastWidth: Math.round(last.getBoundingClientRect().width)
		};
	});
	if (phone) {
		check(`chrome at ${width}px: the trail is visible, at least 112px wide and unclipped`, trail.shown && trail.navWidth >= 112 && !trail.clipped, JSON.stringify(trail));
		check(`chrome at ${width}px: the trail sits on a row below the menu button`, trail.menuBottom !== null && trail.navTop >= trail.menuBottom, JSON.stringify(trail));
	} else {
		check(`chrome at ${width}px: the trail is whole and unclipped`, trail.shown && !trail.clipped, JSON.stringify(trail));
	}
	check(`chrome at ${width}px: no page error`, errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// A phone has no floating control: ContextColumn is the page's aside, and the
// bar's button opens it as a sheet (feedback is in the drawer, never over the
// page). The button is hit-tested at its own centre and four inner corners; a
// list scrolled to its end has nothing laid over its last row; the dialogue it
// opens names itself once.
{
	const { context, page, errors } = await open('surface=records&long=1', { width: 390, height: 780 }, 'light');
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-testid="ds-page-aside-open"]');
	const tap = await page.evaluate(() => {
		const el = document.querySelector('[data-testid="ds-page-aside-open"]');
		const r = el.getBoundingClientRect();
		const points = [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]];
		const hit = points.every(([x, y]) => {
			const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
			return top === el || el.contains(top);
		});
		const scrollers = [...document.querySelectorAll('.ds-page-main, [data-slot="app-shell-content"], [data-slot="record-rows"]')];
		for (const el of scrollers) el.scrollTop = el.scrollHeight;
		const ended = scrollers.some((el) => el.scrollHeight > el.clientHeight) && scrollers.every((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
		const lastRow = [...document.querySelectorAll('[data-slot="record-row"]')].pop();
		const last = lastRow.getBoundingClientRect();
		const topmost = document.elementFromPoint(last.left + last.width / 2, last.top + last.height / 2);
		const fixed = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().width > 0 && !e.closest('[role="dialog"]')).length;
		return { button: [r.left, r.top, r.right, r.bottom].map(Math.round), hit, ended, lastClear: topmost === lastRow || lastRow.contains(topmost), fixed };
	}).catch((error) => ({ error: error.message }));
	check('ContextColumn at 390px: the bar’s opener is tappable and nothing floats over the page', !tap.error && tap.hit && tap.fixed === 0, JSON.stringify(tap));
	if (!tap.error) {
		check('ContextColumn at 390px: a list scrolled to its end has nothing laid over its last row', tap.ended && tap.lastClear, JSON.stringify(tap));
	}
	await page.click('[data-testid="ds-page-aside-open"]');
	await page.waitForSelector('[role="dialog"]');
	const names = await page.evaluate(
		() => [...document.querySelectorAll('[role="dialog"] *')].filter((e) => e.children.length === 0).map((e) => e.textContent.trim())
	);
	check('ContextColumn at 390px: the dialogue names itself once', names.filter((n) => n === 'At a glance').length === 1, JSON.stringify(names));
	// The card's info line is the sheet's description, read in place, so the
	// dialogue carries no info tip to open and nothing is shut behind a control.
	await page.waitForTimeout(400);
	const info = await page.evaluate(() => ({
		description: document.querySelector('[role="dialog"] [data-slot="sheet-description"]')?.textContent?.trim() ?? null,
		tips: document.querySelectorAll('[role="dialog"] [data-slot="tooltip-trigger"]').length,
		open: document.querySelectorAll('[data-slot="tooltip-content"]').length
	}));
	check(
		'ContextColumn at 390px: the info line is the dialogue’s description, with no info tip beside the name',
		info.description === 'The owned properties, today.' && info.tips === 0 && info.open === 0,
		JSON.stringify(info)
	);
	check('ContextColumn at 390px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// The bar's title is "Section › Page", and the one home of feedback and of
// Settings (six places to
// achieve the same thing is too many). Driven at the expanded rail, the collapsed rail and
// the phone drawer, because each lays the same three things out differently.
{
	const TITLE = 'Education › Open architecture and autonomy, topic 3';
	const seen = (page) =>
		page.evaluate(() => {
			const visible = (el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden';
			const bar = document.querySelector('.ds-shell-bar');
			const report = [...document.querySelectorAll('[aria-label="Report a problem"]')].filter(visible);
			const theme = document.querySelector('[data-testid="ds-shell-theme"]').getBoundingClientRect();
			const title = document.querySelector('[data-testid="ds-shell-title"]');
			const titleBox = title?.getBoundingClientRect();
			const search = [...document.querySelectorAll('.ds-shell-bar button')].filter(visible);
			return {
				report: report.map((b) => ({
					inBar: bar.contains(b),
					fixed: getComputedStyle(b).position === 'fixed',
					left: Math.round(b.getBoundingClientRect().left),
					right: Math.round(b.getBoundingClientRect().right)
				})),
				themeLeft: Math.round(theme.left),
				title: ((el) => (el ? [...el.querySelectorAll('li')].map((li) => li.innerText.trim()).join(' › ') : null))(title),
				titleShown: !!titleBox && titleBox.width > 0,
				titleInside: !!titleBox && titleBox.right <= innerWidth && titleBox.left >= 0,
				ellipsis: title ? getComputedStyle(title.querySelector('li:last-child > span[aria-current]') ?? title).textOverflow : null,
				settingsRow: !!document.querySelector('.ds-shell-rail a[href$="/settings"], .ds-shell-rail-foot a'),
				floating: [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).position === 'fixed' && el.getBoundingClientRect().width > 0 && !el.closest('[role="dialog"]') && !el.matches('.ds-shell-rail, .ds-shell-rail *, [aria-label="Dismiss menu"]')).map((el) => el.tagName),
				overflow: document.documentElement.scrollWidth - innerWidth,
				buttons: search.length
			};
		});
	const opens = async (page, target) => {
		await target.click();
		return page
			.waitForSelector('[role="dialog"] h2, [role="dialog"] [data-slot="dialog-title"]', { timeout: 3000 })
			.then(async () => (await page.getByRole('dialog').getByText('Report a problem').count()) > 0, () => false);
	};

	for (const collapse of [false, true]) {
		const label = collapse ? 'collapsed rail' : 'expanded rail';
		const { context, page, errors } = await open(`surface=nested&collapsible=1`, { width: 1440, height: 900 });
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-testid="ds-shell-report"]');
		if (collapse) {
			await page.click('[data-testid="ds-rail-collapse"]');
			await page.waitForFunction(() => document.querySelector('.ds-shell-rail')?.dataset.collapsed === 'true');
			await page.mouse.move(900, 600);
		}
		const v = await seen(page);
		check(
			`${label}: the bar's title is "Section › Page"`,
			v.title === TITLE && v.titleShown && v.titleInside,
			JSON.stringify(v)
		);
		check(
			`${label}: feedback is one icon in the bar's right group, before the theme toggle, and nothing floats`,
			v.report.length === 1 && v.report[0].inBar && !v.report[0].fixed && v.report[0].right <= v.themeLeft && v.floating.length === 0,
			JSON.stringify(v)
		);
		check(`${label}: the rail has no Settings row`, !v.settingsRow, JSON.stringify(v));
		check(`${label}: the page does not scroll sideways`, v.overflow <= 0, JSON.stringify(v));
		check(`${label}: the bar's icon is a bug`, (await page.locator('[data-testid="ds-shell-report"] svg.ds-icon-bug').count()) === 1, 'not a bug');
		check(`${label}: the bar's icon opens the report dialogue`, await opens(page, page.getByTestId('ds-shell-report')), 'no dialogue');
		check(`${label}: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	for (const width of [390, 320]) {
		const { context, page, errors } = await open('surface=nested', { width, height: 780 });
		await page.addStyleTag({ content: SETTLE });
		await page.waitForSelector('[data-testid="ds-shell-menu"]');
		const v = await seen(page);
		check(
			`phone at ${width}px: the bar shows the trail, ending in the page's own name, truncated to what room it has, and nothing reports from the page`,
			v.titleShown && v.titleInside && v.title.endsWith(TITLE.split(' › ').pop()) && v.ellipsis === 'ellipsis' && v.report.length === 0 && v.floating.length === 0 && v.overflow <= 0,
			JSON.stringify(v)
		);
		await page.click('[data-testid="ds-shell-menu"]');
		await page.waitForSelector('[data-testid="ds-shell-drawer"]');
		await page.waitForFunction(() => {
			const row = document.querySelector('[data-testid="ds-shell-drawer-report"]');
			const drawer = document.querySelector('[data-testid="ds-shell-drawer"]');
			return row && drawer && Math.abs(drawer.getBoundingClientRect().left) < 1;
		});
		const row = await page.evaluate(() => {
			const row = document.querySelector('[data-testid="ds-shell-drawer-report"]');
			const drawer = document.querySelector('[data-testid="ds-shell-drawer"]').getBoundingClientRect();
			const r = row.getBoundingClientRect();
			return { text: row.textContent.trim(), inside: r.left >= drawer.left && r.right <= drawer.right && r.bottom <= drawer.bottom, height: Math.round(r.height) };
		});
		check(
			`phone at ${width}px: feedback is a row at the drawer's foot`,
			row.text === 'Report a problem' && row.inside && row.height >= 32,
			JSON.stringify(row)
		);
		check(`phone at ${width}px: the drawer row's icon is a bug`, (await page.locator('[data-testid="ds-shell-drawer-report"] svg.ds-icon-bug').count()) === 1, 'not a bug');
		await page.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/drawer-${width}.png` });
		await page.getByTestId('ds-shell-drawer-report').click();
		const opened = await page.getByRole('dialog').getByText('Report a problem').first().waitFor({ timeout: 3000 }).then(() => true, () => false);
		const drawerGone = (await page.getByTestId('ds-shell-drawer').count()) === 0;
		check(`phone at ${width}px: the row opens the report dialogue and the drawer steps aside`, opened && drawerGone, JSON.stringify({ opened, drawerGone }));
		check(`phone at ${width}px: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}
}

// ── The shell's touch targets (radar-hooves/caspo#188) ──────────────────────
// The household's floor is 44 px for every control a thumb reaches. The shell's
// bar and drawer carried 34–40 px controls, and the one that was fixed
// (the pane button) sat beside the ones that were not. jsdom has no layout, so
// the claim is the rendered box under a real coarse pointer: `hasTouch` +
// `isMobile` is what makes Chromium answer `(pointer: coarse)`, and the check
// asserts it did, so a context that silently stays fine cannot pass.
{
	const FLOOR = 44;
	const measureChrome = (page) =>
		page.evaluate(() => {
			const box = (el) => {
				const r = el.getBoundingClientRect();
				return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
			};
			const bar = document.querySelector('.ds-shell-bar');
			const drawer = document.querySelector('[data-testid="ds-shell-drawer"]');
			const named = (root, selector, label) =>
				[...(root?.querySelectorAll(selector) ?? [])].map((el, i) => ({
					label: `${label}${i ? ` ${i + 1}` : ''}`,
					...box(el)
				}));
			return {
				coarse: matchMedia('(pointer: coarse)').matches,
				controls: [
					...named(bar, '[data-testid="ds-shell-menu"]', 'bar: menu'),
					...named(bar, 'a[aria-label]', 'bar: brand link'),
					...named(bar, '[data-testid="ds-shell-search"]', 'bar: search'),
					...named(bar, '[data-testid="ds-shell-theme"]', 'bar: theme toggle'),
					...named(bar, 'button[aria-label="Account"]', 'bar: account'),
					...named(drawer, 'button[aria-label="Close menu"]', 'drawer: close'),
					...named(drawer, 'a[aria-label]', 'drawer: brand link'),
					...named(drawer, '.ds-nav-item', 'drawer: row'),
					...named(drawer, '.ds-nav-disclosure', 'drawer: disclosure'),
					...named(drawer, '[data-testid="ds-shell-drawer-report"]', 'drawer: report row')
				]
			};
		});

	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		isMobile: true
	});
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(`http://127.0.0.1:${PORT}/index.html?surface=mobile-audit`, { waitUntil: 'load' });
	await page.addStyleTag({ content: SETTLE });
	await page.waitForSelector('[data-testid="ds-shell-menu"]');
	await page.tap('[data-testid="ds-shell-menu"]');
	await page.waitForSelector('[data-testid="ds-shell-drawer"]');
	await page.waitForFunction(
		() => Math.abs(document.querySelector('[data-testid="ds-shell-drawer"]').getBoundingClientRect().left) < 1
	);
	const v = await measureChrome(page);
	// A collapsed branch's children are display:none (0x0): not a control anyone can press.
	const small = v.controls.filter((c) => c.w > 0 && (c.w < FLOOR || c.h < FLOOR));
	check('touch targets @390px: the context really is a coarse pointer', v.coarse, JSON.stringify(v.coarse));
	check(
		'touch targets @390px: the bar and the drawer expose their controls (the test sees them)',
		['bar: menu', 'bar: brand link', 'bar: search', 'bar: theme toggle', 'bar: account', 'drawer: close', 'drawer: row', 'drawer: disclosure'].every((l) =>
			v.controls.some((c) => c.label.startsWith(l))
		),
		JSON.stringify(v.controls.map((c) => c.label))
	);
	check(
		`touch targets @390px: every control in the shell's bar and drawer is at least ${FLOOR}px each way under a coarse pointer`,
		small.length === 0,
		JSON.stringify(small)
	);
	check('touch targets @390px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	// Desktop density is unchanged: a fine pointer keeps the 36 px bar buttons.
	const desktop = await open('surface=mobile-audit', { width: 1440, height: 900 });
	await desktop.page.addStyleTag({ content: SETTLE });
	const theme = await desktop.page.evaluate(() => {
		const r = document.querySelector('[data-testid="ds-shell-theme"]').getBoundingClientRect();
		return { w: r.width, h: r.height, coarse: matchMedia('(pointer: coarse)').matches };
	});
	check('touch targets @1440px: a fine pointer keeps the 36px bar buttons', !theme.coarse && theme.w === 36 && theme.h === 36, JSON.stringify(theme));
	await desktop.context.close();
}

// Desktop presentation: assert copied content and failure outcomes, not screenshots.
for (const [label, viewport, theme, scale, rtl] of [
	['landscape light', { width: 1440, height: 900 }, 'light', 1, false],
	['landscape dark', { width: 1440, height: 900 }, 'dark', 1, false],
	['portrait light', { width: 900, height: 1440 }, 'light', 1, false],
	['portrait dark', { width: 900, height: 1440 }, 'dark', 1, false],
	['large text', { width: 900, height: 1440 }, 'light', 2, false],
	['RTL', { width: 1440, height: 900 }, 'dark', 1, true]
]) {
	const { context, page, errors } = await open('surface=desktop-about', viewport, theme);
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.evaluate(({ scale, rtl }) => {
		document.documentElement.style.fontSize = `${scale * 100}%`;
		document.documentElement.dir = rtl ? 'rtl' : 'ltr';
	}, { scale, rtl });
	const copy = page.getByRole('button', { name: 'Copy diagnostics' });
	await copy.focus();
	check(`About keyboard focus (${label})`, await copy.evaluate((node) => node === document.activeElement), 'copy control focused');
	await copy.hover();
	await copy.press('Enter');
	await page.getByText('Diagnostics copied', { exact: true }).waitFor();
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	check(`About copies explicit diagnostics (${label})`,
		copied === 'Desktop fixture\nVersion: 2026.10.11\nPlatform: macOS\nTelemetry: Off', 'exact fixture fields');
	const link = page.getByRole('link', { name: 'Project', exact: true });
	check(`About external link (${label})`, (await link.getAttribute('rel')) === 'noopener noreferrer', 'isolated new tab');
	await page.getByRole('button', { name: 'Long error' }).click();
	const description = page.locator('[data-sonner-toast] [data-description]').filter({ hasText: 'Cannot reach collector.' });
	await description.waitFor();
	await page.waitForFunction(() => {
		const toast = [...document.querySelectorAll('[data-sonner-toast]')].find((node) => node.textContent.includes('Connection failed'));
		if (!toast) return false;
		const box = toast.getBoundingClientRect();
		return box.top >= 0 && box.bottom <= innerHeight && getComputedStyle(toast).opacity === '1';
	});
	const geometry = await description.evaluate((node) => {
		const box = node.getBoundingClientRect();
		const style = getComputedStyle(node);
		return { fits: box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1,
			wrap: style.overflowWrap, lines: node.textContent.includes('\n') && style.whiteSpace === 'pre-wrap',
			font: Number.parseFloat(style.fontSize), tokenColour: style.color === getComputedStyle(node.closest('[data-sonner-toast]')).color };
	});
	check(`Toast wraps long diagnostics (${label})`, geometry.fits && geometry.wrap === 'anywhere' && geometry.lines && geometry.font >= 13 * scale && geometry.tokenColour, JSON.stringify(geometry));
	const readable = await description.evaluate((node) => {
		const body = node.closest('[data-content]');
		body.scrollTop = body.scrollHeight;
		const readable = body.scrollHeight <= body.clientHeight + 1 || body.scrollTop > 0;
		body.scrollTop = 0;
		return readable;
	});
	check(`Toast overflow stays readable (${label})`, readable, 'bounded content scrolls when needed');
	await page.screenshot({ path: join(root, `desktop-about-${label.replaceAll(' ', '-')}.png`) });
	await page.locator('[data-sonner-toast]').filter({ hasText: 'Connection failed' }).locator('[data-close-button]').click();
	await description.waitFor({ state: 'hidden' });
	await page.evaluate(() => {
		Object.defineProperty(navigator.clipboard, 'writeText', { value: () => Promise.reject(new Error('fixture denial')) });
	});
	await copy.focus();
	await copy.press('Enter');
	await page.getByText('Could not copy diagnostics', { exact: true }).waitFor();
	check(`About clipboard failure (${label})`, await page.getByText('Clipboard access is unavailable.', { exact: true }).isVisible(), 'failure surfaced');
	check(`Desktop presentation runtime (${label})`, errors.length === 0, `${errors.length} page errors`);
	await context.close();
}

{
	const { context, page } = await open('surface=desktop-about&clipboard=host');
	await page.evaluate(() => {
		Object.defineProperty(navigator, 'clipboard', { get: () => { throw new Error('browser clipboard unavailable'); } });
	});
	await page.getByRole('button', { name: 'Copy diagnostics' }).click();
	await page.getByText('Diagnostics copied', { exact: true }).waitFor();
	check('About supports host clipboard API', (await page.locator('[data-probe="host-clipboard"]').textContent()) ===
		'Desktop fixture\nVersion: 2026.10.11\nPlatform: macOS\nTelemetry: Off', 'host writer receives explicit fields without browser clipboard');
	await context.close();
}

// Resizable sidebars (ResizeHandle): a drag moves the edge, the width survives
// a reload, a double-click resets, and the ceiling is the content beside the
// panel, so it holds at 1280 and at 1920. jsdom has no layout; only an engine
// proves the edge actually lands under the pointer.
for (const [label, viewport] of [['1280', { width: 1280, height: 800 }], ['1920', { width: 1920, height: 1080 }]]) {
	for (const [surface, panel, handle, key] of [
		['resize', '[data-probe="side"]', '[role="separator"]', 'harness-side-width'],
		['overflow', '.ds-shell-rail', '[data-testid="ds-rail-resize"]', 'ds-shell-rail-width']
	]) {
		const { context, page, errors } = await open(`surface=${surface}`, viewport);
		// The rail transitions its width over 200ms; read it settled.
		const width = async () => (await page.waitForTimeout(300), page.locator(panel).evaluate((el) => Math.round(el.getBoundingClientRect().width)));
		const contentWidth = () =>
			page.evaluate(() => {
				const c = document.querySelector('[data-probe="content"], [data-slot="app-shell-content"]');
				return Math.round(c.getBoundingClientRect().width);
			});
		const drag = async (dx) => {
			const box = await page.locator(handle).boundingBox();
			const y = box.y + box.height / 2;
			const x = box.x + box.width / 2;
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + dx, y, { steps: 6 });
			await page.mouse.up();
		};
		const at = `${surface} @${label}`;
		const start = await width();
		await drag(60);
		const wider = await width();
		check(`resize: drag widens the panel (${at})`, wider === start + 60, `${start} → ${wider}`);
		await drag(2000);
		const widest = await width();
		check(`resize: ceiling holds (${at})`, widest === 420 && (await contentWidth()) >= 480, `panel ${widest}, content ${await contentWidth()}`);
		await page.reload({ waitUntil: 'load' });
		check(`resize: width survives a reload (${at})`, (await width()) === widest, `${await width()} after reload`);
		check(`resize: aria-valuenow tracks (${at})`, (await page.locator(handle).getAttribute('aria-valuenow')) === String(widest), 'separator reports the width');
		await page.locator(handle).dblclick();
		check(`resize: double-click resets (${at})`, (await width()) === start && (await page.evaluate((k) => localStorage.getItem(k), key)) === null, `${await width()} vs ${start}, key cleared`);
		await page.locator(handle).focus();
		await page.keyboard.press('ArrowRight');
		check(`resize: arrow key nudges (${at})`, (await width()) === start + 16, `${await width()} vs ${start + 16}`);
		check(`resize: no page errors (${at})`, errors.length === 0, `${errors.length}`);
		await context.close();
	}
}

// The page kit and the document reader (PageContainer, PageSection,
// ContentSkeleton, Sheet, Breadcrumbs, DocumentReader). Every claim here is a
// layout fact: sideways overflow of the shell's content region, whether the
// reader's side column is laid out, the reader's measure in characters, and a
// section heading's resolved size. jsdom resolves none of them.
for (const surface of ['page-kit', 'document-reader']) {
	for (const [label, viewport] of [['360', { width: 360, height: 800 }], ['1440', { width: 1440, height: 900 }]]) {
		const { context, page, errors } = await open(`surface=${surface}`, viewport);
		const at = `${surface} @${label}`;
		const m = await page.evaluate(() => {
			const content = document.querySelector('[data-slot="app-shell-content"]');
			const article = document.querySelector('[data-slot="document-reader"] article');
			// The contents block in the side column; the column itself stays below
			// 64rem to carry `aside`, so its contents are what fold away.
			const aside = document.querySelector('[data-slot="document-reader-side"] nav')?.parentElement;
			const h2 = document.querySelector('[data-slot="page-section"] h2');
			let chars = null;
			if (article) {
				const cs = getComputedStyle(article);
				const ctx = document.createElement('canvas').getContext('2d');
				ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
				chars = article.getBoundingClientRect().width / ctx.measureText('0').width;
			}
			return {
				overflow: content.scrollWidth - content.clientWidth,
				asideDisplay: aside ? getComputedStyle(aside).display : null,
				chars,
				h2Size: h2 ? getComputedStyle(h2).fontSize : null
			};
		});
		check(`page kit: no sideways overflow (${at})`, m.overflow === 0, `${m.overflow}px`);
		if (surface === 'document-reader') {
			const shown = m.asideDisplay !== null && m.asideDisplay !== 'none';
			check(
				`reader: side contents ${label === '1440' ? 'beside the body' : 'folded away'} (${at})`,
				shown === (label === '1440'),
				`display ${m.asideDisplay}`
			);
			if (label === '1440') {
				check(`reader: measure is 45-90 characters (${at})`, m.chars >= 45 && m.chars <= 90, `${m.chars?.toFixed(1)} characters`);
			}
		} else {
			check(`page kit: PageSection h2 is 20px (${at})`, m.h2Size === '20px', m.h2Size);
		}
		check(`page kit: no page errors (${at})`, errors.length === 0, `${errors.length}`);
		await context.close();
	}
}

// A page of nothing but the kit (godswood's categories and admin pages, 23/11/2026): the
// list's title a section's size over its groups', a kind's mark once a group and no tile a
// row, a tool's list running to the frame's foot, and a line of key figures never
// starting on a rule.
{
	let { context, page, errors } = await open('surface=records&list=categories', { width: 1440, height: 700 }, 'light');
	await page.waitForSelector('[data-slot="record-group"]');
	const kinds = await page.evaluate(() => {
		const size = (el) => el && getComputedStyle(el).fontSize;
		return {
			title: size(document.querySelector('[data-slot="list-toolbar"] h2')),
			group: size(document.querySelector('[data-slot="record-group"] h3')),
			row: size(document.querySelector('[data-slot="record-row"]')),
			marks: document.querySelectorAll('[data-slot="record-group"] [data-slot="record-group-mark"]').length,
			groups: document.querySelectorAll('[data-slot="record-group"]').length,
			tiles: document.querySelectorAll('[data-slot="record-thumbnail"]').length
		};
	});
	check(
		'RecordList by kind: title 20px over groups 15px over rows 13px, a mark a group, no tile a row',
		kinds.title === '20px' && kinds.group === '15px' && kinds.row === '13px' && kinds.groups === 5 && kinds.marks === 5 && kinds.tiles === 0,
		JSON.stringify(kinds)
	);
	const foot = await page.evaluate(() => {
		const rows = document.querySelector('[data-slot="record-rows"]').getBoundingClientRect();
		const frame = document.querySelector('.ds-page-main').getBoundingClientRect();
		return { rows: Math.round(rows.bottom), frame: Math.round(frame.bottom) };
	});
	check('RecordList, a tool page’s last block: its rows run to the frame’s foot', foot.rows === foot.frame, JSON.stringify(foot));
	check('RecordList by kind: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();

	({ context, page, errors } = await open('surface=figures', { width: 390, height: 844 }, 'dark'));
	await page.waitForSelector('[data-slot="key-figures"]');
	const figures = await page.evaluate(() => {
		const row = document.querySelector('[data-slot="key-figures"]');
		const edge = row.getBoundingClientRect().left;
		const items = [...row.children].map((el) => {
			const r = el.getBoundingClientRect();
			const rule = r.left + parseFloat(getComputedStyle(el, '::before').left);
			return { top: Math.round(r.top), starts: r.left - edge < 1, ruled: rule >= edge };
		});
		const region = document.querySelector('[data-slot="app-shell-content"]');
		return { lines: new Set(items.map((i) => i.top)).size, items, overflow: region.scrollWidth - region.clientWidth };
	});
	check(
		'KeyFigures at 390px: the row wraps, and a line starts on a figure, never a rule',
		figures.lines > 1 && figures.items.every((i) => i.ruled === !i.starts) && figures.overflow <= 0,
		JSON.stringify(figures)
	);
	check('KeyFigures at 390px: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}

// ── The operator's screen walk, 27/11/2026 (godswood): bar, phone lists, Find, folds, touch targets ──
{
	const PHONE = { hasTouch: true, isMobile: true };
	const openPhone = async (query, width) => {
		const context = await browser.newContext({ viewport: { width, height: 800 }, ...PHONE });
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.goto(`http://127.0.0.1:${PORT}/index.html?${query}`, { waitUntil: 'load' });
		return { context, page, errors };
	};

	// One bar: a menu, the mark and four icon buttons hold one row at 411px and 360px; the page's name takes the row below.
	for (const width of [411, 360]) {
		const { context, page, errors } = await openPhone('surface=records&list=categories', width);
		await page.waitForSelector('.ds-shell-bar');
		const bar = await page.evaluate(() => {
			const bar = document.querySelector('.ds-shell-bar');
			const group = bar.querySelector('.ml-auto');
			for (let i = 0; i < 2; i += 1) group.appendChild(group.firstElementChild.cloneNode(true));
			const buttons = [...bar.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0);
			const title = document.querySelector('[data-testid="ds-shell-title"]');
			const titleRect = title.getBoundingClientRect();
			return {
				buttons: buttons.length,
				rows: new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top))).size,
				height: Math.round(bar.getBoundingClientRect().height),
				overflow: document.documentElement.scrollWidth - innerWidth,
				buttonsBottom: Math.round(Math.max(...buttons.map((b) => b.getBoundingClientRect().bottom))),
				title: {
					top: Math.round(titleRect.top),
					width: Math.round(titleRect.width),
					shown: getComputedStyle(title.querySelector('ol')).visibility === 'visible'
				}
			};
		});
		check(
			`AppShell bar at ${width}px: the menu and four icon buttons stay on one row, the page's name visible on the row below`,
			bar.buttons === 5 &&
				bar.rows === 1 &&
				bar.overflow <= 0 &&
				bar.height < 100 &&
				bar.title.shown &&
				bar.title.width >= 112 &&
				bar.title.top >= bar.buttonsBottom,
			JSON.stringify(bar)
		);
		check(`AppShell bar at ${width}px: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// A phone's list scrolls with the page: no inner pane, the page's scroller carries it.
	{
		const { context, page, errors } = await openPhone('surface=records&list=categories', 411);
		await page.waitForSelector('[data-slot="record-rows"]');
		const list = await page.evaluate(() => {
			const rows = document.querySelector('[data-slot="record-rows"]');
			const main = document.querySelector('.ds-page-main');
			return {
				overflow: getComputedStyle(rows).overflowY,
				inner: [rows.scrollHeight, rows.clientHeight],
				page: [main.scrollHeight, main.clientHeight]
			};
		});
		check(
			'RecordList on a phone, a tool page’s last block: the rows scroll with the page, not in a pane',
			list.overflow === 'visible' && list.inner[0] === list.inner[1] && list.page[0] > list.page[1],
			JSON.stringify(list)
		);
		check('RecordList on a phone: no page error', errors.length === 0, JSON.stringify(errors));
		await context.close();
	}
	{
		const { context, page, errors } = await openPhone('surface=ledger&page=1&many=800', 411);
		await page.waitForSelector('[data-slot="ledger-rows"]');
		await page.waitForTimeout(400);
		const read = () =>
			page.evaluate(() => {
				const rows = document.querySelector('[data-slot="ledger-rows"]');
				const main = document.querySelector('.ds-page-main');
				const seen = [...document.querySelectorAll('[data-slot="ledger-row"]')].filter((r) => {
					const b = r.getBoundingClientRect();
					return b.bottom > 0 && b.top < innerHeight;
				}).length;
				return {
					overflow: getComputedStyle(rows).overflowY,
					rendered: document.querySelectorAll('[data-slot="ledger-row"]').length,
					inView: seen,
					page: [main.scrollHeight, main.clientHeight]
				};
			});
		const top = await read();
		await page.evaluate(() => {
			const main = document.querySelector('.ds-page-main');
			main.scrollTop = main.scrollHeight / 2;
		});
		await page.waitForTimeout(400);
		const mid = await read();
		check(
			'Ledger on a phone, a tool page’s last block: 800 rows scroll with the page and stay windowed (rows in view at the top and mid-list)',
			top.overflow === 'visible' && top.page[0] > top.page[1] * 10 && top.rendered < 80 && mid.rendered < 80 && top.inView > 3 && mid.inView > 3,
			JSON.stringify({ top, mid })
		);
		check('Ledger on a phone: no page error', errors.length === 0, JSON.stringify(errors));
		await context.close();
	}
	{
		const { context, page } = await open('surface=ledger&page=1&many=800', { width: 1440, height: 900 });
		await page.waitForSelector('[data-slot="ledger-rows"]');
		const wide = await page.evaluate(() => {
			const rows = document.querySelector('[data-slot="ledger-rows"]');
			return { overflow: getComputedStyle(rows).overflowY, inner: [rows.scrollHeight, rows.clientHeight] };
		});
		check(
			'Ledger on a desktop: the rows still scroll in their own pane',
			wide.overflow === 'auto' && wide.inner[0] > wide.inner[1] * 10,
			JSON.stringify(wide)
		);
		await context.close();
	}

	// The context column: one Find, every section folds, the fold is remembered.
	for (const width of [1440, 411]) {
		const phone = width < 600;
		const sections = phone ? ['Find', 'Where it went'] : ['Find', 'At a glance', 'Where it went'];
		const { context, page, errors } = phone
			? await openPhone('surface=records&find=1', width)
			: await open('surface=records&find=1', { width, height: 900 });
		if (phone) {
			await page.click('[data-testid="ds-page-aside-open"]');
			await page.waitForSelector('[data-slot="find"]');
			await page.waitForTimeout(500);
		} else await page.waitForSelector('[data-slot="find"]');
		const shape = await page.evaluate(() => {
			const column = document.querySelector('[data-slot="find"]').closest('[data-slot="context-column"]');
			const chips = [...column.querySelectorAll('[data-slot="find-chip"]')].map((c) => c.getBoundingClientRect());
			return {
				sections: [...column.querySelectorAll('h2')].map((h) => h.textContent.trim()),
				toggles: column.querySelectorAll('[data-slot="section-toggle"]').length,
				input: !!column.querySelector('[data-slot="find-input"]'),
				chips: chips.length,
				chipsInView: chips.every((c) => c.top > 0 && c.bottom < innerHeight),
				typing: document.activeElement?.matches('input') ?? false,
				saved: !!column.querySelector('[data-slot="find-saved"]')
			};
		});
		check(
			`ContextColumn at ${width}px: one Find (search, chips, saved searches) above the stat card, every section with a fold, no keyboard`,
			// In the phone's sheet the stat card is headed by the sheet's own title.
			JSON.stringify(shape.sections) === JSON.stringify(sections) &&
				shape.toggles === sections.length && shape.input && shape.chips === 2 && shape.chipsInView && !shape.typing && shape.saved,
			JSON.stringify(shape)
		);
		await page.click('[aria-label="Collapse Find"]');
		await page.click('[aria-label="Collapse Where it went"]');
		const folded = await page.evaluate(() => {
			const column = document.querySelector('[data-slot="context-column"]');
			return {
				hidden: [...column.querySelectorAll('[hidden]')].length,
				visibleInput: column.querySelector('[data-slot="find-input"]')?.getBoundingClientRect().height ?? 0,
				expanded: [...column.querySelectorAll('[data-slot="section-toggle"]')].map((b) => b.getAttribute('aria-expanded'))
			};
		});
		check(
			`ContextColumn at ${width}px: folding a section hides its body and leaves the others`,
			folded.hidden >= 2 && folded.visibleInput === 0 && folded.expanded.join() === (phone ? 'false,false' : 'false,true,false'),
			JSON.stringify(folded)
		);
		await page.reload({ waitUntil: 'load' });
		if (phone) {
			await page.click('[data-testid="ds-page-aside-open"]');
			await page.waitForTimeout(500);
		}
		await page.waitForSelector('[data-slot="section-toggle"]');
		const kept = await page.evaluate(() =>
			[...document.querySelectorAll('[data-slot="context-column"] [data-slot="section-toggle"]')].map((b) => b.getAttribute('aria-expanded')).join()
		);
		check(`ContextColumn at ${width}px: the folds are remembered across a reload`, kept === (phone ? 'false,false' : 'false,true,false'), kept);
		check(`ContextColumn at ${width}px: no page error`, errors.length === 0, JSON.stringify(errors));
		await context.close();
	}

	// A checkbox on a touch screen is the platform's comfortable size, not a 16px box with an invisible skirt.
	{
		const { context, page } = await openPhone('surface=palette', 411);
		await page.waitForSelector('[data-probe="checkbox"]');
		const box = await page.evaluate(() => {
			const el = document.querySelector('[data-probe="checkbox"]');
			el.scrollIntoView({ block: 'center', inline: 'center' });
			const r = el.getBoundingClientRect();
			const cx = r.left + r.width / 2;
			const cy = r.top + r.height / 2;
			const hits = (x, y) => {
				const at = document.elementFromPoint(x, y);
				return at !== null && (at === el || el.contains(at));
			};
			const reach = (dx, dy) => {
				let k = 0;
				while (k < 60 && hits(cx + dx * (k + 1), cy + dy * (k + 1))) k += 1;
				return k;
			};
			return { painted: [Math.round(r.width), Math.round(r.height)], target: [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)] };
		});
		check(
			'checkbox on a touch screen: painted 24px, pointer target at least 44px',
			box.painted[0] === 24 && box.painted[1] === 24 && box.target[0] >= 44 && box.target[1] >= 44,
			JSON.stringify(box)
		);
		await context.close();
	}
}

}
// ── sr-only text inside a scroller does not stretch the shell ───────────────
// An absolutely positioned `sr-only` whose containing block stands outside an
// `overflow` scroller is not clipped by it, so a hidden label near the end of a
// 20,000px list added its offset to the shell's own scroll height.
{
	const { context, page } = await open('surface=pages', { width: 1280, height: 800 });
	await page.waitForSelector('#ds-main');
	const measured = await page.evaluate(() => {
		const main = document.querySelector('#ds-main');
		const scroller = document.createElement('div');
		scroller.className = 'overflow-y-auto';
		scroller.style.height = '200px';
		const list = document.createElement('div');
		list.style.height = '20000px';
		scroller.append(list);
		main.querySelector('.ds-page-main').append(scroller);
		const before = main.scrollHeight;
		const row = document.createElement('div');
		row.style.marginTop = '19900px';
		row.innerHTML = '<span class="sr-only">hidden label</span>';
		list.append(row);
		return { before, after: main.scrollHeight };
	});
	check('sr-only deep in a scroller leaves the shell scroll height unchanged', measured.after === measured.before, JSON.stringify(measured));
	await context.close();
}

// The page's actions sit with the bar's right-hand controls at every width:
// beside them on one line, or both against the bar's right edge when wrapped.
for (const query of fixture ? [] : ['surface=actions', 'surface=actions&more=1']) {
	for (const width of [390, 640, 768, 1024, 1280, 1920]) {
		const { context, page, errors } = await open(query, { width, height: 800 });
		await page.getByRole('button', { name: 'Enrol identity' }).waitFor();
		const at = await page.evaluate(() => {
			const bar = document.querySelector('.ds-shell-bar');
			const edge = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
			const action = [...bar.querySelectorAll('button')].find((b) => b.textContent.includes('Enrol identity')).getBoundingClientRect();
			const search = bar.querySelector('[data-testid="ds-shell-search"]').getBoundingClientRect();
			const end = bar.querySelector('[data-probe="actions-end"]').getBoundingClientRect();
			const sameRow = action.top < search.bottom && search.top < action.bottom;
			return { sameRow, gap: Math.round(search.left - action.right), actionToEdge: Math.round(edge - action.right), endToEdge: Math.round(edge - end.right), headings: document.querySelectorAll('h1').length };
		});
		const placed = width < 640 || (at.sameRow ? at.gap >= 0 && at.gap <= 12 : at.actionToEdge <= 1);
		check(`page actions sit with the right-hand group at ${width}px (${query})`, placed && at.endToEdge <= 1 && errors.length === 0, JSON.stringify({ ...at, errors }));
		check(`a titled page has one h1 at ${width}px (${query})`, at.headings === 1, String(at.headings));
		if (process.env.SHOTS && query === 'surface=actions' && [390, 1280, 1920].includes(width)) await page.screenshot({ path: `${process.env.SHOTS}/actions-${width}.png` });
		await context.close();
	}
}

if (!fixture || fixture === 'phone') await checkPhone({ browser, check, baseURL: `http://127.0.0.1:${PORT}` });
if (!fixture || fixture === 'tables') await checkTables({ browser, check, baseURL: `http://127.0.0.1:${PORT}` });
if (!fixture || fixture === 'fit') await checkFit({ browser, check, baseURL: `http://127.0.0.1:${PORT}` });
if (!fixture || fixture === 'resize') await checkResize({ browser, check, baseURL: `http://127.0.0.1:${PORT}` });
if (!fixture || fixture === 'rows') await checkRows({ chromium, check, baseURL: `http://127.0.0.1:${PORT}` });

if (!fixture || fixture === 'settings-window') {
	await checkSettingsWindow({ engines: { chromium: browser, webkit: webkitBrowser }, check, baseURL: `http://127.0.0.1:${PORT}`, PROBE, SETTLE });
}

await browser.close();
await webkitBrowser?.close();
server.close();

for (const { name, ok, detail } of checks) {
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  [${detail}]`);
}
console.log(`\n${checks.length - failures.length}/${checks.length} checks passed`);
if (failures.length > 0) {
	console.error(`\n${failures.length} FAILED:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
	process.exit(1);
}
