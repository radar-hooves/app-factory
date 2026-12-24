// The template's layout rule is design-core's, byte for byte. Skipped where the skill link
// dangles (an app's or the factory's CI checkout has no master beside it).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SKILL = path.join(ROOT, '.claude/skills/design-core/references/layout.md');
const COPY = path.join(ROOT, 'template/frontend/tests/layout/layout-rule.txt');

test('the shipped layout rule equals design-core', { skip: !existsSync(SKILL) }, () => {
	assert.equal(readFileSync(COPY, 'utf8'), readFileSync(SKILL, 'utf8'));
});

test('the layout gate reads the shipped rule', () => {
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	assert.match(spec, /resolve\('tests\/layout\/layout-rule\.txt'\)/);
	assert.ok(existsSync(COPY));
});

test('the layout gate opens no page before the backend declares itself local', () => {
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	for (const [name, open] of [
		['visit', 'page.goto('],
		['reachShell', 'page.reload(']
	]) {
		assert.equal(spec.split(open).length - 1, 1, `one ${open} in the spec`);
		const body = spec.slice(spec.indexOf(`async function ${name}(`));
		const fn = body.slice(0, body.indexOf('\n}\n'));
		const guard = fn.indexOf('await assertLocal(');
		assert.ok(guard >= 0 && guard < fn.indexOf(open), `${name} asserts before ${open}`);
	}
});

test('home is judged for its shell like every route: only a declared bare route is exempt', () => {
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	const reach = spec.slice(spec.indexOf('async function reachShell('));
	assert.match(reach.slice(0, reach.indexOf('\n}\n')), /if \(BARE\.has\(route\)\) return;/);
	assert.doesNotMatch(spec, /path !== '\/' && !BARE/);
});

// The spec is Playwright's, so its pure `deterministic` is lifted out of the source and run.
async function deterministic() {
	const { stripTypeScriptTypes } = await import('node:module');
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	const body = spec.slice(spec.indexOf('function deterministic('));
	const fn = body.slice(0, body.indexOf('\n}\n') + 3);
	return new Function(`${stripTypeScriptTypes(fn)}; return deterministic;`)();
}

const redirects = (out) => out.filter((m) => m.includes('redirected to'));

const shot = (landed) => ({
	width: 411,
	landedOrigin: 'http://app',
	landedPath: landed.split('?')[0],
	landed,
	shell: true,
	status: 200
});

test('a route naming a fragment is judged against its pathname', async () => {
	const d = await deterministic();
	assert.deepEqual(redirects(d('/projects/1/budgets/1#hours', 'http://app', [shot('/projects/1/budgets/1')])), []);
	assert.deepEqual(redirects(d('/library#top', 'http://app', [shot('/library/x')])), []);
});

test('a route with no fragment is judged as before', async () => {
	const d = await deterministic();
	assert.deepEqual(redirects(d('/library', 'http://app', [shot('/library')])), []);
	assert.match(redirects(d('/library', 'http://app', [shot('/login')]))[0], /redirected to \/login/);
	assert.match(redirects(d('/library#top', 'http://app', [shot('/login')]))[0], /redirected to \/login/);
});

test('a route with a query is judged on its pathname and its parameters', async () => {
	const d = await deterministic();
	const route = '/spending/budget?view=review';
	assert.deepEqual(redirects(d(route, 'http://app', [shot('/spending/budget?view=review')])), []);
	assert.deepEqual(redirects(d(`${route}#top`, 'http://app', [shot('/spending/budget?view=review&x=1')])), []);
	assert.match(redirects(d(route, 'http://app', [shot('/spending/budget')]))[0], /redirected to \/spending\/budget$/);
	assert.match(redirects(d(route, 'http://app', [shot('/spending/budget?view=list')]))[0], /view=list/);
	assert.match(redirects(d(route, 'http://app', [shot('/login?view=review')]))[0], /redirected to \/login/);
});

test('a route that lands on another page reports the redirect and nothing of that page', async () => {
	const d = await deterministic();
	const out = d('/pay-bands', 'http://app', [{ ...shot('/people/workers'), layoutFindings: ['capped text in p#note (400 px short of its container)'] }]);
	assert.deepEqual(out, ['411 px: redirected to /people/workers']);
});

test('DOM findings fail the route with the viewport width', async () => {
	const d = await deterministic();
	const out = d('/library', 'http://app', [{ ...shot('/library'), layoutFindings: ['capped text in p#note (400 px short of its container)'] }]);
	assert.ok(out.includes('411 px: capped text in p#note (400 px short of its container)'));
});

test('a route with no page of its own fails; one that draws one does not', async () => {
	const d = await deterministic();
	const out = d('/library', 'http://app', [{ ...shot('/library'), missing: 'the page is blank' }]);
	assert.ok(out.includes('411 px: the page is blank'));
	const drawn = d('/library', 'http://app', [{ ...shot('/library'), missing: null }]);
	assert.ok(!drawn.some((m) => m.includes('page is blank')));
});

// `missingPage` runs in the browser: lifted out of the spec and run over a stand-in document.
async function missingPage(content, alert = null) {
	const { stripTypeScriptTypes } = await import('node:module');
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	const body = spec.slice(spec.indexOf('function missingPage('));
	const fn = body.slice(0, body.indexOf('\n}\n') + 3);
	const document = {
		querySelector: (selector) => (selector === '.ds-page' ? content : null),
		querySelectorAll: () => (alert ? [alert] : [])
	};
	return new Function('document', `${stripTypeScriptTypes(fn)}; return missingPage();`)(document);
}

const element = ({ text = '', box = true, media = [], inside = [], shadowRoot = null } = {}) => ({
	innerText: text,
	shadowRoot,
	getClientRects: () => (box ? [1] : []),
	querySelectorAll: (selector) => (selector === '*' ? inside : media)
});

test('a page of one kit error is not the page; an error beside other content is', async () => {
	const alert = element({ text: 'Could not load\nTry again' });
	assert.equal(
		await missingPage(element({ text: 'Could not load\nTry again' }), alert),
		'the page shows only an error (Could not load Try again)'
	);
	assert.equal(await missingPage(element({ text: 'Library\nCould not load\nTry again' }), alert), null);
});

test('a page that draws nothing is blank; text, a visible control or a custom element is content', async () => {
	assert.equal(await missingPage(element()), 'the page is blank');
	// An element nothing defines, and a picture CSS has hidden, draw nothing.
	assert.equal(await missingPage(element({ inside: [element()], media: [element({ box: false })] })), 'the page is blank');
	assert.equal(await missingPage(element({ text: 'Twelve books' })), null);
	assert.equal(await missingPage(element({ media: [element()] })), null);
	assert.equal(await missingPage(element({ inside: [element({ shadowRoot: {} })] })), null);
	// Other content beside another app's undefined element.
	assert.equal(await missingPage(element({ text: 'Recent', inside: [element()] })), null);
});

// The judge's own pure parts, lifted out of the spec by name.
async function lift(names, deps = {}) {
	const { stripTypeScriptTypes } = await import('node:module');
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	const source = names.map((name) => {
		const constant = new RegExp(`^const ${name} =[\\s\\S]*?;$`, 'm').exec(spec);
		if (constant) return constant[0];
		const start = spec.lastIndexOf('\n', spec.indexOf(`function ${name}(`)) + 1;
		return spec.slice(start, spec.indexOf('\n}\n', start) + 3);
	});
	return new Function(
		...Object.keys(deps),
		`${stripTypeScriptTypes(source.join('\n'))}; return { ${names.join(', ')} };`
	)(...Object.values(deps));
}

const VERDICT = ['SAMPLES', 'settled'];
const ship = { verdict: 'ship', judge: 'google/neon' };
const fix = { verdict: 'fix', judge: 'google/neon' };

test('a route ships when every sample ships, and the first fix settles it', async () => {
	const { SAMPLES, settled } = await lift(VERDICT);
	assert.equal(settled(Array(SAMPLES - 1).fill(ship)), null);
	assert.equal(settled(Array(SAMPLES).fill(ship)), 'ship');
	assert.equal(settled([fix]), 'fix');
	assert.equal(settled([ship, fix]), 'fix');
});

// The ask loop over stub routes: `answers` is what each call in turn gives, a sample or an error.
async function asked(paths, answers) {
	const { askAll } = await lift([...VERDICT, 'askAll']);
	const routes = paths.map((p) => ({ path: p, samples: [], verdict: 'pass' }));
	const calls = [];
	await askAll(
		routes,
		async (r) => {
			calls.push(r.path);
			const next = answers.shift();
			if (next instanceof Error) throw next;
			return next;
		},
		() => {}
	);
	return { routes, calls };
}

test('a route stops being asked once settled; an unusable reply is asked once more, then the next route', async () => {
	const bad = () => new Error('unusable reply');
	const { routes, calls } = await asked(['/a', '/b', '/c', '/d'], [fix, bad(), ship, ship, bad(), bad(), ship, ship]);
	assert.deepEqual(calls, ['/a', '/b', '/b', '/b', '/c', '/c', '/d', '/d']);
	assert.deepEqual(routes.map((r) => r.verdict), ['broken', 'pass', 'unjudged', 'pass']);
	assert.equal(routes[2].reason, 'unusable reply');
});

test('a second timeout in a row asks nobody else', async () => {
	const late = () => Object.assign(new Error('agy timed out'), { timedOut: true });
	const { routes, calls } = await asked(['/a', '/b'], [late(), late()]);
	assert.deepEqual(calls, ['/a', '/a']);
	assert.deepEqual(routes.map((r) => r.reason), ['agy timed out', 'agy timed out']);
});

test('a failure that will repeat asks nobody else, and no route reads as passed or broken', async () => {
	const { REPEATS } = await lift(['REPEATS']);
	for (const why of ['spawn agy ENOENT', 'EACCES: permission denied', 'Please sign in', 'You are not logged in', 'agy ERROR: 429 quota', 'usage limit reached', 'agy ERROR: authentication failed or timed out'])
		assert.match(why, REPEATS);
	assert.doesNotMatch('agy timed out after 600 s', REPEATS);
	const quota = Object.assign(new Error('agy ERROR: quota exceeded'), { everywhere: true });
	const { routes, calls } = await asked(['/a', '/b'], [quota]);
	assert.deepEqual(calls, ['/a']);
	assert.deepEqual(routes.map((r) => [r.verdict, r.reason]), [
		['unjudged', 'agy ERROR: quota exceeded'],
		['unjudged', 'agy ERROR: quota exceeded']
	]);
});

test('a picture is looked at only when a read of it finished', async () => {
	const { unread } = await lift(['unread'], { basename: path.basename });
	const files = ['/out/a-411.png', '/out/a-1920.png'];
	const read = (file, state) =>
		JSON.stringify({
			event: 'step_update',
			step_update: { state, tool_name: 'read_file', tool_info: { parameters: { Path: file } } }
		});
	assert.deepEqual(unread(files.map((f) => read(f, 'ACTIVE')).join('\n'), files), files);
	const echo = ['user_input', 'agent_response'].map((event) => JSON.stringify({ event, text: files.join(', ') }));
	assert.deepEqual(unread(echo.join('\n'), files), files);
	assert.deepEqual(unread(['not json', ...files.map((f) => read(f, 'DONE'))].join('\n'), files), []);
});

test('a reply that says ship and lists a major fault is unusable', async () => {
	const { parseSample } = await lift(['parseSample']);
	const reply = (severity) => JSON.stringify({ verdict: 'ship', findings: [{ severity }] });
	assert.throws(() => parseSample(reply('major'), 'c'), /says ship and lists a major fault/);
	assert.equal(parseSample(reply('minor'), 'c').verdict, 'ship');
});

test("a recorded ship of the same pictures is reused whatever judge or prompt gave it", async () => {
	const kept = { routes: { '/a': { verdict: 'ship', pictures: 'same', prompt: 'old', judge: 'old' } } };
	let asked;
	const { judge } = await lift(['judge'], {
		existsSync: () => true,
		readFileSync: () => JSON.stringify(kept),
		RECORD: 'record',
		askAgy: null,
		askAll: async (routes) => (asked = routes.map((r) => r.path))
	});
	const route = (p, pictures) => ({ path: p, pictures, prompt: 'new', failures: [], reused: false, verdict: 'pass' });
	const results = [route('/a', 'same'), route('/b', 'same')];
	await judge(null, 'http://app', results, () => {});
	assert.equal(results[0].reused, 'record');
	assert.deepEqual(asked, ['/b']);
});

test('a recorded fix of the same pictures stands whatever judge or prompt gave it', async () => {
	const findings = [{ severity: 'major' }];
	const fixed = { verdict: 'fix', pictures: 'same', prompt: 'old', judge: 'old', findings };
	const kept = { routes: { '/a': fixed, '/b': { ...fixed, failures: ['x'] } } };
	let asked;
	const { judge } = await lift(['judge'], {
		existsSync: () => true,
		readFileSync: () => JSON.stringify(kept),
		RECORD: 'record',
		askAgy: null,
		askAll: async (routes) => (asked = routes.map((r) => r.path))
	});
	const route = (p) => ({ path: p, pictures: 'same', prompt: 'new', failures: [], reused: false, verdict: 'pass' });
	const results = [route('/a'), route('/b')];
	await judge(null, 'http://app', results, () => {});
	assert.deepEqual([results[0].verdict, results[0].review], ['broken', findings]);
	assert.deepEqual(asked, ['/b']);
});

test('no two routes share picture files', async () => {
	const { createHash } = await import('node:crypto');
	const { slug } = await lift(['slug'], { createHash });
	assert.notEqual(slug('/'), slug('/home'));
	assert.notEqual(slug('/a/b'), slug('/a_b'));
});

test('a reply with no findings list or an unknown severity is unusable', async () => {
	const { parseSample } = await lift(['parseSample']);
	for (const findings of [undefined, {}, [{ severity: 'Major' }], [null]])
		assert.throws(() => parseSample(JSON.stringify({ verdict: 'ship', findings }), 'c'), /findings|neither/);
});

test('no path to another lab is left in the gate', () => {
	for (const file of ['tests/layout/layout-gate.spec.ts', 'scripts/layout-gate.mjs', 'scripts/check-layout-gate.mjs']) {
		const text = readFileSync(path.join(ROOT, 'template/frontend', file), 'utf8');
		assert.doesNotMatch(text, /gpt|openai|litellm|asksol|\bsol\b/i, file);
	}
});
