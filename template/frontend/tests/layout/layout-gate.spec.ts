/**
 * The layout gate. Renders each route under test (the app's whole navigation
 * only when nothing names them) at the owner's widths (./viewports.ts), signed
 * in as the E2E suite is, measures each page and leaves its pictures in
 * test-results/layout-gate. A route that breaks a measured rule fails the run.
 * `pnpm layout-gate` (scripts/layout-gate.mjs) names the routes a change
 * touches, `--all` is the whole sweep. Writes nothing to the app.
 *
 * Environment:
 * - LAYOUT_GATE_BASE_URL   (config) gate a server already running.
 * - LAYOUT_GATE_ROUTES     comma-separated paths to gate instead of crawling.
 * - LAYOUT_GATE_BARE      comma-separated routes whose page sits in a `(bare)` group: no shell is expected.
 * - LAYOUT_GATE_MAX_ROUTES crawl cap, default 30.
 */
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { VIEWPORTS as ANSWER } from './viewports';
import { assertLocal } from '../../database-guard';
import { apiPrefix } from '../e2e/app-web-server';
import { measureLayout } from '../../scripts/measure-layout.mjs';

const OUT = 'test-results/layout-gate';
const VIEWPORTS = ANSWER.split(',').map((pair) => {
	const m = /^\s*(\d+)x(\d+)\s*$/.exec(pair);
	if (!m) throw new Error(`layout gate: layout_gate_viewports holds "${pair}", not WIDTHxHEIGHT`);
	return { width: Number(m[1]), height: Number(m[2]) };
});
const WIDEST = VIEWPORTS[0]!;

// Routes in a `(bare)` route group draw no app shell by design; layout-gate.mjs names them.
const BARE = new Set((process.env.LAYOUT_GATE_BARE ?? '').split(',').filter(Boolean));

interface Metrics {
	layoutFindings: string[];
	/** Why the main content is not the route's page (`missingPage`), or null. */
	missing: string | null;
	pageType: string | null;
	shell: boolean;
	barTitle: string;
	barTitleCut: boolean;
	mainOverflow: number;
	docOverflowX: number;
	status: number;
	errorOverlay: boolean;
	busy: boolean;
	workspaceChooser: boolean;
	landedOrigin: string;
	landedPath: string;
	landed: string;
}
interface Shot extends Metrics {
	width: number;
}
interface RouteResult {
	path: string;
	pageType: string | null;
	shots: Shot[];
	failures: string[];
}

// The hash keeps apart paths that read alike as a file name ('/a/b' and '/a_b').
const slug = (path: string) =>
	`${path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '_')}-${createHash('sha256').update(path).digest('hex').slice(0, 6)}`;
const TILE = 1072;
const spans = (extent: number, n: number) =>
	Array.from({ length: n }, (_, i) => {
		const at = Math.floor((i * extent) / n);
		return { at, size: Math.floor(((i + 1) * extent) / n) - at };
	});
/** One width's pictures: the whole first screen, and when it is more than one tile, tiles of at most 1,072 px a side at native size. */
function pictures(path: string, vp: { width: number; height: number }) {
	const cols = spans(vp.width, Math.ceil(vp.width / TILE));
	const rows = spans(vp.height, Math.ceil(vp.height / TILE));
	const at = (suffix: string) => resolve(join(OUT, `${slug(path)}-${vp.width}${suffix}.png`));
	if (cols.length * rows.length === 1) return [{ file: at(''), clip: undefined }];
	const tiles = rows.flatMap((row, r) =>
		cols.map((col, c) => ({
			file: at(`-r${r + 1}c${c + 1}`),
			clip: { x: col.at, y: row.at, width: col.size, height: row.size }
		}))
	);
	return [{ file: at('-screen'), clip: undefined }, ...tiles];
}

function normalise(href: string, origin: string): string | null {
	try {
		const url = new URL(href, origin);
		return url.origin === origin ? url.pathname : null;
	} catch {
		return null;
	}
}

async function openAt(browser: Browser, baseURL: string, vp: { width: number; height: number }) {
	const context = await browser.newContext({
		baseURL,
		viewport: { width: vp.width, height: vp.height },
		deviceScaleFactor: 1
	});
	return { context, page: await context.newPage() };
}

/** The gate's one way to open a page: a signed-in page can write. */
async function visit(page: Page, baseURL: string, path: string) {
	await assertLocal(baseURL, apiPrefix, 'layout gate');
	return page.goto(path);
}

async function settle(page: Page): Promise<void> {
	// A fresh context leaves the pointer at (0,0), inside the rail: a collapsed
	// rail peeks open and covers its own toggle, and a capture shows the peek.
	const size = page.viewportSize();
	if (size) await page.mouse.move(size.width - 1, size.height - 1);
	await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
	// The factory's own busy signals: a ContentSkeleton and a LoadingState
	// carry aria-busy / data-slot, a Skeleton carries data-slot. Nothing is
	// captured while any of them is on screen, and not before the fonts load.
	await page
		.waitForFunction(
			() =>
				document.fonts.status === 'loaded' &&
				!Array.from(
					document.querySelectorAll(
						'[aria-busy="true"], [data-slot="skeleton"], [data-slot="content-skeleton"], [data-slot="loading-state"], [role="status"][aria-label="Loading…"]'
					)
				).some((el) => (el as HTMLElement).getClientRects().length > 0),
			undefined,
			{ timeout: 15_000 }
		)
		.catch(() => {});
	await page.waitForTimeout(750);
}

// A cold dev server's first page can render before the app has signed in (vite
// re-optimising dependencies reloads it mid-load). A page that should draw the
// shell and has not is reloaded, so the run never measures a page it saw signed out.
async function reachShell(page: Page, baseURL: string, path: string): Promise<void> {
	const route = (path.split('#')[0] ?? path).split('?')[0] ?? path;
	if (BARE.has(route)) return;
	for (let attempt = 0; attempt < 3; attempt++) {
		if ((await page.locator('.ds-shell').count()) > 0) return;
		await assertLocal(baseURL, apiPrefix, 'layout gate');
		await page.reload().catch(() => {});
		await settle(page);
	}
}

async function railLinks(page: Page, origin: string): Promise<string[]> {
	const hrefs = await page
		.locator('.ds-shell-rail a[href]')
		.evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).getAttribute('href') ?? ''));
	return hrefs.map((h) => normalise(h, origin)).filter((p): p is string => p !== null);
}

async function discover(browser: Browser, baseURL: string, cap: number): Promise<string[]> {
	const origin = new URL(baseURL).origin;
	const { context, page } = await openAt(browser, baseURL, WIDEST);
	try {
		await visit(page, baseURL, '/');
		await settle(page);
		const settings = await visit(page, baseURL, '/settings');
		await settle(page);
		const hasSettings =
			(settings?.status() ?? 0) < 400 && (await page.locator('.ds-shell').count()) > 0;
		if ((await page.locator('.ds-shell-rail').count()) === 0) {
			await visit(page, baseURL, '/');
			await settle(page);
		}
		if ((await page.locator('.ds-shell-rail').count()) === 0) {
			throw new Error(
				'layout gate: no rail at / or /settings, so the gate never reached the signed-in app (is the dev identity taking?)'
			);
		}
		const collapsed = page.locator('[data-testid="ds-rail-collapse"][aria-pressed="true"]');
		if ((await collapsed.count()) > 0) {
			await collapsed.first().click();
			await page.waitForTimeout(300);
		}
		const seen = new Set<string>(hasSettings ? ['/', '/settings'] : ['/']);
		const queue: string[] = [...(await railLinks(page, origin))];
		while (queue.length && seen.size < cap) {
			const path = queue.shift()!;
			if (seen.has(path)) continue;
			seen.add(path);
			await visit(page, baseURL, path);
			await settle(page);
			for (const child of await railLinks(page, origin)) {
				if (!seen.has(child) && !queue.includes(child)) queue.push(child);
			}
		}
		return [...seen].sort();
	} finally {
		await context.close();
	}
}

/** Runs in the page: why its main content is not the route's page, or null. */
function missingPage(): string | null {
	const content =
		document.querySelector<HTMLElement>('.ds-page') ??
		document.querySelector<HTMLElement>('#ds-main');
	if (!content) return null;
	const seen = (el: Element) => el.getClientRects().length > 0;
	const text = content.innerText.trim();
	// Only the kit's ErrorState is an assertive alert.
	const alert = Array.from(
		document.querySelectorAll<HTMLElement>('[role="alert"][aria-live="assertive"]')
	).find(seen);
	if (alert && text && alert.innerText.trim() === text) {
		return `the page shows only an error (${text.replace(/\s+/g, ' ')})`;
	}
	const drawn =
		text !== '' ||
		Array.from(content.querySelectorAll('img, svg, canvas, video, iframe, input')).some(seen) ||
		[content, ...content.querySelectorAll('*')].some((el) => el.shadowRoot);
	return drawn ? null : 'the page is blank';
}

async function measure(page: Page, status: number): Promise<Metrics> {
	const current = new URL(page.url());
	const landedOrigin = current.origin;
	const landedPath = current.pathname;
	const landed = current.pathname + current.search;
	const metrics = await page.evaluate(() => {
		const main = document.querySelector('#ds-main');
		const pageEl = document.querySelector('.ds-page');
		const pageType = pageEl?.getAttribute('data-page') ?? null;
		const root = document.documentElement;
		return {
			pageType,
			shell: document.querySelector('.ds-shell') !== null,
			// The trail's rendered text: innerText is empty for a hidden trail.
			barTitle:
				(
					document.querySelector('[data-testid="ds-shell-title"]') as HTMLElement | null
				)?.innerText.trim() ?? '',
			// The title may not end in an ellipsis: a cut name is a name nobody can read.
			barTitleCut: (() => {
				const title = document.querySelector(
					'[data-testid="ds-shell-title"]'
				) as HTMLElement | null;
				return title ? title.scrollWidth > title.clientWidth + 1 : false;
			})(),
			mainOverflow: main ? main.scrollHeight - main.clientHeight : 0,
			// The shell's content region scrolls, so a wide child's excess shows there, not on the document.
			docOverflowX: Math.max(
				root.scrollWidth - root.clientWidth,
				main ? main.scrollWidth - main.clientWidth : 0
			),
			errorOverlay: document.querySelector('vite-error-overlay') !== null,
			busy:
				document.fonts.status !== 'loaded' ||
				Array.from(
					document.querySelectorAll(
						'[aria-busy="true"], [data-slot="skeleton"], [data-slot="content-skeleton"], [data-slot="loading-state"], [role="status"][aria-label="Loading…"]'
					)
				).some((el) => (el as HTMLElement).getClientRects().length > 0),
			workspaceChooser: document.querySelector('[data-testid="workspace-chooser"]') !== null
		};
	});
	return {
		...metrics,
		missing: await page.evaluate(missingPage),
		layoutFindings: await page.evaluate(measureLayout),
		status,
		landedOrigin,
		landedPath,
		landed
	};
}

function deterministic(path: string, origin: string, shots: Shot[]): string[] {
	const out: string[] = [];
	// A route may name a fragment (`/budgets/1#hours`, never landed on) and a query
	// (`/budget?view=review`), whose parameters the page must land with.
	const [route, search = ''] = (path.split('#')[0] ?? path).split('?');
	const wanted = [...new URLSearchParams(search)];
	for (const x of shots) {
		const at = `${x.width} px: `;
		const redirected =
			x.landedOrigin === origin &&
			((route !== '/' && x.landedPath !== route && !x.landedPath.startsWith(`${route}/`)) ||
				wanted.some(
					([k, v]) => !new URLSearchParams(x.landed.split('?')[1]).getAll(k).includes(v)
				));
		// A route that lands on another page reports where it went, not that page's faults.
		if (redirected) {
			out.push(`${at}redirected to ${wanted.length ? x.landed : x.landedPath}`);
			continue;
		}
		for (const finding of x.layoutFindings ?? []) out.push(`${at}${finding}`);
		if (x.missing) out.push(`${at}${x.missing}`);
		if (x.landedOrigin !== origin) out.push(`${at}left the app for ${x.landedOrigin}`);
		// A route outside the shell is declared bare (LAYOUT_GATE_BARE), home included.
		else if (!x.shell && !BARE.has(route ?? ''))
			out.push(`${at}no shell (not signed in, or the route left the app)`);
		if (x.status >= 400) out.push(`${at}server error (HTTP ${x.status})`);
		if (x.errorOverlay) out.push(`${at}dev error overlay showing`);
		if (x.busy) out.push(`${at}still loading after settle timeout`);
		if (x.workspaceChooser) out.push(`${at}workspace chooser showing instead of the page`);
		if (x.shell && !x.barTitle) out.push(`${at}bar title missing`);
		if (x.barTitleCut) out.push(`${at}bar title is cut off`);
		if (x.shell && x.pageType === null) out.push(`${at}no page type frame`);
		if ((x.pageType === 'tool' || x.pageType === 'panel') && x.mainOverflow > 1) {
			out.push(`${at}page scrolls on a tool/panel page (by ${x.mainOverflow} px)`);
		}
		if (x.docOverflowX > 1) out.push(`${at}page scrolls sideways (by ${x.docOverflowX} px)`);
	}
	return out;
}

async function renderRoute(browser: Browser, baseURL: string, path: string): Promise<RouteResult> {
	const shots: Shot[] = [];
	for (const vp of VIEWPORTS) {
		const { context, page } = await openAt(browser, baseURL, vp);
		try {
			const response = await visit(page, baseURL, path);
			await settle(page);
			await reachShell(page, baseURL, path);
			for (const { file, clip } of pictures(path, vp)) await page.screenshot({ path: file, clip });
			shots.push({ width: vp.width, ...(await measure(page, response?.status() ?? 0)) });
		} finally {
			await context.close();
		}
	}
	// A backend that died during the last shot leaves measurements nobody should trust.
	await assertLocal(baseURL, apiPrefix, 'layout gate');
	return {
		path,
		pageType: shots[0]?.pageType ?? null,
		shots,
		failures: deterministic(path, new URL(baseURL).origin, shots)
	};
}

function report(r: RouteResult): string {
	return [
		`${r.failures.length ? 'BROKEN' : 'PASS'}  ${r.path}  ${r.pageType ?? 'no page type'}`,
		...r.failures.map((f) => `- ${f}`),
		...VIEWPORTS.flatMap((vp) => pictures(r.path, vp).map((p) => `  ${p.file}`))
	].join('\n');
}

test('layout gate', async ({ browser, baseURL }) => {
	if (!baseURL) throw new Error('layout gate: no baseURL; set LAYOUT_GATE_BASE_URL.');

	const named = process.env.LAYOUT_GATE_ROUTES?.split(',')
		.map((p) => p.trim())
		.filter(Boolean);
	const cap = Number(process.env.LAYOUT_GATE_MAX_ROUTES ?? 30);
	const paths = named?.length ? named : await discover(browser, baseURL, cap);

	const broken: string[] = [];
	for (const path of paths) {
		const result = await renderRoute(browser, baseURL, path);
		if (result.failures.length) broken.push(path);
		console.log(report(result));
	}
	const widths = VIEWPORTS.map((vp) => vp.width).join(', ');
	console.log(`\n${paths.length} routes, ${broken.length} broken, at ${widths} px`);
	expect(broken, `broken routes: ${broken.join(', ')}`).toEqual([]);
});
