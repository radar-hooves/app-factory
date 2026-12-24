/** The palette's async `search`: what it draws, when, and what it leaves highlighted. */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

import CommandPalette from '#lib/components/ui/command-palette/command-palette.svelte';
import type { PaletteGroup } from '#lib/components/ui/app-shell/shell-data.js';

const nav = [
	{ label: 'Open reports', href: '/open' },
	{ label: 'Closed reports', href: '/closed' }
];

const group = (heading: string, ...labels: string[]): PaletteGroup => ({
	heading,
	items: labels.map((label) => ({ label, href: `/${encodeURIComponent(label)}` }))
});

/** A search whose answers the test hands out, one call at a time. */
function held() {
	const calls: {
		text: string;
		signal: AbortSignal;
		answer: (groups: PaletteGroup[]) => void;
		fail: () => void;
	}[] = [];
	const search = vi.fn(
		(text: string, signal: AbortSignal) =>
			new Promise<PaletteGroup[]>((answer, reject) =>
				calls.push({ text, signal, answer, fail: () => reject(new Error('no')) })
			)
	);
	return { search, calls };
}

/** Long enough for the pause, and for bits-ui's chain of ticks after rows mount. */
const settle = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

const input = () => screen.getByRole('combobox');
const type = (value: string) => fireEvent.input(input(), { target: { value } });
const press = (key: string) => fireEvent.keyDown(input(), { key });
const options = () => screen.queryAllByRole('option').map((o) => o.textContent!.trim());
const highlighted = () =>
	screen
		.queryAllByRole('option')
		.filter((o) => o.hasAttribute('data-selected'))
		.map((o) => o.textContent!.replace(/\s+/g, ' ').trim());

async function open(props: Record<string, unknown> = {}) {
	const { search, calls } = held();
	const onNavigate = vi.fn();
	render(CommandPalette, { props: { open: true, search, onNavigate, ...props } });
	await settle();
	/** Types, and waits until the search for that text is in flight. */
	const ask = async (text: string) => {
		const before = calls.length;
		await type(text);
		await vi.waitFor(() => expect(calls.length).toBe(before + 1));
		return calls.at(-1)!;
	};
	const answer = async (text: string, ...groups: PaletteGroup[]) => {
		(await ask(text)).answer(groups);
		await settle();
	};
	return { search, calls, onNavigate, ask, answer };
}

describe('CommandPalette — search', () => {
	it('shows rows the typed text does not spell', async () => {
		const palette = await open();
		await palette.answer('sigur ros', group('Artists', 'Sigur Rós'));
		expect(screen.getByRole('option', { name: 'Sigur Rós' })).toBeVisible();
		await palette.answer('beyonce', group('Artists', 'Beyoncé'));
		expect(screen.getByRole('option', { name: 'Beyoncé' })).toBeVisible();
	});

	it('keeps the order given, and nothing of the answer before', async () => {
		const palette = await open();
		await palette.answer(
			'1',
			group('First', 'Zulu', 'Route 1', '1'),
			group('Second', 'Yankee', '1 Alpha')
		);
		expect(options()).toEqual(['Zulu', 'Route 1', '1', 'Yankee', '1 Alpha']);
		await palette.answer('10', group('Third', 'Mike', '10', 'Kilo 10'));
		expect(options()).toEqual(['Mike', '10', 'Kilo 10']);
		expect(screen.queryByText('First')).toBeNull();
	});

	it('draws the results after a matching page', async () => {
		const palette = await open({ nav });
		await palette.answer('reports', group('Found', 'Annual'));
		expect(options()).toEqual(['Open reports', 'Closed reports', 'Annual']);
		const page = screen.getByRole('option', { name: 'Open reports' });
		const found = screen.getByRole('option', { name: 'Annual' });
		expect(page.compareDocumentPosition(found) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('drops a group with no items', async () => {
		const palette = await open();
		await palette.answer('x', group('Nothing here'));
		expect(screen.queryByText('Nothing here')).toBeNull();
		expect(screen.getByText('No results.')).toBeVisible();
	});

	it('lets a newer answer stand when an older one arrives late', async () => {
		const palette = await open();
		const first = await palette.ask('a');
		const second = await palette.ask('ab');
		expect(first.signal.aborted).toBe(true);
		second.answer([group('Found', 'newer')]);
		await settle();
		first.answer([group('Found', 'older')]);
		await settle();
		expect(options()).toEqual(['newer']);
	});

	it('says nothing when an aborted search rejects', async () => {
		const palette = await open();
		const first = await palette.ask('a');
		const second = await palette.ask('ab');
		second.answer([group('Found', 'newer')]);
		await settle();
		first.fail();
		await settle();
		expect(options()).toEqual(['newer']);
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('aborts the search when the palette closes', async () => {
		const palette = await open();
		const call = await palette.ask('a');
		await fireEvent.keyDown(document, { key: 'k', metaKey: true });
		await settle();
		expect(call.signal.aborted).toBe(true);
	});

	it('drops the old rows as soon as the text changes', async () => {
		const palette = await open();
		await palette.answer('a', group('Found', 'for a'));
		await type('ab');
		expect(options()).toEqual([]);
	});

	it('keeps the order given when a text typed again is answered again', async () => {
		const palette = await open();
		await palette.answer('ab', group('Found', 'old'));
		await type('abc');
		const again = await palette.ask('ab');
		again.answer([group('Found', 'one', 'two')]);
		await settle();
		expect(options()).toEqual(['one', 'two']);
	});

	it('highlights a row when the one arrowed to is not in the new answer', async () => {
		const palette = await open();
		await palette.answer('ab', group('Found', 'one', 'two', 'three'));
		await type('abc');
		const again = await palette.ask('ab');
		await press('ArrowDown');
		await press('ArrowDown');
		await settle();
		expect(highlighted()).toEqual(['three']);
		again.answer([group('Found', 'only')]);
		await settle();
		expect(highlighted()).toEqual(['only']);
		await press('Enter');
		expect(palette.onNavigate).toHaveBeenCalledExactlyOnceWith('/only');
	});

	it('opens the first result once typing has lost the matching page', async () => {
		const palette = await open({ nav });
		await type('reports');
		await settle(300);
		await palette.answer('reportszzz', group('Found', 'first'));
		await press('Enter');
		expect(palette.onNavigate).toHaveBeenCalledExactlyOnceWith('/first');
	});

	it('forgets its answer when it closes', async () => {
		const palette = await open();
		await palette.answer('a', group('Found', 'for a'));
		await fireEvent.keyDown(document, { key: 'k', metaKey: true });
		await settle();
		await fireEvent.keyDown(document, { key: 'k', metaKey: true });
		await settle();
		await type('a');
		expect(options()).toEqual([]);
	});

	for (const lead of [undefined, createRawSnippet(() => ({ render: () => '<p>a lead row</p>' }))]) {
		it(`says Searching…, then No results.${lead ? ', with a lead given' : ''}`, async () => {
			const palette = await open({ lead });
			const call = await palette.ask('zzz');
			expect(screen.getByText('Searching…')).toBeVisible();
			expect(screen.queryByText('No results.')).toBeNull();
			call.answer([]);
			await settle();
			expect(screen.getByText('No results.')).toBeVisible();
			expect(screen.queryByText('Searching…')).toBeNull();
		});
	}

	it('draws no empty line over a lead until something is typed', async () => {
		await open({ lead: createRawSnippet(() => ({ render: () => '<p>a lead row</p>' })) });
		expect(screen.queryByText('No results.')).toBeNull();
	});

	for (const text of ['zzz', 'reports']) {
		it(`says a failed search failed (text '${text}')`, async () => {
			const palette = await open({ nav });
			(await palette.ask(text)).fail();
			await settle();
			expect(screen.getByRole('status')).toHaveTextContent('Search failed. Try again.');
			expect(screen.queryByText('No results.')).toBeNull();
			expect(screen.queryByText('Searching…')).toBeNull();
		});
	}

	it('tells two rows of one name apart, and opens the one highlighted', async () => {
		const palette = await open();
		await palette.answer('mercury', {
			heading: 'Found',
			items: [
				{ label: 'Mercury', detail: 'the planet', href: '/planet' },
				{ label: 'Mercury', detail: 'the element', href: '/element' }
			]
		});
		expect(screen.getByText('the planet')).toBeVisible();
		expect(screen.getByText('the element')).toBeVisible();
		expect(highlighted()).toEqual(['Mercury the planet']);
		await press('ArrowDown');
		await settle();
		expect(highlighted()).toEqual(['Mercury the element']);
		await press('Enter');
		expect(palette.onNavigate).toHaveBeenCalledExactlyOnceWith('/element');
	});

	it('opens the first result on Enter when no page matches', async () => {
		const palette = await open({ nav });
		await palette.answer('zzz', group('Found', 'first', 'second'));
		await press('Enter');
		expect(palette.onNavigate).toHaveBeenCalledExactlyOnceWith('/first');
	});

	it('leaves the highlight on the row arrowed to when the answer lands', async () => {
		const palette = await open({ nav });
		const call = await palette.ask('reports');
		await press('ArrowDown');
		await settle();
		expect(highlighted()).toEqual(['Closed reports']);
		call.answer([group('Found', 'Annual')]);
		await settle();
		expect(highlighted()).toEqual(['Closed reports']);
		await press('Enter');
		expect(palette.onNavigate).toHaveBeenCalledExactlyOnceWith('/closed');
	});

	it('highlights a row again after a result was opened and the palette reopened', async () => {
		const palette = await open({ nav });
		await palette.answer('zzz', group('Found', 'first'));
		await press('Enter');
		await settle();
		await fireEvent.keyDown(document, { key: 'k', metaKey: true });
		await settle();
		expect(highlighted()).toEqual(['Open reports']);
	});

	it('searches once for quick keystrokes, with the text trimmed', async () => {
		const palette = await open();
		await type('  a');
		await type('  ab');
		await type('  abc  ');
		await settle(300);
		expect(palette.search).toHaveBeenCalledExactlyOnceWith('abc', expect.any(AbortSignal));
	});

	it('finds a static row by its detail', async () => {
		await open({
			search: undefined,
			groups: [{ heading: 'Lessons', items: [{ label: 'One', detail: 'harbour', href: '/1' }] }]
		});
		await type('harbour');
		await settle();
		expect(options()).toEqual(['One harbour']);
	});
});
