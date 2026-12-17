// Which routes a change names for the layout gate, and when it refuses to guess.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { bareRoutes, renders, routesFromChanges } from '../../template/frontend/scripts/layout-gate.mjs';

const SCRIPT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	'../../template/frontend/scripts/layout-gate.mjs'
);

test('page files name their routes; groups vanish; root is /', () => {
	const r = routesFromChanges([
		'src/routes/+page.svelte',
		'src/routes/(app)/library/+page.svelte',
		'src/routes/(app)/library/+page.ts',
		'src/routes/settings/+page.svelte'
	]);
	assert.deepEqual(r.routes, ['/', '/library', '/settings']);
	assert.deepEqual(r.shared, []);
});

test('a page in a (bare) group is a shell-less route; params are not named', () => {
	assert.deepEqual(
		bareRoutes([
			'src/routes/(app)/library/+page.svelte',
			'src/routes/records/(bare)/workshop/+page.svelte',
			'src/routes/(bare)/print/[id]/+page.svelte'
		]),
		['/records/workshop']
	);
});

test('shared files and layouts name no route', () => {
	const r = routesFromChanges([
		'src/lib/app-frame.svelte',
		'src/routes/+layout.svelte',
		'src/app.css'
	]);
	assert.deepEqual(r.routes, []);
	assert.equal(r.shared.length, 3);
});

test('a [param] route is unresolved; tests and non-src files are ignored', () => {
	const r = routesFromChanges([
		'src/routes/book/[id]/+page.svelte',
		'src/lib/x.test.ts',
		'package.json'
	]);
	assert.deepEqual(r.routes, []);
	assert.equal(r.unresolved.length, 1);
	assert.deepEqual(r.shared, []);
});

test('named routes and --list gate exactly those, running nothing', () => {
	const r = spawnSync('node', [SCRIPT, '/a', '/b', '--list'], { encoding: 'utf8' });
	assert.equal(r.status, 0);
	assert.match(r.stdout, /layout-gate: \/a, \/b/);
});

test('an argument that is not a route is refused', () => {
	const r = spawnSync('node', [SCRIPT, 'library', '--list'], { encoding: 'utf8' });
	assert.equal(r.status, 2);
});

test('a route naming a query or fragment renders the files of its pathname', () => {
	const files = new Map([['src/routes/(app)/spending/budget/+page.svelte', 'a']]);
	const page = [...renders(files, '/spending/budget')];
	assert.ok(page.length > 0);
	assert.deepEqual([...renders(files, '/spending/budget?view=review#top')], page);
});

const aliasApp = (config) => {
	const files = new Map([
		['vite.config.ts', 'c'],
		['src/routes/a/+page.svelte', 'a'],
		['src/routes/b/+page.svelte', 'b'],
		['src/api/a.ts', 'x'],
		['src/api/b.ts', 'x'],
		['src/components/A.svelte', 'x'],
		['src/stores/a.ts', 'x']
	]);
	const src = {
		'vite.config.ts': config,
		'src/routes/a/+page.svelte':
			"<script>import A from '$components/A.svelte'; import { s } from '$stores/a'; import { a } from '$api/a';</script>",
		'src/routes/b/+page.svelte': "<script>import { b } from '$api/b';</script>"
	};
	files.read = (p) => src[p] ?? '';
	return files;
};
const CONFIG = `sveltekit({ kit: { alias: {
	$components: 'src/components',
	$stores: 'src/stores',
	$api: 'src/api'
} } })`;

test('declared kit aliases key a route on the files it reaches, not the whole tree', () => {
	const got = [...renders(aliasApp(CONFIG), '/a')].sort();
	assert.deepEqual(got, [
		'src/api/a.ts',
		'src/components/A.svelte',
		'src/routes/a/+page.svelte',
		'src/stores/a.ts',
		'vite.config.ts'
	]);
});

test('an undeclared alias is still the whole tree', () => {
	assert.equal(renders(aliasApp('sveltekit({})'), '/a').size, 7);
});
