import { afterEach, describe, expect, it, vi } from 'vitest';

import { setViewAs } from '#lib/api/index.js';

import { chatTransport, costFormat, type Persona } from './chat';

const persona = { id: 'guide', name: 'Ask Guide' } as Persona;

describe('the chat transport while an admin views as a colleague', () => {
	const sent = async () => {
		const fetch = vi
			.fn()
			.mockResolvedValue(
				new Response('', { status: 200, headers: { 'content-type': 'text/event-stream' } })
			);
		vi.stubGlobal('fetch', fetch);
		const events = chatTransport(persona).ask({
			question: 'hello',
			files: [],
			resume: null,
			signal: new AbortController().signal
		});
		for await (const _ of events) void _;
		const init = fetch.mock.calls.at(0)?.at(1) as RequestInit;
		return new Headers(init.headers).get('X-View-As');
	};

	afterEach(() => {
		setViewAs(null);
		vi.unstubAllGlobals();
	});

	it('sends X-View-As on the streamed ask', async () => {
		setViewAs(['reports', 'example']);
		expect(await sent()).toBe('reports|example');
	});

	it('sends none when nothing is narrowed', async () => {
		expect(await sent()).toBeNull();
	});
});

describe('costFormat', () => {
	it('gives US dollars by default, the app its own words, and nothing where hidden', () => {
		const own = () => 'A$1';
		expect(costFormat({})?.(0.5)).toBe('about US$0.50');
		expect(costFormat({ formatCost: own })).toBe(own);
		expect(costFormat({ showCost: false, formatCost: own })).toBeUndefined();
	});
});
