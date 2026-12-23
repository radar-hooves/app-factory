// The change pipeline's refusal (its pnpm leg runs this in a factory app's frontend): a
// change that redraws src/ lands with the layout gate's judgement of the tree it lands, in
// .layout-gate-record.json, which keeps each route's latest verdict and the tree it judged.
// A route is judged against its own key (routeKey): the files it renders. A change to a
// file no route renders leaves another route's judgement valid; one it renders voids it.
//   An app's own change: every route it redraws, and every judged route whose files it
//     changed, is judged on this tree and ships; a route it did not redraw itself may
//     instead stay at a fix the base's record judged by the same judge, on any prompt
//     (a standing fix); a changed file no judged route renders asks for the
//     routes that show it.
//   A factory update (.copier-answers.yml's _commit moved): SHELL_ROUTES and any factory
//     page it changed are judged on this tree, and no route the base's record judged ship
//     on the same prompt by the same judge now judges fix. A route already at fix, never
//     judged, or judged on another prompt or by another judge (a before with no judge recorded
//     counts as another; a stricter judge is not a regression the update caused) does not hold it.
//   A branch (not main) is measured on what it changed itself: a file whose content is main's
//     own is main's change, and a record main left stale is judged by main's own run.
//   No base (CI with no CHANGE_BASE): the tree as it stands carries a judgement.
// On a runner that holds the judge's key (KEY_FILE; absent, nothing is judged and the rules above
// stand) any change is judged here. A factory update: the shell, the pages it changed, and every
// recorded route whose judgement is stale, whether or not this update redrew them, so an update
// whose judge failed once is asked again at the next. An app's own change: only the routes it owes
// (redrew or touched) that the record does not judge on this tree.
// The verdicts are kept on the runner host, in STORE by repo and drawn tree, never in
// GitHub's storage or the repo: the push after the merge reads the same judgement of the same
// tree instead of asking again, and no job holds a credential that can push.
// A change that redraws nothing is never asked.
// A ruling (RULINGS, a committed file the app's owner reviews like code) records who ruled, when, on
// which finding class (a judge criterion) and on which routes by name. A route judged fix whose every
// major finding is of a class a ruling names for that route is ruled: it no longer refuses the change,
// and its verdict and findings still print, marked as ruled. A major finding of any other class, or a
// route no ruling names, refuses as before.
// A verdict carried from a baseline commit (`baseline` in the record) is fetched when the clone lacks it.
//   CHANGE_BASE  the commit the change is measured from (the pipeline's plan); by hand, the
//                merge-base with origin/main.
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { RECORD, drawnFiles, renders, routeKey, routesFromChanges } from './layout-gate.mjs';

// What a factory update is judged on, whatever it changed: the home and the factory's own
// settings page, both drawn in the shell. Six judge calls an app.
export const SHELL_ROUTES = ['/', '/settings'];
export const RULINGS = '.layout-gate-rulings.json';
const CRITERIA = [
	'legibility',
	'hierarchy',
	'typography',
	'alignment',
	'edges',
	'width',
	'ai-tells',
	'colour-and-icons',
	'craft'
];
const ANSWERS = '../.copier-answers.yml';
const STORE = process.env.LAYOUT_GATE_STORE ?? '/var/lib/github-runner-home/shared/layout-gate';
const KEY_FILE = process.env.LAYOUT_GATE_KEY_FILE ?? '/etc/litellm/layout-gate';
const GATEWAY = process.env.LAYOUT_GATE_URL ?? 'http://172.38.0.8:4000';

// A route that lands on another page stands as recorded; only a judged fix is a failure.
const standing = (r) => r.verdict === 'ship' || r.verdict === 'redirect';
/** The rulings in `text` (RULINGS' content): `{ "rulings": [{ ruledBy, ruledOn: "YYYY-MM-DD", criterion, routes: ["/path"], reason }] }`. Throws on a malformed one. */
export function parseRulings(text) {
	const list = JSON.parse(text)?.rulings;
	if (!Array.isArray(list)) throw new Error(`${RULINGS} holds no "rulings" list`);
	list.forEach((r, i) => {
		const bad = (what) => {
			throw new Error(`${RULINGS} ruling ${i + 1}: ${what}`);
		};
		for (const k of ['ruledBy', 'reason'])
			if (typeof r?.[k] !== 'string' || !r[k].trim()) bad(`${k} is required`);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(r.ruledOn ?? '')) bad('ruledOn is a YYYY-MM-DD date');
		if (!CRITERIA.includes(r.criterion)) bad(`criterion is one of ${CRITERIA.join(', ')}`);
		if (
			!Array.isArray(r.routes) ||
			!r.routes.length ||
			!r.routes.every((p) => typeof p === 'string' && p.startsWith('/'))
		)
			bad('routes names the covered routes, each starting with /');
	});
	return list;
}

/** The rulings that cover every major finding the record holds for a route, or null: not a fix, a
 * measured failure recorded (a ruling is a judge's opinion; a failure is a fact), no findings
 * recorded, a major one of a class no ruling names for the route, or no ruling at all. */
export function ruledBy(route, entry, rulings) {
	if (entry?.verdict !== 'fix' || entry.failures?.length) return null;
	const major = (entry?.findings ?? []).filter((f) => f.severity !== 'minor');
	if (!major.length) return null;
	const covering = major.map((f) =>
		rulings.find((r) => r.criterion === f.criterion && r.routes.includes(route))
	);
	return covering.every(Boolean) ? [...new Set(covering)] : null;
}

const ask = (routes) =>
	`run \`pnpm layout-gate ${routes.join(' ') || '<the routes that show it>'}\` and commit ${RECORD}`;
const list = (routes) => `${routes.join(', ')} ${routes.length > 1 ? 'judge' : 'judges'}`;

/** What a factory update is judged on: the shell, and every factory page it changed. */
export function routesToJudge(now, was, update) {
	const changed = [...now].filter(([p, blob]) => was.get(p) !== blob).map(([p]) => p);
	const { routes } = routesFromChanges(changed);
	return update ? [...new Set([...SHELL_ROUTES, ...routes])].sort() : routes;
}

/** Every route in the record, with the key of the files it renders in `files`. */
const keys = (record, files) =>
	Object.fromEntries(Object.keys(record?.routes ?? {}).map((p) => [p, routeKey(files, p)]));

/** What the change owes: `want`, the shell and the pages it redrew; `need`, what must be judged on
 * this tree: `want` for a factory update, and for an app's own change every judged route whose files it touched too. */
export function owed(now, was, record, update) {
	const want = routesToJudge(now, was, update);
	const touched = Object.keys(record?.routes ?? {}).filter(
		(p) => routeKey(was, p) !== routeKey(now, p)
	);
	return { want, need: [...new Set(update ? want : [...want, ...touched])].sort() };
}

/** Why the change at `now` (path → blob) cannot land over `was`, or null when it can.
 * `before` is the base's record; `update` says the factory's _commit moved. */
export function refusal(now, was, record, { update = false, before = null, rulings = [] } = {}) {
	const changed = [...now].filter(([p, blob]) => was.get(p) !== blob).map(([p]) => p);
	if (!changed.length && now.size === was.size) return null;
	const { want, need } = owed(now, was, record, update);
	if (!record) return `src/ is redrawn and no judgement of it is committed: ${ask(want)}.`;
	const at = keys(record, now);
	const key = (p) => at[p] ?? routeKey(now, p);
	const baselines = new Map();
	const baselineTree = (commit, route) => {
		if (!/^[0-9a-f]{40}$/.test(String(commit ?? ''))) return null;
		if (!baselines.has(commit)) {
			try {
				baselines.set(commit, drawnFiles(commit));
			} catch {
				baselines.set(commit, null);
			}
		}
		const files = baselines.get(commit);
		return files ? routeKey(files, route) : null;
	};
	const valid = (p) => {
		const r = record.routes?.[p];
		if (r?.tree !== key(p)) return false;
		if (!r.baseline) return true;
		const prev = before?.routes?.[p];
		const wasKey = routeKey(was, p);
		return (
			prev?.verdict === 'ship' &&
			Boolean(prev.prompt) &&
			prev.prompt === r.prompt &&
			prev.judge === r.judge &&
			(prev.tree === wasKey || key(p) !== wasKey) &&
			baselineTree(r.baseline, p) === wasKey
		);
	};
	const judged = Object.keys(record.routes ?? {}).filter(valid);
	if (!update) {
		// A drawn file no judged or asked route renders reaches routes nothing names.
		const drawing = new Set();
		for (const p of [...need, ...judged]) for (const f of renders(now, p)) drawing.add(f);
		const stray = changed.filter((p) => now.has(p) && !drawing.has(p));
		if (stray.length)
			return `${stray.slice(0, 3).join(', ')}${stray.length > 3 ? ', …' : ''} changed and no judged route renders ${stray.length > 1 ? 'them' : 'it'} (${RECORD} judges the routes as they were): ${ask(want)}.`;
	}
	if (!need.length && !judged.length)
		return `${RECORD} judged another tree than this one (src/ changed after it was judged): ${ask(want)}.`;
	const unjudged = need.filter((r) => !valid(r));
	if (unjudged.length)
		return `${unjudged.join(', ')} ${update ? `show${unjudged.length > 1 ? '' : 's'} this factory update` : 'changed'} and ${RECORD} does not judge ${unjudged.length > 1 ? 'them' : 'it'} on this tree: ${ask(unjudged)}.`;
	if (!update) {
		const fix = need.filter((p) => {
			const now = record.routes[p];
			const was = before?.routes?.[p];
			if (standing(now) || ruledBy(p, now, rulings)) return false;
			// A page this change redrew itself ships, whatever it judged before.
			if (want.includes(p)) return true;
			// A route already at fix by the same judge is the backlog's, not this change's, whatever
			// prompt judged it: a new rubric never turns the backlog into this change's blockers.
			return !(was?.verdict === 'fix' && (!was.judge || was.judge === now.judge));
		});
		if (fix.length)
			return `${list(fix)} fix on this tree, and an app's own redraw lands only when every route it shows on ships or already judged fix before it, by the same judge; the record names each sample's call.`;
		return null;
	}
	const fix = judged.filter(
		(p) => !standing(record.routes[p]) && !ruledBy(p, record.routes[p], rulings)
	);
	const fell = fix.filter((p) => {
		const was = before?.routes?.[p];
		const now = record.routes[p];
		return (
			was?.verdict === 'ship' &&
			!!was.prompt &&
			was.prompt === now.prompt &&
			!!was.judge &&
			was.judge === now.judge
		);
	});
	if (fell.length)
		return `${list(fell)} fix after this factory update and judged ship before it, on the same prompt and judge; the update lands when ${fell.length > 1 ? 'they ship' : 'it ships'} again.`;
	return null;
}

/** Why a tree with no base to measure it from cannot land, or null when it is judged. */
export function unmeasured(now, record) {
	if (
		Object.entries(record?.routes ?? {}).some(
			([p, r]) => !r.baseline && r.tree === routeKey(now, p)
		)
	)
		return null;
	return `no base to measure the change from (CHANGE_BASE is empty), and ${RECORD} judges no route on the drawn tree as it stands: ${ask(SHELL_ROUTES)}.`;
}

function git(...args) {
	return spawnSync('git', args, { encoding: 'utf8' });
}

/** `--depth=1` only where the checkout is already shallow: on a full clone it would write a shallow boundary, shared by every worktree. */
function depth() {
	return git('rev-parse', '--is-shallow-repository').stdout.trim() === 'true' ? ['--depth=1'] : [];
}

const factoryCommit = (text) => /^_commit:\s*(\S+)/m.exec(text ?? '')?.[1] ?? null;
const recordAt = (base) => {
	const r = git('show', `${base}:./${RECORD}`);
	return r.status === 0 ? JSON.parse(r.stdout) : null;
};

const keyReadable = () => {
	try {
		accessSync(KEY_FILE, constants.R_OK);
		return true;
	} catch {
		return false;
	}
};
// `backed`: a verdict stored outside it may be of an error page drawn with no backend.
const storeFile = (repo, route, key) =>
	join(STORE, repo, 'backed', key, `${encodeURIComponent(route)}.json`);

/** The record with what this runner host judged of each route's files laid beside it. */
function withStored(record, repo, now, routes) {
	if (!repo) return record;
	const merged = { ...record?.routes };
	for (const p of routes) {
		const key = routeKey(now, p);
		if (merged[p]?.tree === key) continue;
		try {
			merged[p] = JSON.parse(readFileSync(storeFile(repo, p, key), 'utf8'));
		} catch {
			// not kept
		}
	}
	return { ...record, routes: merged };
}

/** Judge `routes` on this runner with the layout gate's own key; keep the verdicts in STORE. */
function judgeHere(routes, repo, now) {
	console.log(`layout gate: judging ${routes.join(', ')} on this runner.`);
	const key = readFileSync(KEY_FILE, 'utf8').trim();
	spawnSync('pnpm', ['layout-gate', ...routes], {
		stdio: 'inherit',
		env: { ...process.env, LITELLM_URL: GATEWAY, LITELLM_VIRTUAL_KEY: key }
	});
	const record = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : null;
	for (const p of routes) {
		const r = record?.routes?.[p];
		if (r?.tree !== routeKey(now, p)) continue;
		try {
			mkdirSync(dirname(storeFile(repo, p, r.tree)), { recursive: true });
			writeFileSync(storeFile(repo, p, r.tree), `${JSON.stringify(r)}\n`);
		} catch (e) {
			console.error(
				`layout gate: the verdicts are not kept (${e.message}); the push will judge again.`
			);
		}
	}
	return record;
}

/** `was` with the files the branch took from main's tip left as they are in `now`. */
export function ownChanges(now, was, tip) {
	const own = new Map(was);
	for (const p of new Set([...now.keys(), ...was.keys()])) {
		if (now.get(p) === was.get(p) || now.get(p) !== tip.get(p)) continue;
		if (now.has(p)) own.set(p, now.get(p));
		else own.delete(p);
	}
	// A key follows imports through `read`: a file is read from where its blob came from.
	own.read = (p) => (own.get(p) === now.get(p) ? now.read(p) : was.read(p));
	return own;
}

function mainTip() {
	if (process.env.CI && process.env.GITHUB_REF === 'refs/heads/main') return null;
	if (git('fetch', '--no-tags', ...depth(), 'origin', 'main').status !== 0) return null;
	return drawnFiles('FETCH_HEAD');
}

function main() {
	const repo = process.env.CI ? process.env.GITHUB_REPOSITORY : '';
	const now = drawnFiles();
	const recorded = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : null;
	const stored = [...SHELL_ROUTES, ...Object.keys(recorded?.routes ?? {})];
	let record = withStored(recorded, repo, now, stored);
	const base =
		process.env.CHANGE_BASE ||
		(process.env.CI ? '' : git('merge-base', 'origin/main', 'HEAD').stdout.trim() || 'HEAD');
	let rulings = [];
	try {
		if (existsSync(RULINGS)) rulings = parseRulings(readFileSync(RULINGS, 'utf8'));
	} catch (e) {
		console.error(`layout gate: ${e.message}`);
		return 1;
	}
	let why;
	if (!base) why = unmeasured(now, record);
	else {
		if (git('cat-file', '-e', `${base}^{commit}`).status !== 0) {
			const f = git('fetch', '--no-tags', ...depth(), 'origin', base);
			if (f.status !== 0) {
				console.error(`layout gate: cannot fetch the base ${base}: ${f.stderr.trim()}`);
				return 1;
			}
		}
		// A verdict carried from a baseline is checked against that commit's files, which a shallow clone lacks.
		for (const r of Object.values(record?.routes ?? {})) {
			const c = String(r.baseline ?? '');
			if (/^[0-9a-f]{40}$/.test(c) && git('cat-file', '-e', `${c}^{commit}`).status !== 0)
				git('fetch', '--no-tags', ...depth(), 'origin', c);
		}
		const was = factoryCommit(git('show', `${base}:${ANSWERS}`).stdout);
		const update =
			was !== (existsSync(ANSWERS) ? factoryCommit(readFileSync(ANSWERS, 'utf8')) : null);
		const tip = mainTip();
		const baseFiles = drawnFiles(base);
		const was_ = tip ? ownChanges(now, baseFiles, tip) : baseFiles;
		// Verdicts judged on a runner are never committed: the base's own are read from the store.
		const committed = recordAt(base);
		const before = withStored(committed, repo, baseFiles, [
			...new Set([
				...Object.keys(committed?.routes ?? {}),
				...Object.keys(record?.routes ?? {}),
				...SHELL_ROUTES
			])
		]);
		const unjudged = (r) => record?.routes?.[r]?.tree !== routeKey(now, r);
		// An update judges every stale recorded route too; an app's own change only what it owes.
		const owedHere = update
			? [...new Set([...routesToJudge(now, was_, update), ...Object.keys(record?.routes ?? {})])]
			: owed(now, was_, record, update).need;
		const missing = owedHere.filter(unjudged);
		if (repo && missing.length && keyReadable()) {
			record = withStored(judgeHere(missing, repo, now), repo, now, [...stored, ...missing]);
		}
		// The verdicts live on the runner host, so the log is where a person reads them.
		if (repo)
			for (const p of update ? Object.keys(record?.routes ?? {}) : owedHere) {
				const r = record?.routes?.[p];
				if (r?.tree === routeKey(now, p)) {
					const ruled = ruledBy(p, r, rulings);
					console.log(
						`layout gate: ${p} judges ${r.verdict}${(r.findings ?? []).map((f) => `; ${f.criterion} at ${f.width}px: ${f.what}`).join('')}${ruled && !standing(r) ? ` (ruled: ${ruled.map((x) => `${x.criterion}, ${x.ruledBy} on ${x.ruledOn}`).join('; ')})` : ''}`
					);
				}
			}
		why = refusal(now, was_, record, { update, before, rulings });
	}
	if (why) {
		console.error(`layout gate: ${why}`);
		return 1;
	}
	console.log('layout gate: src/ unchanged, or judged as it lands.');
	return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main());
