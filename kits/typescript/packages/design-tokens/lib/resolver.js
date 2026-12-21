/**
 * Resolve a DTCG 2025.10 resolver whose sets and modifier contexts are inline
 * (tokens/household-kit.resolver.json, tokens/skins/*.resolver.json): merge the
 * resolution order for one choice of context per modifier, then follow every
 * `{alias}` to its value. An alias that names nothing, or loops, throws.
 */

const isToken = (n) => n && typeof n === 'object' && n.$value !== undefined;

function merge(into, from) {
	for (const [key, node] of Object.entries(from)) {
		if (key.startsWith('$') || isToken(node) || typeof node !== 'object') into[key] = node;
		else merge((into[key] ??= {}), node);
	}
}

/** `{ 'color.primary': { $type, $value } }` for every token in a tree. */
function flatten(tree, path = [], out = {}) {
	for (const [key, node] of Object.entries(tree)) {
		if (key.startsWith('$')) continue;
		if (isToken(node)) out[[...path, key].join('.')] = node;
		else flatten(node, [...path, key], out);
	}
	return out;
}

/** The merged, alias-resolved tokens for `choice` (modifier name → context name). */
export function resolve(resolver, choice) {
	const tree = {};
	for (const { $ref } of resolver.resolutionOrder) {
		const [, kind, name] = $ref.split('/');
		const sources =
			kind === 'sets'
				? resolver.sets[name].sources
				: resolver.modifiers[name].contexts[choice[name]];
		for (const source of sources) merge(tree, source);
	}
	const flat = flatten(tree);
	const follow = (name, seen = []) => {
		const node = flat[name];
		if (!node) throw new Error(`alias {${name}} names no token`);
		if (seen.includes(name)) throw new Error(`alias loop: ${[...seen, name].join(' -> ')}`);
		const m = typeof node.$value === 'string' && /^\{(.+)\}$/.exec(node.$value);
		return m ? follow(m[1], [...seen, name]) : node.$value;
	};
	return Object.fromEntries(
		Object.entries(flat).map(([name, node]) => [name, { $type: node.$type, $value: follow(name) }])
	);
}

/** Every choice of one context per modifier, as `{ modifier: context }`. */
export function choices(resolver) {
	let out = [{}];
	for (const [mod, { contexts }] of Object.entries(resolver.modifiers)) {
		out = out.flatMap((c) => Object.keys(contexts).map((ctx) => ({ ...c, [mod]: ctx })));
	}
	return out;
}
