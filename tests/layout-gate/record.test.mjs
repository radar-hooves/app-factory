// The judgement record: what the change pipeline refuses, driven against a real git repo.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findingLines, routeKey } from '../../template/frontend/scripts/layout-gate.mjs';
import { owed, ownChanges, refusal, unmeasured } from '../../template/frontend/scripts/check-layout-gate.mjs';

const SCRIPTS = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	'../../template/frontend/scripts'
);
const RECORD = '.layout-gate-record.json';
let repo, fe, base;

// No runner's store is ever the real one: a test names its own, or none.
const NO_STORE = { LAYOUT_GATE_STORE: '/nonexistent/store' };
const sh = (cmd, args, env = {}) =>
	spawnSync(cmd, args, { cwd: fe, encoding: 'utf8', env: { ...process.env, ...NO_STORE, ...env } });
const git = (...args) => {
	const r = sh('git', args);
	assert.equal(r.status, 0, r.stderr);
	return r.stdout.trim();
};
const put = (file, text) => {
	mkdirSync(path.dirname(path.join(fe, file)), { recursive: true });
	writeFileSync(path.join(fe, file), text);
};
const commit = (message) => {
	git('add', '.', '../.copier-answers.yml');
	git('commit', '-qm', message);
	return git('rev-parse', 'HEAD');
};
const check = (env = { CHANGE_BASE: base, CI: 'true' }) =>
	sh('node', ['scripts/check-layout-gate.mjs'], env);
// What the gate records for these route verdicts on the tree as it stands, judged on
// `prompt` and `judgedBy` (null: a record from before it carried one), kept beside the routes it already
// holds, as a judged run does.
const judge = (verdicts, prompt = 'p1', judgedBy = 'j1') =>
	sh('node', [
		'--input-type=module',
		'-e',
		`import { existsSync, readFileSync, writeFileSync } from 'node:fs';
		 import { RECORD, drawnFiles, routeKey } from './scripts/layout-gate.mjs';
		 const record = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : { routes: {} };
		 const files = drawnFiles();
		 const prompt = ${JSON.stringify(prompt)};
		 const judgedBy = ${JSON.stringify(judgedBy)};
		 for (const [route, verdict] of Object.entries(${JSON.stringify(verdicts)}))
		   record.routes[route] = { tree: routeKey(files, route), ...(prompt ? { prompt } : {}), ...(judgedBy ? { judge: judgedBy } : {}), verdict, samples: [verdict + ' c1', verdict + ' c2', verdict + ' c3'] };
		 writeFileSync(RECORD, JSON.stringify(record));`
	]);
const answers = (tag) => writeFileSync(path.join(repo, '.copier-answers.yml'), `_commit: ${tag}\n`);

before(() => {
	repo = mkdtempSync(path.join(tmpdir(), 'layout-record-'));
	fe = path.join(repo, 'frontend');
	mkdirSync(fe);
	cpSync(SCRIPTS, path.join(fe, 'scripts'), { recursive: true });
	assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
	git('config', 'user.email', 'selftest@invalid');
	git('config', 'user.name', 'selftest');
	answers('v1');
	put('src/routes/a/+page.svelte', '<p>a</p>\n');
	put('src/routes/b/+page.svelte', '<p>b</p>\n');
	put('src/routes/+page.svelte', "<script>import { x } from '$lib/x';</script>\n<p>{x}</p>\n");
	put('src/routes/(protected)/settings/+page.svelte', "<script>import { x } from '$lib/x';</script>\n<p>{x}</p>\n");
	put('src/lib/x.ts', 'export const x = 1;\n');
	put('src/lib/x.test.ts', 'test\n');
	base = commit('base');
});

after(() => rmSync(repo, { recursive: true, force: true }));

test('nothing redrawn: not asked; a test or type file draws nothing', () => {
	assert.equal(check().status, 0);
	put('src/lib/x.test.ts', 'test changed\n');
	put('src/lib/api/schema.d.ts', 'export {};\n');
	assert.equal(check().status, 0);
});

test('a redrawn page with no record is refused, naming the route', () => {
	put('src/routes/a/+page.svelte', '<p>a, redrawn</p>\n');
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /pnpm layout-gate \/a/);
});

test("an app's own redraw judged fix is refused: every route it shows on ships", () => {
	assert.equal(judge({ '/a': 'fix' }).status, 0);
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/a judges fix on this tree/);
});

test('a record of this tree shipping the route lets it land, committed or not', () => {
	assert.equal(judge({ '/a': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	commit('redraw a, judged');
	assert.equal(check().status, 0);
});

test('a record that does not judge the changed route on this tree is refused', () => {
	put('src/routes/a/+page.svelte', '<p>a, redrawn again</p>\n');
	assert.equal(judge({ '/b': 'ship' }).status, 0);
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/a changed and/);
});

test('a file no judged route renders, changed after the judgement: refused', () => {
	assert.equal(judge({ '/a': 'ship' }).status, 0);
	put('src/lib/x.ts', 'export const x = 2;\n');
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /src\/lib\/x\.ts changed and no judged route renders it/);
});

test("another lane's change to files a judged route does not render leaves its judgement valid", () => {
	git('checkout', '--', 'src', RECORD);
	git('clean', '-fdq', 'src');
	put('src/routes/a/+page.svelte', "<script>import { y } from '#lib/y.js';</script>\n<p>{y}</p>\n");
	put('src/lib/y.ts', 'export const y = 1;\n');
	put('src/routes/b/+page.svelte', "<script>import z from '$lib/z.svelte';</script>\n<z />\n");
	put('src/lib/z.svelte', '<p>z</p>\n');
	assert.equal(judge({ '/a': 'ship', '/b': 'ship' }).status, 0);
	// The landing merge folds in an unrelated lane's change to /b's component.
	put('src/lib/z.svelte', '<p>z, by another lane</p>\n');
	let r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/b changed and/);
	// /a was judged on files that did not move, so only /b is asked.
	assert.doesNotMatch(r.stderr, /\/a/);
	assert.equal(judge({ '/b': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	// A change a judged route renders through an import voids it.
	put('src/lib/y.ts', 'export const y = 2;\n');
	r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/a changed and/);
	assert.equal(judge({ '/a': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	// A computed import cannot be followed: the route is keyed on the whole tree.
	put('src/routes/b/+page.svelte', "<script>const m = import(name);</script>\n");
	assert.equal(judge({ '/a': 'ship', '/b': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	put('src/lib/unrelated.ts', 'export {};\n');
	r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/b changed and/);
	assert.equal(judge({ '/b': 'ship' }).status, 0);
	// A literal import.meta.glob names the files it pulls in; a computed one is opaque.
	put('src/routes/a/+page.svelte', "<script>const m = import.meta.glob('$lib/mods/*.ts');</script>\n");
	put('src/lib/mods/m.ts', 'export {};\n');
	put('src/routes/b/+page.svelte', '<p>b</p>\n');
	for (const f of ['src/lib/y.ts', 'src/lib/z.svelte', 'src/lib/unrelated.ts'])
		rmSync(path.join(fe, f), { force: true });
	assert.equal(judge({ '/a': 'ship', '/b': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	put('src/lib/mods/m.ts', 'export const m = 1;\n');
	assert.match(check().stderr, /\/a changed and/);
	assert.equal(judge({ '/a': 'ship' }).status, 0);
	put('src/lib/unrelated.ts', 'export const u = 2;\n');
	assert.match(check().stderr, /unrelated\.ts changed and no judged route renders it/);
	put('src/routes/a/+page.svelte', '<script>const m = import.meta.glob(pattern);</script>\n');
	assert.equal(judge({ '/a': 'ship', '/b': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	// Restore the base's shape for the tests that follow.
	git('checkout', '--', 'src', RECORD);
	git('clean', '-fdq', 'src');
});

const reset = () => {
	git('checkout', '--', 'src', RECORD);
	git('clean', '-fdq', 'src', 'static');
	rmSync(path.join(fe, 'vite.config.ts'), { force: true });
};
// Judges /a (and /b) as they stand: the check passes; then `change` redraws what /a renders
// from outside its page, and the check must ask for /a again.
const holds = (setup, change, route = '/a') => {
	reset();
	setup();
	assert.equal(judge({ [route]: 'ship', '/b': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	change();
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, new RegExp(`${route.replace('/', '\\/')}(?:,| changed)`));
	reset();
};
const page = (text = '<p>a</p>\n') => put('src/routes/a/+page.svelte', text);

test("the build's inputs outside src/ redraw every route: static assets and the bundler's config", () => {
	holds(
		() => {
			page('<p>a, for the static test</p>\n');
			put('static/dark-seed.js', 'document.documentElement.dataset.theme = "dark";\n');
		},
		() => put('static/dark-seed.js', 'document.documentElement.dataset.theme = "light";\n')
	);
	holds(
		() => {
			page('<p>a, for the config test</p>\n');
			put('vite.config.ts', 'export default {};\n');
		},
		() => put('vite.config.ts', 'export default { css: { transformer: "x" } };\n')
	);
});

test('icons and the web manifest redraw no route; any other static file still does', () => {
	reset();
	page('<p>a, for the icon test</p>\n');
	assert.equal(judge({ '/a': 'ship', '/b': 'ship', '/': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	for (const f of ['favicon.png', 'favicon.svg', 'apple-touch-icon.png', 'icon-512.png', 'manifest.webmanifest'])
		put(`static/${f}`, `${f} v1\n`);
	const r = check();
	assert.equal(r.status, 0, r.stderr);
	put('static/logo.png', 'logo\n');
	assert.equal(check().status, 1);
	reset();
});

test('a param inside a segment still keys the concrete URL on its page and imports', () => {
	holds(
		() => {
			put('src/routes/item-[id]/+page.svelte', "<script>import { t } from '$lib/title';</script>\n<h1>{t}</h1>\n");
			put('src/lib/title.ts', 'export const t = "a";\n');
		},
		() => put('src/lib/title.ts', 'export const t = "b";\n'),
		'/item-42'
	);
	// Optional, rest and matcher segments, and a group around them.
	holds(
		() => {
			put('src/routes/(g)/[[lang]]/doc/[...path]/+page.svelte', "<script>import { t } from '$lib/title';</script>\n");
			put('src/lib/title.ts', 'export const t = "a";\n');
		},
		() => put('src/lib/title.ts', 'export const t = "b";\n'),
		'/en/doc/a/b'
	);
});

test('an endpoint a route can fetch is part of what the route renders', () => {
	holds(
		() => {
			page('<p>a, fetching</p>\n');
			put('src/routes/a/+page.ts', "export const load = ({ fetch }) => fetch('/api').then((r) => r.json());\n");
			put('src/routes/api/+server.ts', 'export const GET = () => Response.json({ title: "a" });\n');
		},
		() => put('src/routes/api/+server.ts', 'export const GET = () => Response.json({ title: "b" });\n')
	);
});

test('a brace glob and a css url with no ./ name the files they pull in', () => {
	holds(
		() => {
			page("<script>const m = import.meta.glob('./cards/*.{js,ts}');</script>\n");
			put('src/routes/a/cards/c.ts', 'export {};\n');
		},
		() => put('src/routes/a/cards/c.ts', 'export const c = 1;\n')
	);
	holds(
		() => {
			page("<script>import './s.css';</script>\n");
			put('src/routes/a/s.css', 'p { background: url(tile.svg); }\n');
			put('src/routes/a/tile.svg', '<svg/>\n');
		},
		() => put('src/routes/a/tile.svg', '<svg width="2"/>\n')
	);
});

test('no base in CI: refused until the tree as it stands is judged, at any verdict', () => {
	put('src/routes/a/+page.svelte', '<p>a, nothing judged of it</p>\n');
	const r = check({ CHANGE_BASE: '', CI: 'true' });
	assert.equal(r.status, 1);
	assert.match(r.stderr, /no base to measure the change from.*pnpm layout-gate \/ \/settings/);
	assert.equal(judge({ '/': 'fix' }).status, 0);
	assert.equal(check({ CHANGE_BASE: '', CI: 'true' }).status, 0);
	assert.equal(judge({ '/a': 'ship' }).status, 0);
	base = commit('judged, no base');
});

test('a factory update lands on a fix judgement, and is refused when a ship route turns fix', () => {
	// The base's record: /settings ships, / is the design backlog's, /a ships on its own tree.
	assert.equal(judge({ '/settings': 'ship', '/': 'fix' }).status, 0);
	base = commit('the record before the update');
	answers('v2');
	put('src/lib/x.ts', 'export const x = 3;\n');
	let r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/, \/settings show this factory update.*pnpm layout-gate \/ \/settings/);
	assert.equal(judge({ '/': 'fix', '/settings': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	// A route never judged before, at fix, holds nothing either.
	assert.equal(judge({ '/new': 'fix' }).status, 0);
	assert.equal(check().status, 0);
	assert.equal(judge({ '/settings': 'fix' }).status, 0);
	r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/settings judges fix after this factory update and judged ship before it/);
	// The same tree as an app's own change (the _commit unmoved): a standing fix (/, fix in the
	// base's record, whatever judged either) holds nothing; a fall from ship holds it.
	answers('v1');
	assert.equal(judge({ '/settings': 'ship' }).status, 0);
	assert.equal(check().status, 0);
	assert.equal(judge({ '/settings': 'fix' }).status, 0);
	r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/settings judges fix on this tree/);
	assert.equal(judge({ '/settings': 'ship', '/': 'fix' }, 'p1', 'j2').status, 0);
	assert.equal(check().status, 0);
	// A standing fix re-judged on a new rubric is still the backlog's.
	assert.equal(judge({ '/settings': 'ship', '/': 'fix' }, 'p2').status, 0);
	assert.equal(check().status, 0);
	assert.equal(judge({ '/settings': 'ship', '/': 'fix' }).status, 0);
	answers('v2');
	assert.equal(check().status, 0);
	// A factory page the update changed is judged with the shell's routes.
	put('src/routes/(protected)/settings/members/+page.svelte', '<p>members</p>\n');
	assert.equal(judge({ '/': 'fix', '/settings': 'ship' }).status, 0);
	r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/settings\/members shows this factory update/);
	assert.equal(judge({ '/settings/members': 'fix' }).status, 0);
	assert.equal(check().status, 0);
	base = commit('update to v2, judged');
});

test('a route at fix in the base with no judge (failures only) stands; one that shipped does not', () => {
	assert.equal(judge({ '/settings': 'ship', '/': 'fix' }).status, 0);
	const file = path.join(fe, RECORD);
	const record = JSON.parse(readFileSync(file, 'utf8'));
	delete record.routes['/'].judge;
	delete record.routes['/'].prompt;
	record.routes['/'].failures = ['1280 px: console error'];
	writeFileSync(file, JSON.stringify(record));
	base = commit('the base records / at fix from failures alone');
	put('src/lib/x.ts', 'export const x = 7;\n');
	assert.equal(judge({ '/settings': 'ship', '/': 'fix' }).status, 0);
	assert.equal(check().status, 0);
	assert.equal(judge({ '/settings': 'fix', '/': 'fix' }).status, 0);
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/settings judges fix on this tree/);
	assert.doesNotMatch(r.stderr, /\/, /);
	assert.equal(judge({ '/settings': 'ship' }).status, 0);
	base = commit('landed');
});

test("a CI leg's one-commit checkout fetches the base and its record", () => {
	const was = base;
	put('src/lib/x.ts', 'export const x = 4;\n');
	assert.equal(judge({ '/': 'fix', '/settings': 'ship' }).status, 0);
	answers('v3');
	const head = commit('update to v3, judged');
	const clone = path.join(repo, 'clone');
	assert.equal(
		spawnSync('git', ['clone', '-q', '--depth=1', `file://${repo}`, clone]).status,
		0
	);
	const inClone = (...args) =>
		spawnSync(args[0], args.slice(1), {
			cwd: path.join(clone, 'frontend'),
			encoding: 'utf8',
			env: { ...process.env, ...NO_STORE, CHANGE_BASE: was, CI: 'true' }
		});
	assert.notEqual(inClone('git', 'cat-file', '-e', `${was}^{commit}`).status, 0);
	assert.equal(inClone('node', 'scripts/check-layout-gate.mjs').status, 0);
	// The base's record, read from the fetched base, holds /settings at ship.
	const file = path.join(clone, 'frontend', RECORD);
	const record = JSON.parse(readFileSync(file, 'utf8'));
	record.routes['/settings'].verdict = 'fix';
	writeFileSync(file, JSON.stringify(record));
	const r = inClone('node', 'scripts/check-layout-gate.mjs');
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/settings judges fix after this factory update/);
	rmSync(file);
	assert.equal(inClone('node', 'scripts/check-layout-gate.mjs').status, 1);
	rmSync(clone, { recursive: true, force: true });
	base = head;
});

test('a factory update compares verdicts on one prompt: a stricter judge is no regression', () => {
	// The base's record judged /settings ship on prompt p1.
	answers('v4');
	put('src/lib/x.ts', 'export const x = 5;\n');
	assert.equal(judge({ '/': 'fix', '/settings': 'fix' }, 'p2').status, 0);
	assert.equal(check().status, 0);
	assert.equal(judge({ '/settings': 'fix' }).status, 0);
	assert.match(
		check().stderr,
		/\/settings judges fix after this factory update and judged ship before it, on the same prompt/
	);
	// A base judged before the record carried its prompt counts as never judged.
	answers('v3');
	assert.equal(judge({ '/': 'fix', '/settings': 'ship' }, null).status, 0);
	base = commit('the record before the update, with no prompt');
	answers('v4');
	put('src/lib/x.ts', 'export const x = 6;\n');
	assert.equal(judge({ '/': 'fix', '/settings': 'fix' }).status, 0);
	assert.equal(check().status, 0);
	base = commit('update to v4, judged');
});

test('a factory update holds a fall only when the same judge judged both', () => {
	answers('v5');
	assert.equal(judge({ '/': 'ship', '/settings': 'ship' }, 'p1', 'j1').status, 0);
	base = commit('the record before the update, judged by j1');
	answers('v6');
	put('src/lib/x.ts', 'export const x = 7;\n');
	assert.equal(judge({ '/': 'ship', '/settings': 'fix' }, 'p1', 'j1').status, 0);
	assert.match(check().stderr, /\/settings judges fix after this factory update and judged ship before it, on the same prompt and judge/);
	// Another judge on the same prompt: a stricter judge is not a regression the update caused.
	assert.equal(judge({ '/': 'ship', '/settings': 'fix' }, 'p1', 'j2').status, 0);
	assert.equal(check().status, 0);
	// A before entry with no judge recorded counts as another judge.
	answers('v7');
	assert.equal(judge({ '/': 'ship', '/settings': 'ship' }, 'p1', null).status, 0);
	base = commit('the record before the update, no judge recorded');
	answers('v8');
	put('src/lib/x.ts', 'export const x = 8;\n');
	assert.equal(judge({ '/': 'ship', '/settings': 'fix' }, 'p1', 'j1').status, 0);
	assert.equal(check().status, 0);
	base = commit('update to v8, judged');
});

// `pnpm layout-gate` with Playwright stood in by a script that writes the report a run would.
const gate = (report, status) => {
	const bin = path.join(repo, 'bin');
	mkdirSync(bin, { recursive: true });
	writeFileSync(
		path.join(bin, 'playwright'),
		`#!/bin/sh\nmkdir -p test-results/layout-gate\necho '${JSON.stringify(report)}' > test-results/layout-gate/report.json\nexit ${status}\n`,
		{ mode: 0o755 }
	);
	return sh('node', ['scripts/layout-gate.mjs', '/a', '/b'], {
		PATH: `${bin}:${process.env.PATH}`
	});
};
const run = (a, b, more = {}) => ({
	judging: true,
	done: true,
	model: 'google/neon',
	viewports: ['1920x1080', '390x844'],
	routes: [
		{
			path: '/a',
			verdict: a.includes('fix') ? 'broken' : 'pass',
			prompt: 'p7',
			failures: [],
			samples: a.map((verdict, i) => ({ verdict, call: `c${i + 1}` }))
		},
		{ path: '/b', verdict: 'broken', prompt: 'p7', failures: b, samples: [] }
	],
	...more
});
const recorded = () => JSON.parse(readFileSync(path.join(fe, RECORD), 'utf8')).routes;

test('a finished judged run records every route, fix and measured faults included', () => {
	put('src/routes/a/+page.svelte', '<p>a, redrawn by the gate test</p>\n');
	const kept = recorded()['/settings'];
	const r = gate(run(['ship', 'fix', 'fix'], ['390 px: page scrolls sideways (by 12 px)']), 1);
	assert.equal(r.status, 1);
	const routes = recorded();
	assert.equal(routes['/a'].verdict, 'fix');
	assert.equal(routes['/a'].prompt, 'p7');
	assert.deepEqual(routes['/a'].samples, ['ship c1', 'fix c2', 'fix c3']);
	assert.equal(routes['/b'].verdict, 'fix');
	assert.deepEqual(routes['/b'].failures, ['390 px: page scrolls sideways (by 12 px)']);
	assert.deepEqual(routes['/settings'], kept);
	assert.notEqual(routes['/a'].tree, routes['/b'].tree);
	assert.notEqual(routes['/a'].tree, kept.tree);
	assert.match(check().stderr, /\/a judges fix on this tree/);
});

test('a dry run or an unfinished run records nothing; an unjudged route is left, its neighbour recorded', () => {
	put('src/routes/a/+page.svelte', '<p>a, redrawn once more</p>\n');
	const ship = run(['ship', 'ship', 'ship'], []);
	ship.routes.pop();
	assert.equal(gate({ ...ship, judging: false }, 0).status, 0);
	assert.equal(check().status, 1);
	assert.equal(gate({ ...ship, done: false }, 1).status, 1);
	assert.equal(check().status, 1);
	const kept = recorded()['/b'];
	const partial = run(['ship', 'ship', 'ship'], []);
	Object.assign(partial.routes[1], { verdict: 'unjudged', reason: 'quota', failures: [] });
	const r = gate(partial, 1);
	assert.match(r.stderr, /\/b is not judged, so not recorded: quota/);
	assert.equal(recorded()['/a'].verdict, 'ship');
	assert.deepEqual(recorded()['/b'], kept);
	assert.equal(check().status, 0);
});

test('a deleted drawn file is a redraw', () => {
	const was = new Map([
		['src/a.ts', '1'],
		['src/b.ts', '2']
	]);
	assert.match(refusal(new Map([['src/a.ts', '1']]), was, null), /no judgement/);
	assert.equal(refusal(new Map(was), was, null), null);
});

// A runner's store: a verdict kept there by repo and drawn tree, committed nowhere.
const keep = (store, route, verdict, under = 'backed') => {
	assert.equal(judge({ [route]: verdict }).status, 0);
	const entry = JSON.parse(readFileSync(path.join(fe, RECORD), 'utf8')).routes[route];
	const dir = path.join(store, 'org/app', under, entry.tree);
	mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(dir, `${encodeURIComponent(route)}.json`), JSON.stringify(entry));
	rmSync(path.join(fe, RECORD));
};
const runner = () => {
	const store = mkdtempSync(path.join(tmpdir(), 'layout-store-'));
	return { store, env: { CI: 'true', GITHUB_REPOSITORY: 'org/app', LAYOUT_GATE_STORE: store } };
};

test('a verdict already kept on the runner stands; one outside `backed` is not counted', () => {
	const { store, env } = runner();
	answers('v1');
	rmSync(path.join(fe, RECORD), { force: true });
	const at = { ...env, CHANGE_BASE: commit('store: the base') };
	put('src/routes/a/+page.svelte', '<p>a, kept on the runner</p>\n');
	keep(store, '/a', 'ship', '.');
	let r = check(at);
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/a changed and .* not judged \(not failing\): run `pnpm layout-gate \/a` on a machine/);
	keep(store, '/a', 'ship');
	r = check(at);
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /layout gate: \/a judges ship/);
	rmSync(store, { recursive: true, force: true });
});

test('a fix the base holds only in the store is backlog for a change that only touches the route', () => {
	const { store, env } = runner();
	answers('v1');
	put('src/routes/a/+page.svelte', "<script>import { x } from '$lib/x';</script>\n");
	rmSync(path.join(fe, RECORD), { force: true });
	const at = { ...env, CHANGE_BASE: commit('store: a imports x') };
	keep(store, '/a', 'fix');
	put('src/lib/x.ts', 'export const x = 9;\n');
	// /a is touched, not redrawn: the record names it, and only the store holds the base's fix.
	assert.equal(judge({ '/a': 'fix' }).status, 0);
	const r = check(at);
	assert.equal(r.status, 0, r.stderr);
	const without = check({ ...at, LAYOUT_GATE_STORE: '/nonexistent/store' });
	assert.equal(without.status, 1);
	assert.match(without.stderr, /\/a judges fix on this tree/);
	rmSync(store, { recursive: true, force: true });
});

test("a branch's own changes leave out what it took from main's tip", () => {
	const was = new Map([['src/a', '1'], ['src/b', '1'], ['src/c', '1']]);
	const now = new Map([['src/a', '2'], ['src/b', '3'], ['src/d', '4']]);
	const tip = new Map([['src/a', '2'], ['src/b', '2'], ['src/d', '4']]);
	const own = ownChanges(now, was, tip);
	// a and d are main's, c's deletion is main's too; only b is the branch's own.
	assert.deepEqual([...own].sort(), [['src/a', '2'], ['src/b', '1'], ['src/d', '4']]);
	assert.equal(own.has('src/c'), false);
	const record = { routes: {} };
	assert.equal(refusal(now, ownChanges(now, was, new Map(now)), record), null);
	assert.notEqual(refusal(now, own, record), null);
});

test('branch mode keys a route by its imports, as main mode does', () => {
	const tree = (a, b) => {
		const src = {
			'src/routes/+page.svelte': "<script>import '$lib/a.js';</script>",
			'src/routes/b/+page.svelte': "<script>import '$lib/b.js';</script>",
			'src/lib/a.js': a,
			'src/lib/b.js': b
		};
		const m = new Map(Object.entries(src));
		m.read = (p) => src[p];
		return m;
	};
	// The branch changed a.js; main's tip (taken into the branch) changed b.js.
	const was = tree('a1', 'b1');
	const now = tree('a2', 'b2');
	const own = ownChanges(now, was, tree('a1', 'b2'));
	assert.equal(routeKey(own, '/b'), routeKey(now, '/b'));
	assert.notEqual(routeKey(own, '/'), routeKey(now, '/'));
	const record = { routes: { '/b': { tree: routeKey(now, '/b') } } };
	assert.equal(refusal(now, own, record)?.includes('/b changed'), false);
});

test("an app's own redraw of a page already at fix is still held", () => {
	answers('v1');
	assert.equal(judge({ '/b': 'fix' }).status, 0);
	base = commit('the record with /b at fix');
	put('src/routes/b/+page.svelte', '<p>b, redrawn and still fix</p>\n');
	assert.equal(judge({ '/b': 'fix' }).status, 0);
	const r = check();
	assert.equal(r.status, 1);
	assert.match(r.stderr, /\/b judges fix on this tree/);
});

test('a pixel match with the Git baseline carries its stale approval to the new tree', () => {
	assert.equal(judge({ '/a': 'ship' }, 'p7', 'j1').status, 0);
	const approval = recorded()['/a'];
	page('<p>a, as it renders on main now</p>\n');
	base = commit('main moved since the last pictures');
	page('<p>a, as it renders on main now</p><!-- pixel-neutral edit -->\n');
	const report = run(['ship', 'ship'], []);
	report.routes.splice(1);
	Object.assign(report.routes[0], {
		reused: 'baseline',
		pictures: 'current pictures',
		samples: []
	});
	assert.equal(gate(report, 0).status, 0);
	assert.deepEqual(recorded()['/a'], {
		...approval,
		tree: recorded()['/a'].tree,
		pictures: 'current pictures',
		baseline: base
	});
	assert.notEqual(recorded()['/a'].tree, approval.tree);
	assert.equal(check().status, 0);
});

test('a baseline-carried verdict passes in a depth-1 clone, which fetches the baseline commit', () => {
	const baseline = recorded()['/a'].baseline;
	put('notes.txt', 'moves CHANGE_BASE past the baseline\n');
	const later = commit('main moves on');
	assert.notEqual(later, baseline);
	const shallow = mkdtempSync(path.join(tmpdir(), 'layout-shallow-'));
	try {
		const c = (...a) => spawnSync('git', a, { cwd: shallow, encoding: 'utf8' });
		assert.equal(c('init', '-q').status, 0);
		assert.equal(c('remote', 'add', 'origin', `file://${repo}`).status, 0);
		assert.equal(c('fetch', '-q', '--depth=1', 'origin', later).status, 0);
		assert.equal(c('checkout', '-q', 'FETCH_HEAD').status, 0);
		assert.notEqual(c('cat-file', '-e', `${baseline}^{commit}`).status, 0);
		const r = spawnSync('node', ['scripts/check-layout-gate.mjs'], {
			cwd: path.join(shallow, 'frontend'),
			encoding: 'utf8',
			env: { ...process.env, ...NO_STORE, CHANGE_BASE: later, CI: 'true' }
		});
		assert.equal(r.status, 0, r.stderr);
		assert.equal(c('cat-file', '-e', `${baseline}^{commit}`).status, 0);
	} finally {
		rmSync(shallow, { recursive: true, force: true });
	}
	base = later;
});

test('a baseline match is refused when the baseline commit already carries the unjudged redraw or differs from CHANGE_BASE', () => {
	assert.equal(judge({ '/a': 'ship' }, 'p7', 'j1').status, 0);
	const mainBase = commit('approved main');
	// A branch commit redraws /a without judging it, so HEAD still carries main's record.
	page('<p>a, redrawn with new pixels</p>\n');
	const branchCommit = commit('unjudged redraw on branch');
	base = branchCommit;

	const report = run(['ship', 'ship'], []);
	report.routes.splice(1);
	Object.assign(report.routes[0], {
		reused: 'baseline',
		pictures: 'new pictures',
		samples: []
	});
	// Comparing the unjudged branch commit against itself (tree === baseTree !== approval.tree) is refused.
	const self = gate(report, 0);
	assert.match(self.stderr, /cannot reuse baseline approval for \/a/);
	assert.notEqual(recorded()['/a'].tree, routeKey(new Map([['src/routes/a/+page.svelte', '']]), '/a'));

	// Even with a further edit over the unjudged branch commit, check-layout-gate against mainBase refuses it.
	page('<p>a, redrawn with new pixels</p><!-- follow-up -->\n');
	assert.equal(gate(report, 0).status, 0);
	assert.equal(recorded()['/a'].baseline, branchCommit);
	const againstMain = check({ CHANGE_BASE: mainBase, CI: 'true' });
	assert.equal(againstMain.status, 1);
	assert.match(againstMain.stderr, /\/a changed/);
	// And with no CHANGE_BASE in CI, a baseline-carried record does not count as a fresh judgement.
	const onlyA = new Map([['src/routes/a/+page.svelte', '1']]);
	assert.match(
		unmeasured(onlyA, {
			routes: { '/a': { tree: routeKey(onlyA, '/a'), baseline: branchCommit } }
		}),
		/no base to measure/
	);
	base = mainBase;
});

test('re-review retains the original blocking findings across unsuccessful attempts and refuses unchanged pictures', () => {
	const first = { severity: 'major', width: 390, what: 'Heading is clipped' };
	const second = { severity: 'major', width: 1920, what: 'Tile blends into the background' };
	const report = run(['fix', 'fix', 'ship'], []);
	report.routes.splice(1);
	const route = report.routes[0];
	route.pictures = 'broken-pictures';
	route.samples[0].findings = [first, second];
	route.samples[1].findings = [second];
	assert.equal(gate(report, 1).status, 1);
	assert.deepEqual(recorded()['/a'].findings, [first, second]);
	assert.match(recorded()['/a'].reviewBase, /^[0-9a-f]{40}$/);

	route.review = [first, second];
	route.samples[0].findings = [second];
	assert.equal(gate(report, 1).status, 1);
	assert.deepEqual(recorded()['/a'].findings, [first, second]);

	// A re-review on the exact same pictures that failed keeps the route at fix with its original findings.
	route.verdict = 'pass';
	route.samples = [{ verdict: 'ship' }, { verdict: 'ship' }];
	assert.equal(gate(report, 0).status, 0);
	assert.equal(recorded()['/a'].verdict, 'fix');
	assert.deepEqual(recorded()['/a'].findings, [first, second]);

	// A run that asked nobody about the same pictures keeps the entry whole, on the new tree.
	const whole = recorded()['/a'];
	Object.assign(route, { verdict: 'broken', samples: [], prompt: 'p8' });
	assert.equal(gate(report, 1).status, 1);
	assert.deepEqual(recorded()['/a'], whole);
	Object.assign(route, { verdict: 'pass', samples: [{ verdict: 'ship' }, { verdict: 'ship' }] });
	delete route.review;

	// Once the rendered pictures change and the samples ship, the route ships.
	route.pictures = 'fixed-pictures';
	assert.equal(gate(report, 0).status, 0);
	assert.equal(recorded()['/a'].verdict, 'ship');
	assert.equal(recorded()['/a'].findings, undefined);
});

test('a route recorded as redirecting stands, and --prune drops a route no page matches', () => {
	put('src/routes/a/+page.svelte', '<p>a, redrawn again</p>\n');
	assert.equal(judge({ '/a': 'redirect', '/gone': 'fix' }).status, 0);
	assert.equal(check().status, 0);
	const r = sh('node', ['scripts/layout-gate.mjs', '--prune']);
	assert.match(r.stdout, /pruned \/gone\./);
	const routes = JSON.parse(readFileSync(path.join(fe, RECORD), 'utf8')).routes;
	assert.ok(routes['/a'] && !routes['/gone']);
});

test('a fix verdict\'s findings are printed for the log, a ship\'s are not', () => {
	const f = { severity: 'major', criterion: 'width', width: 1728, where: 'table', what: 'Stranded.', fix: 'Widen it.' };
	const lines = findingLines({
		routes: [
			{ path: '/a', verdict: 'broken', samples: [{ verdict: 'fix', findings: [f] }, { verdict: 'fix', findings: [f] }] },
			{ path: '/b', verdict: 'pass', samples: [{ verdict: 'ship', findings: [] }] },
			{ path: '/c', verdict: 'broken', samples: [], failures: ['390 px: blank'] }
		]
	});
	assert.deepEqual(lines, [
		'layout-gate: /a: major, width, 1728 px, table: Stranded. Fix: Widen it.',
		'layout-gate: /c: 390 px: blank'
	]);
});

test('a ruling covers the named finding class on the named routes only, and the verdict still prints', () => {
	const major = (criterion) => ({ severity: 'major', criterion, width: 1728, where: 'table', what: 'x', fix: 'y' });
	const ruling = (over = {}) => ({
		ruledBy: 'the director',
		ruledOn: '2026-12-15',
		criterion: 'width',
		routes: ['/a'],
		reason: 'registers run full width',
		...over
	});
	const rule = (...rulings) => put('.layout-gate-rulings.json', JSON.stringify({ rulings }));
	const find = (...findings) => {
		const record = JSON.parse(readFileSync(path.join(fe, RECORD), 'utf8'));
		record.routes['/a'].findings = findings;
		writeFileSync(path.join(fe, RECORD), JSON.stringify(record));
	};
	answers('v1');
	put('src/routes/a/+page.svelte', '<p>a, ruled</p>\n');
	assert.equal(judge({ '/a': 'fix' }).status, 0);

	// no ruling file: refused as before
	find(major('width'));
	assert.equal(check().status, 1);
	// a width finding on a route the ruling names lands, and prints marked as ruled
	rule(ruling());
	const ok = check({ CHANGE_BASE: base, CI: 'true', GITHUB_REPOSITORY: 'o/r' });
	assert.equal(ok.status, 0, ok.stderr);
	assert.match(ok.stdout, /\/a judges fix; width at 1728px: x \(ruled: width, the director on 2026-12-15\)/);
	// a finding of another class on the same route still refuses
	find(major('width'), major('hierarchy'));
	assert.equal(check().status, 1);
	// a minor finding never needed ruling
	find(major('width'), { ...major('hierarchy'), severity: 'minor' });
	assert.equal(check().status, 0);
	// a ruling that does not name the route covers nothing
	rule(ruling({ routes: ['/b'] }));
	assert.equal(check().status, 1);
	// a fix with no findings recorded is not covered
	rule(ruling());
	find();
	assert.equal(check().status, 1);
	// a recorded failure (an HTTP 500, a sideways scroll) is never ruled, whatever the findings
	find(major('width'));
	assert.equal(check().status, 0);
	const failing = JSON.parse(readFileSync(path.join(fe, RECORD), 'utf8'));
	failing.routes['/a'].failures = ['1280 px: server error (HTTP 500)'];
	writeFileSync(path.join(fe, RECORD), JSON.stringify(failing));
	const failed = check();
	assert.equal(failed.status, 1);
	assert.match(failed.stderr, /\/a judges fix on this tree/);
	delete failing.routes['/a'].failures;
	writeFileSync(path.join(fe, RECORD), JSON.stringify(failing));
	// a malformed ruling refuses the change, saying why
	find(major('width'));
	rule(ruling({ ruledOn: '15/12/2026' }));
	const bad = check();
	assert.equal(bad.status, 1);
	assert.match(bad.stderr, /ruling 1: ruledOn is a YYYY-MM-DD date/);
});

test('a factory update owes the shell and the pages it changed, never every stale recorded route', () => {
	const was = new Map([['src/routes/a/+page.svelte', '1'], ['src/routes/b/+page.svelte', '1']]);
	const now = new Map([['src/routes/a/+page.svelte', '1'], ['src/routes/b/+page.svelte', '2']]);
	const record = { routes: { '/a': { tree: 'stale', verdict: 'ship' } } };
	assert.deepEqual(owed(now, was, record, true).need, ['/', '/b', '/settings']);
});

test("a ship by an earlier judge is carried on a reused run with its judge and prompt", () => {
	answers('v1');
	put('src/routes/a/+page.svelte', '<p>a, reused</p>\n');
	assert.equal(judge({ '/a': 'ship' }, 'old', 'earlier').status, 0);
	const file = path.join(fe, RECORD);
	const record = JSON.parse(readFileSync(file, 'utf8'));
	record.routes['/a'].pictures = 'same';
	writeFileSync(file, JSON.stringify(record));
	const report = run([], []);
	report.routes.splice(1);
	Object.assign(report.routes[0], { reused: 'record', pictures: 'same', prompt: 'new' });
	assert.equal(gate(report, 0).status, 0);
	assert.equal(recorded()['/a'].judge, 'earlier');
	assert.equal(recorded()['/a'].prompt, 'old');
});

test('a factory update owes a recorded route of a changed [param] page', () => {
	const page = 'src/routes/chat/[persona]/+page.svelte';
	const now = new Map([[page, '2']]);
	now.read = () => '';
	const record = { routes: { '/chat/x': { tree: 'stale', verdict: 'ship' } } };
	assert.ok(owed(now, new Map([[page, '1']]), record, true).need.includes('/chat/x'));
});

test('a standing fix the change did not redraw needs no judgement on this tree', () => {
	const now = new Map([['src/routes/a/+page.svelte', '1'], ['src/lib/x.ts', '2']]);
	const was = new Map([['src/routes/a/+page.svelte', '1'], ['src/lib/x.ts', '1']]);
	now.read = was.read = (p) => (p.endsWith('.svelte') ? "import '$lib/x';" : '');
	const record = { routes: { '/a': { tree: 'stale', verdict: 'fix' } } };
	assert.equal(refusal(now, was, record, { before: record }), null);
});
