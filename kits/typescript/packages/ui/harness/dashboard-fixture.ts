/**
 * An in-memory dashboards server for `?surface=dashboard`: the REST contract of
 * app-slices' dashboards routes (ETag and 304, 409 on a stale version), so
 * `Dashboard` runs unchanged against it. `window.__server` is the driver's
 * handle: it edits the stored layout as an agent would and counts requests.
 */
import { firstFree } from '../dist/components/ui/dashboard/layout.js';

export type Item = {
	id: string;
	component: string;
	config: Record<string, unknown>;
	x: number;
	y: number;
	w: number;
	h: number;
	pinned: boolean;
};

const COMPONENT = {
	key: 'card',
	surface: 'harness',
	title: 'Series',
	description: 'A 200-point series',
	size: { w: 6, h: 4 },
	min: { w: 2, h: 2 },
	max: { w: 12, h: 8 },
	config_schema: null
};

function seeded(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296;
		return seed / 4294967296;
	};
}

export function thirtyCards(): Item[] {
	const r = seeded(7);
	const layout: { i: string; x: number; y: number; w: number; h: number }[] = [];
	return Array.from({ length: 30 }, (_, n) => {
		const w = 3 + Math.floor(r() * 6);
		const h = 2 + Math.floor(r() * 4);
		const slot = firstFree(layout, w, h, 24);
		layout.push({ i: `c${n}`, ...slot, w, h });
		return {
			id: `c${n}`,
			component: 'card',
			config: { n },
			...slot,
			w,
			h,
			pinned: n === 3 || n === 17
		};
	});
}

export function installServer(items: Item[] = thirtyCards()) {
	const state = {
		id: 'd1',
		version: 1,
		items,
		gets: 0,
		notModified: 0,
		puts: 0,
		conflicts: 0,
		last: null as null | string,
		/** Edit the stored layout as an agent would; the next poll sees it. */
		agentEdit(change: (items: Item[]) => Item[]) {
			state.items = change(structuredClone(state.items));
			state.version++;
		},
		/** The next PUT answers 409 with this server's copy, whatever version it carried. */
		conflictNext: false
	};
	const doc = () => ({
		id: state.id,
		surface: 'harness',
		name: 'Main',
		position: 0,
		version: state.version,
		items: state.items
	});
	const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
		new Response(body === undefined ? null : JSON.stringify(body), {
			status,
			headers: { 'content-type': 'application/json', ...headers }
		});
	const stale = () => {
		state.conflicts++;
		return reply(409, { error: 'stale_version', message: 'The dashboard changed elsewhere.', dashboard: doc() });
	};

	window.fetch = async (input, init) => {
		const url = new URL(String(input), location.origin);
		const method = init?.method ?? 'GET';
		const path = url.pathname.replace('/api/dashboards', '');
		const body = init?.body ? JSON.parse(String(init.body)) : {};
		const headers = new Headers(init?.headers);
		state.last = `${method} ${path}`;
		if (path === '/components') return reply(200, [COMPONENT]);
		if (path === '/presets') {
			return reply(200, [{ key: 'main', surface: 'harness', title: 'Main', default: true, items: thirtyCards() }]);
		}
		if (path === '' && method === 'GET') {
			return reply(200, [{ id: state.id, surface: 'harness', name: 'Main', position: 0, version: state.version }]);
		}
		if (path === '' && method === 'POST') return reply(201, { ...doc(), items: [] });
		if (path === `/${state.id}`) {
			if (method === 'GET') {
				state.gets++;
				if (headers.get('if-none-match') === `"${state.version}"`) {
					state.notModified++;
					return reply(304, undefined, { etag: `"${state.version}"` });
				}
				return reply(200, doc(), { etag: `"${state.version}"` });
			}
			if (method === 'PUT') {
				state.puts++;
				if (state.conflictNext) {
					state.conflictNext = false;
					return stale();
				}
				if (body.version !== state.version) return stale();
				state.items = body.items;
				state.version++;
				return reply(200, doc(), { etag: `"${state.version}"` });
			}
			if (method === 'DELETE') return reply(204);
		}
		if (path === `/${state.id}/reset`) {
			if (body.version !== state.version) return stale();
			state.items = thirtyCards();
			state.version++;
			return reply(200, doc());
		}
		return reply(404, { error: 'not_found', message: `No route ${method} ${path}` });
	};
	return state;
}
