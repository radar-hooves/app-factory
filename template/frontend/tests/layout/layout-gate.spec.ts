/**
 * The layout gate. Renders each route under test (the app's whole navigation
 * only when nothing names them) at the owner's widths (./viewports.ts), signed
 * in as the E2E suite is, and has a vision model judge each route's pictures for
 * craft. A route ships only when every sample ships; a ship in the record
 * stands while the pictures hash the same. A route that breaks a measured rule or
 * does not ship fails the run, and so does one the judge could not be asked about
 * (not judged). `pnpm layout-gate` (scripts/layout-gate.mjs) names the routes a
 * change touches, `--all` is the whole sweep, and a finished judged run records
 * each judged route's verdict for the change pipeline. Writes nothing to the app.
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
 * - LAYOUT_GATE_REJUDGE   `1` forces a full review, bypassing reuse and prior findings.
 * - AGY_HOME               the judge's seat: the home where `agy` holds its Google login
 *   (default /var/lib/agy/google).
 */
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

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
	failures?: string[];
}
const VIEWPORTS = ANSWER.split(',').map((pair) => {
	const m = /^\s*(\d+)x(\d+)\s*$/.exec(pair);
	if (!m) throw new Error(`layout gate: layout_gate_viewports holds "${pair}", not WIDTHxHEIGHT`);
	return { width: Number(m[1]), height: Number(m[2]) };
});
const WIDEST = VIEWPORTS[0]!;

// Neon (Medium) judged 20 of 20 answered samples of known pages right (14 with one planted fault,
// 6 clean) and never contradicted itself, so two samples settle a page. A sample takes 75 to 535 s
// on a busy host. Carbon (Medium) gave no answer in 600 s.
const JUDGE = 'google/neon';
const AGY_MODEL = 'gemini-4-neon-medium';
const AGY_HOME = process.env.AGY_HOME ?? '/var/lib/agy/google';
const AGY_TIMEOUT_MS = 600_000;
const SAMPLES = 2;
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
	verdict: 'ship' | 'fix';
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
	verdict: 'pass' | 'broken' | 'unjudged';
	/** Why the judge could not be asked, in agy's own words. */
	reason?: string;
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

// The hash keeps apart paths that read alike as a file name ('/a/b' and '/a_b').
const slug = (path: string) =>
	`${path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '_')}-${createHash('sha256').update(path).digest('hex').slice(0, 6)}`;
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
			.update(`${JUDGE}\n${prompt(pageType)}`)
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
		findings?: unknown;
	};
	if (parsed.verdict !== 'ship' && parsed.verdict !== 'fix') throw new Error('no verdict field');
	if (!Array.isArray(parsed.findings)) throw new Error('findings is not a list');
	const findings = parsed.findings as (Partial<Record<keyof Finding, unknown>> | null)[];
	if (!findings.every((f) => f?.severity === 'major' || f?.severity === 'minor'))
		throw new Error('a finding is neither major nor minor');
	if (parsed.verdict === 'ship' && findings.some((f) => f?.severity === 'major'))
		throw new Error('says ship and lists a major fault');
	return {
		verdict: parsed.verdict,
		call,
		summary: String(parsed.summary ?? ''),
		findings: (findings as Partial<Record<keyof Finding, unknown>>[]).map((f) => ({
			severity: f.severity as Finding['severity'],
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

// agy's own errors that will repeat for every route: nobody else is asked after one.
const REPEATS =
	/ENOENT|EACCES|EPERM|permission denied|(sign(ed)?|log(ged)?)[ -]?in\b|authenticat|\b40[13]\b|\b429\b|quota|usage limit|rate[ -]?limit|resource.?exhausted/i;

class Unanswered extends Error {
	everywhere = false;
	timedOut = false;
}

/** The pictures no finished `read_file` step opened: a verdict given without opening them is none. */
function unread(stdout: string, files: string[]): string[] {
	const opened = new Set<string>();
	for (const line of stdout.split('\n')) {
		try {
			const { event, step_update: step } = JSON.parse(line) as {
				event?: string;
				step_update?: {
					state?: string;
					tool_name?: string;
					tool_info?: { parameters?: { Path?: string } };
				};
			};
			if (event === 'step_update' && step?.state === 'DONE' && step.tool_name === 'read_file')
				opened.add(basename(step.tool_info?.parameters?.Path ?? ''));
		} catch {
			// not an event line
		}
	}
	return files.filter((f) => !opened.has(basename(f)));
}

function askAgy(result: RouteResult): Promise<Sample> {
	const files = shown(result.path).map((p) => resolve(p.file));
	const { text: instructions, schema } = request(result);
	const text = `${instructions}

The images are files, in this order; read each one: ${files.join(', ')}.
Reply with only one JSON object that matches this JSON schema: ${JSON.stringify(schema)}`;
	return new Promise<Sample>((done, fail) => {
		const unanswered = (why: string, timedOut = false) => {
			const error = new Unanswered(why);
			error.everywhere = REPEATS.test(why);
			error.timedOut = timedOut;
			fail(error);
		};
		try {
			accessSync(AGY_HOME, constants.R_OK | constants.X_OK);
		} catch (e) {
			return unanswered((e as Error).message);
		}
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
			(error, stdout, stderr) => {
				try {
					const last = stdout
						.split('\n')
						.filter((l) => l.startsWith('{"event":"result"'))
						.pop();
					const r = last
						? (JSON.parse(last) as { result: Record<string, string> }).result
						: undefined;
					if (r?.status !== 'SUCCESS') {
						// Never `error.message`: it quotes the command, and so the whole prompt.
						return unanswered(
							r
								? `agy ${r.status}: ${r.error ?? 'no error text'}`
								: error?.killed
									? `agy timed out after ${AGY_TIMEOUT_MS / 1000} s`
									: stderr.trim() || (error ? `agy failed: ${error.code}` : 'no result event'),
							!r && error?.killed
						);
					}
					const missed = unread(stdout, files);
					if (missed.length)
						throw new Error(`did not open ${missed.length} of ${files.length} pictures`);
					done({
						...readSample(result, r.response ?? '', r.conversation_id ?? ''),
						judge: JUDGE
					});
				} catch (e) {
					// The reply's own words never say whether the judge can be asked again.
					fail(new Unanswered(`unusable reply: ${(e as Error).message}`));
				}
			}
		);
	});
}

/** The route's verdict once its samples fix it, else null. */
function settled(samples: { verdict: 'ship' | 'fix' }[]): 'ship' | 'fix' | null {
	if (samples.some((s) => s.verdict === 'fix')) return 'fix';
	return samples.length >= SAMPLES ? 'ship' : null;
}

/** Asks one call at a time until each route's verdict is settled, or it cannot be. */
async function askAll(
	routes: RouteResult[],
	ask: (route: RouteResult) => Promise<Sample>,
	write: () => void
): Promise<void> {
	for (const r of routes) Object.assign(r, { verdict: 'unjudged', reason: 'not asked yet' });
	let dead = '';
	for (const r of routes) {
		let why = dead;
		let failed = 0;
		while (!why && !settled(r.samples)) {
			try {
				r.samples.push(await ask(r));
				failed = 0;
			} catch (error) {
				const message = (error as Error).message.replace(/\s+/g, ' ').slice(0, 200);
				const { everywhere, timedOut } = error as Unanswered;
				if (everywhere) why = dead = message;
				else if (++failed > 1) {
					why = message;
					// A second timeout means the service is not answering anyone.
					if (timedOut) dead = message;
				}
			}
			write();
		}
		const verdict = settled(r.samples);
		r.verdict = verdict === 'ship' ? 'pass' : verdict === 'fix' ? 'broken' : 'unjudged';
		r.reason = verdict ? undefined : why;
		write();
	}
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

/** Judges each measured-clean route the record or the baseline does not already ship. */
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
		if (was?.verdict === 'ship' && was.pictures === r.pictures) {
			r.reused = 'record';
			continue;
		}
		if (was?.verdict === 'fix' && !was.failures?.length && was.pictures === r.pictures) {
			r.verdict = 'broken';
			r.review = was.findings;
			continue;
		}
		if (baseline && (!eligible || eligible.has(r.path)) && approved?.[r.path]?.verdict === 'ship') {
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
	}
	const clean = results.filter((r) => !r.failures.length && !r.reused && r.verdict === 'pass');
	await askAll(clean, askAgy, write);
}

function report(results: RouteResult[], judging: boolean): string {
	const broken = results.filter((r) => r.verdict === 'broken').length;
	const unjudged = results.filter((r) => r.verdict === 'unjudged');
	const widths = VIEWPORTS.map((vp) => vp.width).join(', ');
	const judges = [...new Set(results.flatMap((r) => r.samples.map((s) => s.judge)))].filter(
		Boolean
	);
	const by = !judging
		? 'judge off'
		: judges.length
			? `judged by ${judges.join(' and ')}, ${SAMPLES} samples a route`
			: 'no model verdicts';
	const summary = `${results.length} routes, ${broken} broken, ${unjudged.length} not judged, at ${widths} px, ${by}`;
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
		const verdict = { pass: 'PASS', broken: 'BROKEN', unjudged: 'NOT JUDGED' }[r.verdict];
		lines.push(
			r.verdict === 'unjudged'
				? `${verdict}  ${r.path}  ${r.reason}`
				: `${verdict}  ${r.path}  ${r.pageType ?? 'no page type'}${tally}`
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
	if (unjudged.length) {
		const spent = unjudged.some((r) => /429|quota|limit|exhausted/i.test(r.reason ?? ''));
		lines.push(
			`\nJudge them later: \`pnpm layout-gate ${unjudged.map((r) => r.path).join(' ')}\` on a machine that holds the seat, once ${spent ? 'the week resets' : 'it is signed in and answering'}.`
		);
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
			model: JUDGE,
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
	expect.soft(broken, `broken routes: ${broken.join(', ')}`).toEqual([]);
	const unjudged = results.filter((r) => r.verdict === 'unjudged');
	expect(
		unjudged.map((r) => r.path),
		`not judged: ${unjudged.map((r) => `${r.path} (${r.reason})`).join(', ')}`
	).toEqual([]);
});
