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

// The judge's retry, lifted from the spec: a busy route is asked again before the fallback.
async function retryHelpers() {
	const { stripTypeScriptTypes } = await import('node:module');
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	const body = spec.slice(spec.indexOf('class Unavailable'), spec.indexOf('/** A sample that cannot change'));
	return new Function(`${stripTypeScriptTypes(body)}; return { Unavailable, retried };`)();
}

test('a 429 from the judge is asked again and its sample is kept', async () => {
	const { Unavailable, retried } = await retryHelpers();
	const waits = [];
	let calls = 0;
	const got = await retried(
		async () => {
			if (++calls === 1) {
				const busy = new Unavailable('HTTP 429');
				busy.retry = true;
				busy.retryAfterMs = 4000;
				throw busy;
			}
			return 'sol sample';
		},
		async (ms) => void waits.push(ms)
	);
	assert.equal(got, 'sol sample');
	assert.equal(calls, 2);
	assert.ok(waits.length === 1 && waits[0] >= 2000 && waits[0] <= 6000, 'Retry-After, jittered');
});

test('a judge that stays busy is unavailable after its retries; a 4xx or a verdict error is never asked again', async () => {
	const { Unavailable, retried } = await retryHelpers();
	let calls = 0;
	await assert.rejects(
		retried(async () => {
			calls++;
			const busy = new Unavailable('HTTP 503');
			busy.retry = true;
			throw busy;
		}, async () => {}),
		Unavailable
	);
	assert.equal(calls, 4);
	for (const error of [new Unavailable('HTTP 400'), new Error('unparseable verdict')]) {
		calls = 0;
		await assert.rejects(retried(async () => { calls++; throw error; }, async () => {}), error.constructor);
		assert.equal(calls, 1);
	}
});
