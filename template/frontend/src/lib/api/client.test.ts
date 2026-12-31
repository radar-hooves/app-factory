import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, apiFetch, setActiveWorkspaceId, setViewAs } from './client';
import { SLOW_PATHS } from './slow-paths';

/**
 * The middleware stack's failure paths, driven through the real client rather
 * than by calling a middleware directly — the wiring is the part that goes
 * wrong. openapi-fetch runs `onError` in REVERSE registration order and stops
 * at the first hook returning a Response, so which hook actually clears the
 * timeout depends on the order in client.ts and cannot be read off any one
 * middleware in isolation.
 *
 * `fetch` is supplied per request (openapi-fetch's own option) instead of
 * stubbing the global: the client captures `globalThis.fetch` when it is
 * constructed at module load, so a global stubbed afterwards would never be
 * reached and the test would pass for the wrong reason.
 *
 * `baseUrl` is supplied for a duller reason — jsdom implements no `Request`, so
 * the timeout middleware's `new Request(...)` is undici's, which rejects the
 * relative URL the app's own empty baseUrl produces in the browser.
 */
const BASE_URL = 'http://localhost';

const rejectsWith = (error: unknown) => vi.fn().mockRejectedValue(error);

describe('the API client middleware stack', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('leaves no pending timer when fetch rejects with a network failure', async () => {
		const { error } = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch: rejectsWith(new TypeError('Failed to fetch'))
		});

		expect(error).toBeDefined();
		// The 30-second abort timer is the only timer this path starts. Still
		// pending here means it holds the process open and fires against a request
		// that resolved long ago — once per failed call, unbounded.
		expect(vi.getTimerCount()).toBe(0);
	});

	it('leaves no pending timer when the request is aborted', async () => {
		const abort = new DOMException('The operation was aborted.', 'AbortError');

		const { error } = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch: rejectsWith(abort)
		});

		expect(error).toBeDefined();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('keeps a request that asked not to follow a redirect, and hands the redirect back as itself', async () => {
		// auth.init() tells a lapsed session from an unreachable API by exactly
		// this: the proxy's redirect to sign in arrives as an opaqueredirect, not
		// as the network failure following it would have produced. jsdom cannot
		// construct one, so a status-0 Response is given the type instead.
		const opaque = Object.defineProperty(Response.error(), 'type', { value: 'opaqueredirect' });
		const fetch = vi.fn().mockResolvedValue(opaque);

		const { data, response } = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch,
			redirect: 'manual'
		});

		expect((fetch.mock.calls[0]?.[0] as Request).redirect).toBe('manual');
		expect(data).toBeUndefined();
		expect(response.type).toBe('opaqueredirect');
	});

	it('leaves no pending timer on the ordinary success path', async () => {
		const ok = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ id: 1 }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		await api.GET('/api/users/me', { baseUrl: BASE_URL, fetch: ok });

		expect(vi.getTimerCount()).toBe(0);
	});

	it('normalises a network failure into the backend’s own error envelope', async () => {
		const { error } = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch: rejectsWith(new TypeError('Failed to fetch'))
		});

		// Deliberately the SAME { error, message } shape exceptions.py returns, so
		// a call site cannot tell an unreachable API from a real 503 and no call
		// site needs a second branch for it.
		expect(error).toEqual({ error: 'network_error', message: 'Could not reach the API.' });
	});

	it('normalises a timeout abort into the same envelope, with its own code', async () => {
		const abort = new DOMException('The operation was aborted.', 'AbortError');

		const { error } = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch: rejectsWith(abort)
		});

		expect(error).toEqual({ error: 'timeout', message: 'The request timed out.' });
	});

	it.each([
		['an HTML page', '<html><body>Bad gateway</body></html>', 'text/html'],
		['an empty body', '', 'application/json']
	])('returns { error } for a 200 whose body is %s, never a rejection', async (_n, body, type) => {
		const reply = vi
			.fn()
			.mockResolvedValue(new Response(body, { status: 200, headers: { 'Content-Type': type } }));

		const result = await api.GET('/api/users/me', { baseUrl: BASE_URL, fetch: reply });

		expect(result.data).toBeUndefined();
		expect(result.error).toEqual({
			error: 'invalid_response',
			message: 'The API sent a reply that could not be read.'
		});
		expect(vi.getTimerCount()).toBe(0);
	});

	it('leaves a 204 and a call that asked for text alone', async () => {
		const none = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch: vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
		});
		expect(none.error).toBeUndefined();

		const text = await api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			parseAs: 'text',
			fetch: vi.fn().mockResolvedValue(new Response('plain', { status: 200 }))
		});
		expect(text.data).toBe('plain');
	});

	it("aborts the fetch when the caller's own signal does", async () => {
		const hangs = vi.fn(
			(input: Request) =>
				new Promise<Response>((_resolve, reject) =>
					input.signal.addEventListener('abort', () =>
						reject(new DOMException('aborted', 'AbortError'))
					)
				)
		);
		const caller = new AbortController();
		const call = api.GET('/api/users/me', {
			baseUrl: BASE_URL,
			fetch: hangs,
			signal: caller.signal
		});
		await vi.advanceTimersByTimeAsync(0);

		caller.abort();

		expect(hangs.mock.calls[0]?.[0].signal.aborted).toBe(true);
		expect((await call).error).toEqual({ error: 'timeout', message: 'The request timed out.' });
		expect(vi.getTimerCount()).toBe(0);
	});

	it("gives a path in the app's SLOW_PATHS its own budget and every other path the default", async () => {
		// A fetch that settles only when the request's signal aborts.
		const hangs = (input: Request) =>
			new Promise<Response>((_resolve, reject) =>
				input.signal.addEventListener('abort', () =>
					reject(new DOMException('aborted', 'AbortError'))
				)
			);
		SLOW_PATHS['/api/users/me'] = 180_000;
		try {
			const slow = api.GET('/api/users/me', { baseUrl: BASE_URL, fetch: hangs });
			const fast = api.GET('/api/system/health', { baseUrl: BASE_URL, fetch: hangs });
			await vi.advanceTimersByTimeAsync(31_000);
			expect((await fast).error).toEqual({ error: 'timeout', message: 'The request timed out.' });
			await vi.advanceTimersByTimeAsync(150_000);
			expect((await slow).error).toEqual({ error: 'timeout', message: 'The request timed out.' });
		} finally {
			delete SLOW_PATHS['/api/users/me'];
		}
	});
});

describe('apiFetch', () => {
	afterEach(() => {
		setActiveWorkspaceId(null);
		setViewAs(null);
		vi.unstubAllGlobals();
	});

	it("sends the scope headers `api` sends, beside the caller's own", async () => {
		const sent = vi.fn().mockResolvedValue(new Response());
		vi.stubGlobal('fetch', sent);
		setActiveWorkspaceId('w-1');
		setViewAs(['reports']);

		await apiFetch('/api/agent/helper/ask', { headers: { 'Content-Type': 'application/json' } });
		const through = vi.fn().mockResolvedValue(new Response('{}'));
		await api.GET('/api/users/me', { baseUrl: BASE_URL, fetch: through });

		const asked = sent.mock.calls[0]?.[1].headers as Headers;
		const called = (through.mock.calls[0]?.[0] as Request).headers;
		for (const name of ['X-Workspace-Id', 'X-View-As']) {
			expect(asked.get(name)).toBe(called.get(name));
		}
		expect(asked.get('X-Workspace-Id')).toBe('w-1');
		expect(asked.get('Content-Type')).toBe('application/json');
	});
});

describe("the app's API root", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
		vi.doUnmock('./app');
		vi.resetModules();
	});

	const load = async (base: string, app: { API_PREFIX?: string } = {}) => {
		vi.stubEnv('VITE_API_URL', base);
		vi.doMock('./app', () => ({ API_PREFIX: undefined, ...app }));
		vi.resetModules();
		return import('./client');
	};

	it('is VITE_API_URL with the prefix the app states, /api when it states none', async () => {
		expect((await load('')).apiRoot()).toBe('/api');
		expect((await load('https://api.test/')).apiRoot()).toBe('https://api.test/api');
		expect((await load('', { API_PREFIX: '/v1/' })).apiRoot()).toBe('/v1');
		expect((await load('https://api.test', { API_PREFIX: '' })).apiRoot()).toBe('https://api.test');
	});

	it("gives the API's origin the scope headers and the session, and no other", async () => {
		const sent = vi.fn().mockResolvedValue(new Response());
		vi.stubGlobal('fetch', sent);
		const client = await load('https://api.test');
		client.setActiveWorkspaceId('w-1');

		await client.apiFetch('https://api.test/api/alerts/');
		await client.apiFetch(new URL('https://elsewhere.test/file'));
		await client.apiFetch('/favicon.svg');

		const [ours, foreign, page] = sent.mock.calls.map(([, init]) => init);
		expect((ours.headers as Headers).get('X-Workspace-Id')).toBe('w-1');
		expect(ours.credentials).toBe('include');
		expect(foreign).toBeUndefined();
		expect(page).toBeUndefined();
	});
});

describe('the sign-in redirect', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it('navigates once however many ask, and again after a back/forward-cache restore', async () => {
		// jsdom navigates nowhere, so the navigation is read off a stand-in
		// location. A fresh module, so its latch starts open.
		const went: string[] = [];
		vi.stubGlobal('location', {
			set href(url: string) {
				went.push(url);
			}
		});
		vi.resetModules();
		const { redirectToAuthentik } = await import('./client');

		// init()'s two calls answered 401 and the guard asked too.
		redirectToAuthentik('/settings');
		redirectToAuthentik('/settings');
		redirectToAuthentik('/workspace');
		expect(went).toEqual(['/outpost.goauthentik.io/start?rd=%2Fsettings']);

		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
		redirectToAuthentik('/settings');
		expect(went).toHaveLength(2);
	});
});

describe('the X-View-As header', () => {
	const sent = async () => {
		const fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
		await api.GET('/api/users/me', { baseUrl: BASE_URL, fetch });
		return (fetch.mock.calls.at(0)?.at(0) as Request).headers.get('X-View-As');
	};

	afterEach(() => setViewAs(null));

	it('is sent on every request while a set is kept, empty included', async () => {
		setViewAs(['reports', 'example']);
		expect(await sent()).toBe('reports|example');
		setViewAs([]);
		expect(await sent()).toBe('');
	});

	it('is not sent before a set is kept or after it is stopped', async () => {
		expect(await sent()).toBeNull();
		setViewAs(['reports']);
		setViewAs(null);
		expect(await sent()).toBeNull();
	});
});
