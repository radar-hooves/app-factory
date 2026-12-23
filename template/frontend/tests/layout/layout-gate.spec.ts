/**
 * The layout gate. Renders each route under test (the app's whole navigation
 * only when nothing names them) at the owner's widths (./viewports.ts), signed
 * in as the E2E suite is, and has another lab's vision model judge each route's
 * pictures for craft: three samples, the majority verdict. A route whose three pictures
 * hash as the record's ship under the same prompt is not asked again, and a sample that
 * cannot change a verdict already fixed (the fallback's after any fix) is never asked. A route that does not
 * ship, or breaks a measured rule, fails the run. `pnpm layout-gate`
 * (scripts/layout-gate.mjs) names the routes a change touches, `--all` is the
 * whole sweep, and a finished judged run records each route's verdict for the
 * change pipeline. Writes nothing to the app.
 *
 * Environment:
 * - LAYOUT_GATE_BASE_URL   (config) gate a server already running.
 * - LAYOUT_GATE_BASELINE_URL  a second server running CHANGE_BASE (default: merge-base
 *   with origin/main, else HEAD), with the same data, identity and rendering environment.
 *   The backend behind each server's pages must declare its database `local`.
 * - LAYOUT_GATE_ROUTES     comma-separated paths to gate instead of crawling.
 * - LAYOUT_GATE_BARE      comma-separated routes whose page sits in a `(bare)` group: no shell is expected.
 * - LAYOUT_GATE_MAX_ROUTES crawl cap, default 30.
 * - LAYOUT_GATE_JUDGE      `off` renders, measures and reports with no model call.
 * - LITELLM_URL, LITELLM_VIRTUAL_KEY  the proxy and a key vended from the broker; both
 *   are required for model calls. Run it as
 *   `LITELLM_URL=<gateway URL> portcullis exec --broker <broker URL> --key <the app's
 *   enrolled key file> --vend LITELLM_VIRTUAL_KEY=<the app's gateway key credential> --
 *   pnpm layout-gate <routes>`. The key is never printed or written.
 * - LAYOUT_GATE_REJUDGE   `1` forces a full review, bypassing reuse and prior findings.
 * - AGY_HOME               the Gemini seat's home (default /var/lib/agy/google on atlas),
 *   where `agy` holds the household's Google AI Ultra login. When gpt/sol is
 *   unavailable (a 5xx, a usage limit, no answer) a sample goes to `agy -p` instead, on
 *   the same prompt; never on sol's verdict. A route the fallback judged ships only on all
 *   three samples.
 */
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { VIEWPORTS as ANSWER } from './viewports';
import { assertLocal } from '../../database-guard';
import { apiPrefix } from '../e2e/app-web-server';
import { measureLayout } from '../../scripts/measure-layout.mjs';

const OUT = 'test-results/layout-gate';
const RECORD = '.layout-gate-record.json';
interface KeptRoute {
	verdict?: string;
	prompt?: string;
	pictures?: string;
	reviewBase?: string;
	findings?: Finding[];
}
const VIEWPORTS = ANSWER.split(',').map((pair) => {
	const m = /^\s*(\d+)x(\d+)\s*$/.exec(pair);
	if (!m) throw new Error(`layout gate: layout_gate_viewports holds "${pair}", not WIDTHxHEIGHT`);
	return { width: Number(m[1]), height: Number(m[2]) };
});
const WIDEST = VIEWPORTS[0]!;

// GPT sol judges (docs/research/2026-11-21-design-judge.md in master-project); one sample is
// unstable on a good page, a majority of three is not, and more than three calls at once draw
// the gateway's 500s. gpt/sol is the gateway's `codex exec` route on the ChatGPT plan's own
// windows; its openai/sol row answers 502 under Subscription Sharing's cap. On the same pictures
// both ship the factory's /settings 3 of 3 (25/11/2026). A sample carries about 25k prompt tokens
// and takes 30-40 s. The record's prompt hash names the judge family (RUBRIC_JUDGE), not the
// route, so no app's record is invalidated by the route changing.
const MODEL = 'gpt/sol';
const RUBRIC_JUDGE = 'openai/sol';
// The fallback when MODEL is unavailable: Gemini through the genuine agy CLI on the owner's
// own login (foreman's google:cli route: `-p`, stream-json, `--dangerously-skip-permissions`),
// never through the gateway. The id is one `agy models` lists; the seat retires models without
// notice (Argon went 04/12/2026), so a failure carries agy's own error. Neon (Medium) took
// 81-94 s a sample on atlas at load 60-80 (04/12/2026, three pictures, the full prompt), ship
// on a clean page; Neon (High) 139-263 s, Carbon (High) 511-808 s (past any timeout, and its
// predecessor's 443-688 s a half hour a route in the one lane the seat allows), Carbon (Low)
// 31-38 s but 'fix' on every sample of a clean page. Being the weaker judge, it ships a route
// only unanimously (see judge()).
const FALLBACK = 'google/neon';
const AGY_MODEL = 'gemini-4-neon-medium';
const AGY_HOME = process.env.AGY_HOME ?? '/var/lib/agy/google';
const SAMPLES = 3;
// Routes in a `(bare)` route group draw no app shell by design; layout-gate.mjs names them.
const BARE = new Set((process.env.LAYOUT_GATE_BARE ?? '').split(',').filter(Boolean));
const JUDGE_TIMEOUT_MS = 240_000;
// Neon reads the three pictures in 81-94 s a sample on a loaded atlas (04/12/2026): its own bound.
const AGY_TIMEOUT_MS = 300_000;
const JUDGE_CONCURRENCY = 3;

interface Metrics {
	layoutFindings: string[];
	/** Why the main content is not the route's page (`missingPage`), or null. */
	missing: string | null;
	pageType: string | null;
	shell: boolean;
	barTitle: string;
	barTitleCut: boolean;
	mainOverflow: number;
	frameOverflow: number;
	docOverflowX: number;
	status: number;
	errorOverlay: boolean;
	busy: boolean;
	workspaceChooser: boolean;
	identity: string;
	landedOrigin: string;
	landedPath: string;
	landed: string;
}
interface Shot extends Metrics {
	width: number;
}
interface Finding {
	severity: 'major' | 'minor';
	criterion: string;
	width: number;
	where: string;
	what: string;
	fix: string;
}
interface Sample {
	judge: string;
	verdict: 'ship' | 'fix' | 'error';
	call: string;
	summary: string;
	findings: Finding[];
}
interface RouteResult {
	path: string;
	landed: string;
	pageType: string | null;
	/** The judge's prompt and model as sent for this route, hashed: verdicts compare only under one. */
	prompt: string;
	/** The pictures themselves, hashed with the viewports: a rerun that draws the same ones asks nobody again. */
	pictures: string;
	/** Set when the record already holds a ship for these pictures under this prompt; no judge was asked. */
	reused: false | 'record' | 'baseline';
	review?: Finding[];
	shots: Shot[];
	failures: string[];
	samples: Sample[];
	verdict: 'pass' | 'broken';
}

const screen = (width: number, i: number) =>
	width < 768 ? 'a phone' : i === 0 ? 'a desktop monitor (his main screen)' : 'a laptop';

// A reading page's measure is the type scale's, so its prose column never fills a wide screen.
const READING = `This is a reading page: prose keeps its reading measure, and tables run as wide as their columns need. Where content offers too little for panes with distinct jobs, centre it at its readable width and treat surrounding space as margin. All other layout criteria remain in force, including necessary list-detail panes, clipped columns and dashboard composition.

`;

function imageGuide(): string {
	let n = 0;
	return VIEWPORTS.map((vp, i) => {
		const { screen: whole, tiles } = pictures('', vp);
		const first = n + 1;
		n += tiles.length + (whole ? 1 : 0);
		return `- Image${n > first ? 's' : ''} ${first}${n > first ? ` to ${n}` : ''}: ${vp.width} CSS px wide, ${screen(vp.width, i)}${
			whole
				? `. Image ${first} is the whole first screen, shrunk to fit; the rest are tiles of it, left to right and top to bottom, at native size`
				: ''
		}.`;
	}).join('\n');
}

function prompt(pageType: string | null): string {
	const images = imageGuide();
	const rule = readFileSync(LAYOUT_RULE, 'utf8').trim();
	return `You are a senior product designer, the last eye before a web app screen ships. The owner's bar is "clean, elegant, befitting our estate": the craft of a well-made product such as Linear, GitHub or Home Assistant, never a template or a page that looks machine-made.

You see screenshots of ONE page at each width the owner uses. A wide screen is cut into tiles at native size so that you read it sharp:
${images}

${pageType === 'reading' ? READING : ''}Judge the picture's craft only, as he will meet it at each width. The words, the data, the features and the order of content are other checks'; never report them. For every fault: the width, where on the screen, what is wrong, and the fix in one line.

The criteria:
1. Legibility: every text stands off its background, and every table, card and panel separates from the page behind it, by a surface of its own or rules strong enough to hold it together.
2. Hierarchy: squint; the most important thing dominates, and each heading level is visibly different from the next and from body text. The page's title is its name in the top bar, which the shell sets small on every page and no page repeats as a heading: the bar being lighter than the content's headings is never a fault. Under the bar a page opens on a byline of one line, then its figures; judge the lead on those, and the content's headings against each other and body text.
3. Typography: one coherent type scale; measure; line breaks that strand no word and keep a number with its unit or counted noun and a name whole. A headline of several lines breaks between words wherever the browser's balanced wrapping puts it; that wrap is settled and never a fault, and never advice to rephrase or move the break.
4. Alignment and rhythm: shared edges and baselines; spacing from a scale.
5. Edges: nothing stranded outside the block it belongs to, such as a label or icon floating far beyond the edge of its content. A control aligned to the edge of the block it serves, such as a view switch above a full-width table, is not stranded. Likewise, in a card or band that spans the page, a text block at the start edge and a figure, tile or action at the end edge, each on the card's own inset and on one row, is one settled composition: the empty span between them is the card's width, never a fault at any width, and never advice to move either one.
6. Layout: judge how the page spends each width by the household's layout rule, given in full below the verdict line: panes by available width, each pane a different job, panes collapsing as the width narrows, prose held to 45 to 75 characters a line. Space below the last content is not a fault.
7. AI tells: a headline written as a sentence narrating the figures shown beside it; a kicker in tracked capitals above a heading; a card per item where a list would do; equal tiles of uneven content; a decorative icon on every label that says nothing the label does not; gradient text, glow, side-tab borders, nested cards, the purple AI palette; a flat page where every block has the same weight.
8. Colour and icons: the app's palette and icons give the eye places to land before it reads. The accent marks what matters most and the primary action; status, change and kind each wear a colour of their own; icons mark sections, kinds of thing and states. Judge the content area: the rail and the top bar do not count.
9. Craft: designed by someone who cares, or assembled from defaults.

Severity is "major" for these faults only, each as a reader sees it at a glance:
- text, a table, card or panel that blends into the background behind it;
- headings indistinguishable from each other or from body text;
- a heading whose line break strands a single word on its own line, or cuts a number from its unit or counted noun ("4" then "setups", "14.9M" then "bars") or a name in two; any other break between words, inside a clause or a parenthesis, is wrapping and not a fault;
- an element stranded outside the block it belongs to;
- a wide screen not spent as the layout rule says: one text or table poured across the width, panes that repeat one job, a column with an empty band beside it where a pane of another job belongs, or prose outside 45 to 75 characters a line;
- content clipped, overlapping or cut off with no cue that more follows (a row of tabs or chips cut at the screen's edge is that cue; text cut inside its own control is minor);
- an AI tell from criterion 7 that dominates the page;
- a flat, text-based content area: the eye meets only text in ink and grey, the palette shows as no more than a dot, a button or an avatar, and no icon marks a section, a kind or a state.
Everything else is "minor": worth fixing, never a reason to hold the page back.

Verdict "ship" when nothing is major; "fix" otherwise.

The household's layout rule:

${rule}`;
}

const SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['verdict', 'summary', 'findings'],
	properties: {
		verdict: { type: 'string', enum: ['ship', 'fix'] },
		summary: { type: 'string' },
		findings: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['severity', 'criterion', 'width', 'where', 'what', 'fix'],
				properties: {
					severity: { type: 'string', enum: ['major', 'minor'] },
					criterion: {
						type: 'string',
						enum: [
							'legibility',
							'hierarchy',
							'typography',
							'alignment',
							'edges',
							'width',
							'ai-tells',
							'colour-and-icons',
							'craft'
						]
					},
					width: { type: 'integer' },
					where: { type: 'string' },
					what: { type: 'string' },
					fix: { type: 'string' }
				}
			}
		}
	}
};

const slug = (path: string) =>
	path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '_');
const TILE = 1072;
const spans = (extent: number, n: number) =>
	Array.from({ length: n }, (_, i) => {
		const at = Math.floor((i * extent) / n);
		return { at, size: Math.floor(((i + 1) * extent) / n) - at };
	});
/** What the judge is shown at one width: the whole first screen (when it is more than one tile), then tiles of at most 1,072 px a side, never shrunk. */
function pictures(path: string, vp: { width: number; height: number }) {
	const cols = spans(vp.width, Math.ceil(vp.width / TILE));
	const rows = spans(vp.height, Math.ceil(vp.height / TILE));
	const at = (suffix: string) => join(OUT, `${slug(path)}-${vp.width}${suffix}.png`);
	const tiles = rows.flatMap((row, r) =>
		cols.map((col, c) => ({
			file: at(cols.length * rows.length === 1 ? '' : `-r${r + 1}c${c + 1}`),
			clip: { x: col.at, y: row.at, width: col.size, height: row.size },
			desc: `${vp.width} px screen, ${
				cols.length * rows.length === 1
					? 'the whole first screen'
					: `tile row ${r + 1} column ${c + 1} of ${rows.length}x${cols.length}`
			}, native size`
		}))
	);
	const screenFile = cols.length * rows.length > 1 ? at('-screen') : null;
	return {
		screen: screenFile
			? {
					file: screenFile,
					desc: `${vp.width} px screen, the whole first screen in one picture, shrunk to fit: judge the placement of panes by it and the craft by the tiles`
				}
			: null,
		tiles
	};
}
const shown = (path: string) =>
	VIEWPORTS.flatMap((vp) => {
		const { screen, tiles } = pictures(path, vp);
		return [...(screen ? [screen] : []), ...tiles];
	});

// The household's layout rule, the factory's copy of design-core's references/layout.md
// (tests/layout-gate/rule.test.mjs holds the two equal); `copier update` carries it.
const LAYOUT_RULE = resolve('tests/layout/layout-rule.txt');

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
// shell and has not is reloaded, so the run never records a verdict for a page it saw signed out.
async function reachShell(page: Page, baseURL: string, path: string): Promise<void> {
	const route = (path.split('#')[0] ?? path).split('?')[0] ?? path;
	if (route === '/' || BARE.has(route)) return;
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
		const frameMain = pageEl?.querySelector('.ds-page-main') as HTMLElement | null;
		const root = document.documentElement;
		const account = (
			document.querySelector('.ds-shell button[aria-label="Account"]') as HTMLElement | null
		)?.innerText.trim();
		const workspace =
			document
				.querySelector('[data-testid="workspace-menu"]')
				?.getAttribute('aria-label')
				?.trim() ?? '';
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
			frameOverflow:
				frameMain && (pageType === 'tool' || pageType === 'panel')
					? frameMain.scrollHeight - frameMain.clientHeight
					: 0,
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
			workspaceChooser: document.querySelector('[data-testid="workspace-chooser"]') !== null,
			identity: `${account ?? ''}|${workspace}`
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
		// A route that lands on another page is not judged for that page's layout; the record keeps where it went.
		if (redirected) {
			out.push(`${at}redirected to ${wanted.length ? x.landed : x.landedPath}`);
			continue;
		}
		for (const finding of x.layoutFindings ?? []) out.push(`${at}${finding}`);
		if (x.missing) out.push(`${at}${x.missing}`);
		if (x.landedOrigin !== origin) out.push(`${at}left the app for ${x.landedOrigin}`);
		// Home may stand outside the shell (a landing); every other route is a signed-in page.
		else if (!x.shell && path !== '/' && !BARE.has(route ?? ''))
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

async function renderRoute(
	browser: Browser,
	baseURL: string,
	path: string,
	save = true
): Promise<RouteResult> {
	const shots: Shot[] = [];
	const hash = createHash('sha256');
	for (const vp of VIEWPORTS) {
		const { context, page } = await openAt(browser, baseURL, vp);
		try {
			const response = await visit(page, baseURL, path);
			await settle(page);
			await reachShell(page, baseURL, path);
			const { screen, tiles } = pictures(path, vp);
			hash.update(`${vp.width}x${vp.height} `);
			if (screen) {
				const whole = await page.screenshot({ path: save ? screen.file : undefined });
				hash.update(whole);
			}
			for (const tile of tiles) {
				hash.update(await page.screenshot({ path: save ? tile.file : undefined, clip: tile.clip }));
			}
			shots.push({ width: vp.width, ...(await measure(page, response?.status() ?? 0)) });
		} finally {
			await context.close();
		}
	}
	// A backend that died during the last shot leaves pictures nobody should judge.
	await assertLocal(baseURL, apiPrefix, 'layout gate');
	const landed = shots.map((s) => s.landed).join(' ');
	const failures = deterministic(path, new URL(baseURL).origin, shots);
	const pageType = shots[0]?.pageType ?? null;
	return {
		path,
		landed,
		pageType,
		prompt: createHash('sha256')
			.update(`${RUBRIC_JUDGE}\n${prompt(pageType)}`)
			.digest('hex')
			.slice(0, 12),
		pictures: hash.digest('hex'),
		reused: false,
		shots,
		failures,
		samples: [],
		verdict: failures.length ? 'broken' : 'pass'
	};
}

function parseSample(text: string, call: string): Omit<Sample, 'judge'> {
	const body = text.replace(/```(?:json)?/gi, '');
	const start = body.indexOf('{');
	const end = body.lastIndexOf('}');
	if (start < 0 || end <= start) throw new Error('no JSON object in reply');
	const parsed = JSON.parse(body.slice(start, end + 1)) as {
		verdict?: unknown;
		summary?: unknown;
		findings?: Partial<Record<keyof Finding, unknown>>[];
	};
	if (parsed.verdict !== 'ship' && parsed.verdict !== 'fix') throw new Error('no verdict field');
	return {
		verdict: parsed.verdict,
		call,
		summary: String(parsed.summary ?? ''),
		findings: (Array.isArray(parsed.findings) ? parsed.findings : []).map((f) => ({
			severity: f.severity === 'major' ? 'major' : 'minor',
			criterion: String(f.criterion ?? '?'),
			width: Number(f.width ?? 0),
			where: String(f.where ?? ''),
			what: String(f.what ?? ''),
			fix: String(f.fix ?? '')
		}))
	};
}

function request(result: RouteResult) {
	const { review } = result;
	if (!review) return { text: prompt(result.pageType), schema: SCHEMA };
	const ids = review.map((_, i) => String(i + 1));
	return {
		text: `Check only whether the original blocking faults below remain visible in the new screenshots.
The images, in order:
${imageGuide()}
A fault is resolved when the original problem is gone, regardless of the fix used.
Return only the IDs of the original faults that remain. Ignore new faults and preferences.
${review.map((f, i) => `${ids[i]}. ${f.width} px, ${f.where}: ${f.what}`).join('\n')}`,
		schema: {
			type: 'object',
			additionalProperties: false,
			required: ['remaining'],
			properties: { remaining: { type: 'array', items: { type: 'string', enum: ids } } }
		}
	};
}

function readSample(result: RouteResult, text: string, call: string): Omit<Sample, 'judge'> {
	if (!result.review) return parseSample(text, call);
	const body = text.replace(/```(?:json)?/gi, '');
	const start = body.indexOf('{');
	const end = body.lastIndexOf('}');
	if (start < 0 || end <= start) throw new Error('no JSON object in reply');
	const parsed = JSON.parse(body.slice(start, end + 1)) as { remaining?: unknown };
	const byId = new Map(result.review.map((finding, i) => [String(i + 1), finding]));
	if (
		!Array.isArray(parsed.remaining) ||
		parsed.remaining.some(
			(id) => (typeof id !== 'string' && typeof id !== 'number') || !byId.has(String(id))
		)
	) {
		throw new Error('re-review did not return valid finding IDs');
	}
	const findings = [...new Set(parsed.remaining.map(String))].map((id) => byId.get(id)!);
	return {
		verdict: findings.length ? 'fix' : 'ship',
		call,
		summary: `${findings.length} original blocking findings remain`,
		findings
	};
}

/** The primary judge cannot be had: not its verdict, which is never a reason to ask another. */
class Unavailable extends Error {
	/** A 429, a 5xx or a timeout: the route is busy, so ask again before the fallback. */
	retry = false;
	retryAfterMs: number | null = null;
}

/** Retries per sample, with jittered backoff (Retry-After when sent). Never reached by a verdict. */
const JUDGE_RETRIES = 3;

async function retried<T>(
	attempt: () => Promise<T>,
	wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<T> {
	for (let n = 0; ; n++) {
		try {
			return await attempt();
		} catch (error) {
			if (!(error instanceof Unavailable) || !error.retry || n >= JUDGE_RETRIES) throw error;
			const base = error.retryAfterMs ?? 2000 * 2 ** n;
			await wait(Math.min(60_000, base * (0.5 + Math.random())));
		}
	}
}

/** A sample that cannot change the route's verdict, so nobody is asked for it. */
class Settled extends Error {}

async function askSol(result: RouteResult): Promise<Sample> {
	const { text, schema } = request(result);
	const images = shown(result.path).map((p) => ({
		type: 'image_url',
		image_url: { url: `data:image/png;base64,${readFileSync(p.file).toString('base64')}` }
	}));
	const once = async (): Promise<Sample> => {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), JUDGE_TIMEOUT_MS);
		try {
			const res = await fetch(
				`${process.env.LITELLM_URL!.replace(/\/$/, '')}/v1/chat/completions`,
				{
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${process.env.LITELLM_VIRTUAL_KEY}`
					},
					body: JSON.stringify({
						model: MODEL,
						// All of it is the user's message: sol refuses a system message.
						messages: [{ role: 'user', content: [{ type: 'text', text }, ...images] }],
						response_format: {
							type: 'json_schema',
							json_schema: { name: 'judgement', strict: true, schema }
						}
					}),
					signal: controller.signal
				}
			);
			if (!res.ok) {
				const refused = new Unavailable(`HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
				refused.retry = res.status === 429 || res.status >= 500;
				const after = Number(res.headers.get('retry-after'));
				if (after > 0) refused.retryAfterMs = after * 1000;
				throw refused;
			}
			const json = (await res.json()) as {
				id?: string;
				choices?: { message?: { content?: string } }[];
			};
			const call = res.headers.get('x-litellm-call-id') ?? json.id ?? '';
			return {
				...readSample(result, String(json.choices?.[0]?.message?.content ?? ''), call),
				judge: MODEL
			};
		} catch (error) {
			if (controller.signal.aborted) {
				const late = new Unavailable('timed out');
				late.retry = true;
				throw late;
			}
			// fetch itself failing (no route, reset) is unavailable; a reply that does not parse is not.
			throw error instanceof Unavailable || !(error instanceof TypeError)
				? error
				: new Unavailable(error.message);
		} finally {
			clearTimeout(timer);
		}
	};
	return retried(once);
}

// One agy call at a time: the seat is one login, and the owner's rule for it is one lane.
let agyQueue: Promise<unknown> = Promise.resolve();

function askAgy(result: RouteResult): Promise<Sample> {
	const files = shown(result.path).map((p) => resolve(p.file));
	const { text: instructions, schema } = request(result);
	const text = `${instructions}

The images are files, in this order; read each one: ${files.join(', ')}.
Reply with only one JSON object that matches this JSON schema: ${JSON.stringify(schema)}`;
	const run = () =>
		new Promise<Sample>((done, fail) => {
			// A fix already in breaks the route whatever this answers: the fallback ships only unanimously.
			if (result.samples.some((s) => s.verdict === 'fix')) return fail(new Settled());
			execFile(
				'agy',
				[
					'-p',
					text,
					'--output-format',
					'stream-json',
					'--dangerously-skip-permissions',
					'--model',
					AGY_MODEL
				],
				{
					cwd: resolve(OUT),
					env: { PATH: process.env.PATH, HOME: AGY_HOME },
					timeout: AGY_TIMEOUT_MS,
					maxBuffer: 1 << 26
				},
				(error, stdout) => {
					try {
						const last = stdout
							.split('\n')
							.filter((l) => l.startsWith('{"event":"result"'))
							.pop();
						if (!last) throw new Error(error ? error.message : 'no result event');
						const r = (JSON.parse(last) as { result: Record<string, string> }).result;
						if (r.status !== 'SUCCESS')
							throw new Error(`agy ${r.status}: ${r.error ?? 'no error text'}`);
						const sample = {
							...readSample(result, r.response ?? '', r.conversation_id ?? ''),
							judge: FALLBACK
						};
						// In the sample list before the next queued call looks at it.
						result.samples.push(sample);
						done(sample);
					} catch (e) {
						fail(e);
					}
				}
			);
		});
	const next = agyQueue.then(run, run);
	agyQueue = next.catch(() => undefined);
	return next;
}

async function ask(result: RouteResult): Promise<void> {
	try {
		result.samples.push(await askSol(result));
	} catch (error) {
		if (!(error instanceof Unavailable)) throw error;
		await askAgy(result);
	}
}

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>): Promise<void> {
	const queue = [...items];
	await Promise.all(
		Array.from({ length: Math.min(size, queue.length) }, async () => {
			while (queue.length) await run(queue.shift()!);
		})
	);
}

const loopback = (host: string) =>
	host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '0.0.0.0';

function sameOrigin(a: string, b: string): boolean {
	const ua = new URL(a);
	const ub = new URL(b);
	if (ua.origin === ub.origin) return true;
	const portA = ua.port || (ua.protocol === 'https:' ? '443' : '80');
	const portB = ub.port || (ub.protocol === 'https:' ? '443' : '80');
	return (
		ua.protocol === ub.protocol && portA === portB && loopback(ua.hostname) && loopback(ub.hostname)
	);
}

/** Three samples a measured-clean route; it ships on a majority of the three, or on all three when the fallback judged any. */
async function judge(
	browser: Browser,
	baseURL: string,
	results: RouteResult[],
	write: () => void
): Promise<void> {
	const kept = existsSync(RECORD)
		? (JSON.parse(readFileSync(RECORD, 'utf8')) as { routes?: Record<string, KeptRoute> }).routes
		: undefined;
	const baseline = process.env.LAYOUT_GATE_BASELINE_URL;
	const base = process.env.LAYOUT_GATE_BASELINE_COMMIT;
	const eligible =
		process.env.LAYOUT_GATE_BASELINE_ROUTES !== undefined
			? new Set(process.env.LAYOUT_GATE_BASELINE_ROUTES.split(',').filter(Boolean))
			: null;
	const forced = process.env.LAYOUT_GATE_REJUDGE === '1';
	if (baseline && !base)
		throw new Error('layout gate: run baseline comparisons via pnpm layout-gate');
	if (baseline && sameOrigin(baseline, baseURL)) {
		throw new Error('layout gate: the baseline must run on a separate origin');
	}
	const prior =
		baseline && !forced
			? spawnSync('git', ['show', `${base}:./${RECORD}`], { encoding: 'utf8' })
			: null;
	const approved =
		prior?.status === 0
			? (JSON.parse(prior.stdout) as { routes?: Record<string, KeptRoute> }).routes
			: undefined;
	for (const r of results) {
		if (forced) continue;
		const was = kept?.[r.path];
		const matchingFix =
			Boolean(base) &&
			was?.verdict === 'fix' &&
			was.reviewBase === base &&
			was.prompt === r.prompt &&
			Boolean(was.findings?.length);
		if (matchingFix) {
			r.review = was!.findings;
		}
		if (r.failures.length) continue;
		if (was?.verdict === 'ship' && was.prompt === r.prompt && was.pictures === r.pictures) {
			r.reused = 'record';
			continue;
		}
		if (
			baseline &&
			(!eligible || eligible.has(r.path)) &&
			approved?.[r.path]?.verdict === 'ship' &&
			approved[r.path]?.prompt === r.prompt
		) {
			const previous = await renderRoute(browser, baseline, r.path, false);
			if (
				!previous.failures.length &&
				previous.landed === r.landed &&
				previous.shots.every((s, i) => s.identity === r.shots[i]?.identity) &&
				previous.pictures === r.pictures
			) {
				r.reused = 'baseline';
				continue;
			}
		}
		if (matchingFix && was?.pictures && was.pictures === r.pictures) {
			r.verdict = 'broken';
			continue;
		}
	}
	const clean = results.filter((r) => !r.failures.length && !r.reused && r.verdict === 'pass');
	if (clean.length && (!process.env.LITELLM_URL || !process.env.LITELLM_VIRTUAL_KEY)) {
		throw new Error(
			'layout gate: model calls need LITELLM_URL and LITELLM_VIRTUAL_KEY vended from the household broker; use LAYOUT_GATE_JUDGE=off for a dry run.'
		);
	}
	await pool(
		clean.flatMap((r) => Array.from({ length: SAMPLES }, () => r)),
		JUDGE_CONCURRENCY,
		async (r) => {
			try {
				await ask(r);
			} catch (error) {
				if (error instanceof Settled) return;
				r.samples.push({
					judge: '',
					verdict: 'error',
					call: '',
					summary: `judge failed: ${(error as Error).message.slice(0, 200)}`,
					findings: []
				});
			}
			write();
		}
	);
	for (const r of clean) {
		const ships = r.samples.filter((s) => s.verdict === 'ship').length;
		const needed = r.samples.some((s) => s.judge === FALLBACK)
			? SAMPLES
			: Math.floor(SAMPLES / 2) + 1;
		if (ships < needed || r.samples.some((s) => s.verdict === 'error')) r.verdict = 'broken';
	}
}

function report(results: RouteResult[], judging: boolean): string {
	const broken = results.filter((r) => r.verdict === 'broken').length;
	const widths = VIEWPORTS.map((vp) => vp.width).join(', ');
	const judges = [...new Set(results.flatMap((r) => r.samples.map((s) => s.judge)))].filter(
		Boolean
	);
	const by = !judging
		? 'judge off'
		: judges.length
			? `judged by ${judges.join(' and ')}, ${SAMPLES} samples a route`
			: 'no model verdicts';
	const summary = `${results.length} routes, ${broken} broken, at ${widths} px, ${by}`;
	const rank = (f: Finding) => (f.severity === 'major' ? 0 : 1);
	const lines: string[] = [];
	for (const r of results) {
		const tally =
			r.reused === 'baseline'
				? '  ship (same pictures as the Git baseline)'
				: r.reused === 'record'
					? '  ship (same pictures as the record)'
					: r.samples.length
						? `  ${r.samples.map((s) => s.verdict).join(', ')}`
						: '';
		lines.push(
			`${r.verdict === 'pass' ? 'PASS' : 'BROKEN'}  ${r.path}  ${r.pageType ?? 'no page type'}${tally}`
		);
		for (const f of r.failures) lines.push(`- ${f}`);
		if (r.verdict === 'broken' && r.review && !r.samples.length && !r.failures.length) {
			lines.push('- same pictures as the recorded fix; its findings stand:');
			for (const f of [...r.review].sort((a, b) => rank(a) - rank(b))) {
				lines.push(
					`  - ${f.severity}, ${f.criterion}, ${f.width} px, ${f.where}: ${f.what} Fix: ${f.fix}`
				);
			}
		}
		r.samples.forEach((s, i) => {
			lines.push(
				`  sample ${i + 1}: ${s.verdict}${s.call ? ` (call ${s.call})` : ''}. ${s.summary}`
			);
			for (const f of [...s.findings].sort((a, b) => rank(a) - rank(b))) {
				lines.push(
					`  - ${f.severity}, ${f.criterion}, ${f.width} px, ${f.where}: ${f.what} Fix: ${f.fix}`
				);
			}
		});
	}
	return `${lines.join('\n')}\n\n${summary}\n`;
}

test('layout gate', async ({ browser, baseURL }) => {
	const judging = (process.env.LAYOUT_GATE_JUDGE ?? 'on').toLowerCase() !== 'off';

	if (!baseURL) throw new Error('layout gate: no baseURL; set LAYOUT_GATE_BASE_URL.');
	mkdirSync(OUT, { recursive: true });

	const named = process.env.LAYOUT_GATE_ROUTES?.split(',')
		.map((p) => p.trim())
		.filter(Boolean);
	const cap = Number(process.env.LAYOUT_GATE_MAX_ROUTES ?? 30);
	const paths = named?.length ? named : await discover(browser, baseURL, cap);

	const results: RouteResult[] = [];
	const write = (done = false) => {
		results.sort((a, b) => a.path.localeCompare(b.path));
		const md = report(results, judging);
		const json = {
			judging,
			done,
			model: MODEL,
			viewports: VIEWPORTS.map((vp) => `${vp.width}x${vp.height}`),
			routes: results
		};
		writeFileSync(join(OUT, 'report.json'), JSON.stringify(json, null, 2));
		writeFileSync(join(OUT, 'report.md'), md);
		return md;
	};
	for (const path of paths) {
		results.push(await renderRoute(browser, baseURL, path));
		write();
	}
	if (judging) await judge(browser, baseURL, results, write);
	const md = write(true);
	console.log(`${md.trim().split('\n').pop()}\nreport: ${join(process.cwd(), OUT, 'report.md')}`);

	const broken = results.filter((r) => r.verdict === 'broken').map((r) => r.path);
	expect(broken, `broken routes: ${broken.join(', ')}`).toEqual([]);
});
