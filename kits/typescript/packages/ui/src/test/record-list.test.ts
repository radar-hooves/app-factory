/**
 * The RecordList: the ledger's look for rows that are not money. What the
 * look IS — the head card's columns on the rows', the cards and the ground —
 * is measured in a real engine (`harness/drive.mjs`, `?surface=records`).
 * What is held here is the behaviour: the title first and always, the
 * module's columns after it with the wide ones only on a wide list, the
 * viewer's choice emitted, groups in the order their rows come with their
 * totals, the sort, a row's flags, and how a row opens.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/svelte';
import Harness from './record-list.svelte';
import { orderBy } from '#lib/components/ui/ledger/ledger.js';
import type { RecordListRow } from '#lib/components/ui/record-list/index.js';
import House from '#lib/icons/house.svelte';

type Row = RecordListRow & { value: number; group?: string };

const ROWS: Row[] = [
	{ id: 3, title: '3. Ashgrove', note: '14 Ashgrove Street', value: 812000, group: 'Owned', image: '/a.jpg' },
	{
		id: 4,
		title: '4. Banksia',
		value: 575000,
		group: 'Owned',
		flags: [
			{ status: 'warning', label: 'No insurance since 12 Mar' },
			{ status: 'warning', label: 'No lease on the house' }
		]
	},
	{ id: 2, title: '2. Dorrigo', note: 'Sold Mar 2024', value: 430000, group: 'Sold' },
	{ id: 5, title: '5. Coolabah', value: 698000, group: 'Owned', flags: [{ status: 'warning', label: 'No lease on file' }] }
];

function mount(props: Partial<Parameters<typeof render<typeof Harness>>[1]> & Record<string, unknown> = {}) {
	const r = render(Harness, { props: { rows: ROWS, ...props } });
	const all = (sel: string) => [...r.container.querySelectorAll<HTMLElement>(sel)];
	const heads = () => all('[data-slot="record-head"] > *').map((s) => s.textContent?.trim());
	const titles = () => all('[data-slot="record-title"]').map((s) => s.textContent);
	const probe = (name: string) => r.container.querySelector(`[data-probe="${name}"]`)!.textContent;
	return { ...r, all, heads, titles, probe };
}

async function openColumns() {
	await fireEvent.click(screen.getByRole('button', { name: 'Columns' }));
	return document.body.querySelector<HTMLElement>('[data-slot="record-columns"]')!;
}

describe('RecordList: an empty list', () => {
	it('sits on a card of its own, with the list’s tile on its empty state', () => {
		const r = mount({ rows: [], tile: true });
		const card = r.container.querySelector('[data-slot="record-empty"]')!;
		expect(card.className).toContain('border');
		expect(card).toHaveTextContent('No properties');
		expect(card.querySelector('svg')).not.toBeNull();
	});
});

describe('RecordList: the title, then the module’s columns', () => {
	it('heads the title column first, then the module’s, a wide-only column held back', () => {
		const { heads } = mount();
		expect(heads()).toEqual(['Property', 'Value']);
	});

	it('shows the wide-only column on a wide list', () => {
		const { heads } = mount({ layout: 'wide' });
		expect(heads()).toEqual(['Property', 'Value', 'Loan']);
	});

	it('keeps the rows in the order they came, one card when ungrouped', () => {
		const { titles, all } = mount();
		expect(titles()).toEqual(['3. Ashgrove', '4. Banksia', '2. Dorrigo', '5. Coolabah']);
		expect(all('[data-slot="record-card"]')).toHaveLength(1);
		expect(all('[data-slot="record-group"]')).toHaveLength(0);
	});

	it('counts the rows beside the title, in the module’s own noun', () => {
		mount();
		expect(screen.getByRole('toolbar', { name: 'Owned properties' })).toHaveTextContent('4 properties');
	});

	it('offers the module’s columns as ticks, the title locked, and emits the viewer’s choice', async () => {
		const { heads, probe } = mount();
		const menu = await openColumns();
		const labels = within(menu)
			.getAllByRole('checkbox')
			.map((c) => c.closest('label')!.textContent?.replace(/\s+/g, ' ').trim());
		expect(labels).toEqual(['Property Always shown', 'Value', 'Loan']);
		await fireEvent.click(within(menu).getByRole('checkbox', { name: 'Loan' }));
		expect(heads()).toEqual(['Property', 'Value', 'Loan']);
		expect(JSON.parse(probe('emitted')!)).toEqual([{ columns: ['value', 'loan'] }]);
		expect(within(menu).queryByText('Group by')).toBeNull();
	});

	it('has no bar without a title, and no Columns menu without heads', () => {
		const { all } = mount({ title: '', head: false });
		expect(all('[data-slot="list-toolbar"]')).toHaveLength(0);
		expect(all('[data-slot="record-head"]')).toHaveLength(0);
		expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull();
	});
});

describe('RecordList: groups, on the ground, with their totals', () => {
	it('groups rows by label in the order their first rows come, each counted and totalled', () => {
		const { all } = mount({ grouped: true });
		const groups = all('[data-slot="record-group"]').map((g) => g.textContent?.replace(/\s+/g, ' ').trim());
		expect(groups).toEqual(['Owned 3 properties $2,085,000', 'Sold 1 property $430,000']);
		expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Owned', 'Sold']);
		expect(all('[data-slot="record-card"]')).toHaveLength(2);
	});

	it('adds a total card over every row when named', () => {
		const { all } = mount({ totalLabel: 'All four' });
		const cells = [...all('[data-slot="record-total"] > div > span')].map((c) => c.textContent?.trim());
		expect(cells).toEqual(['All four', '$2,515,000']);
	});
});

describe('RecordList: the viewer’s grouping, in the Columns menu', () => {
	const GROUPINGS = [
		{ key: 'status', label: 'Status', group: (r: Row) => r.group ?? '' },
		{
			key: 'band',
			label: 'Value',
			group: (r: Row) => (r.value >= 600000 ? 'Over $600k' : 'Up to $600k'),
			order: 'label' as const,
			hint: 'Properties of a like value together.'
		}
	];
	const labels = (all: (sel: string) => HTMLElement[]) =>
		all('[data-slot="record-group"] h3').map((h) => h.textContent);
	async function openMenu(name = 'Columns and grouping') {
		await fireEvent.click(screen.getByRole('button', { name }));
		return document.body.querySelector<HTMLElement>('[data-slot="record-columns"]')!;
	}

	it('groups by the first grouping until the viewer chooses, offering every one and None', async () => {
		const { all } = mount({ groupings: GROUPINGS });
		expect(labels(all)).toEqual(['Owned', 'Sold']);
		const menu = await openMenu();
		const choice = within(menu).getByRole('radiogroup', { name: 'Group by' });
		expect(within(choice).getAllByRole('radio').map((r) => r.textContent?.trim())).toEqual([
			'Status',
			'Value',
			'None'
		]);
		expect(within(menu).getAllByRole('checkbox')).toHaveLength(3);
	});

	it('regroups on the viewer’s choice, groups by label where the grouping says, and emits it', async () => {
		const { all, titles, probe } = mount({ groupings: GROUPINGS });
		const menu = await openMenu();
		await fireEvent.click(within(menu).getByRole('radio', { name: 'Value' }));
		expect(labels(all)).toEqual(['Over $600k', 'Up to $600k']);
		expect(titles()).toEqual(['3. Ashgrove', '5. Coolabah', '4. Banksia', '2. Dorrigo']);
		expect(menu).toHaveTextContent('Properties of a like value together.');
		expect(JSON.parse(probe('emitted')!)).toEqual([{ columns: ['value'], group: 'band' }]);
	});

	it('is one card under None, and keeps the grouping when a column is ticked', async () => {
		const { all, probe } = mount({ groupings: GROUPINGS });
		const menu = await openMenu();
		await fireEvent.click(within(menu).getByRole('radio', { name: 'None' }));
		expect(all('[data-slot="record-group"]')).toHaveLength(0);
		expect(all('[data-slot="record-card"]')).toHaveLength(1);
		await fireEvent.click(within(menu).getByRole('checkbox', { name: 'Loan' }));
		expect(JSON.parse(probe('emitted')!).at(-1)).toEqual({ columns: ['value', 'loan'], group: 'none' });
	});

	it('heads a group that is a kind with its mark, once a group and never on a row', () => {
		const KIND = [
			{
				key: 'kind',
				label: 'Kind',
				group: (r: Row) => ({ label: r.group ?? '', icon: House, tone: r.group === 'Sold' ? ('neutral' as const) : undefined })
			}
		];
		const { all, titles } = mount({ groupings: KIND });
		expect(labels(all)).toEqual(['Owned', 'Sold']);
		expect(titles()).toEqual(['3. Ashgrove', '4. Banksia', '5. Coolabah', '2. Dorrigo']);
		const marks = all('[data-slot="record-group-mark"]');
		expect(marks.map((m) => m.closest('[data-slot="record-group"]')!.querySelector('h3')!.textContent)).toEqual([
			'Owned',
			'Sold'
		]);
		expect(marks[0]).toHaveClass('ds-icon-accent');
		expect(marks[1]).toHaveClass('ds-ink-neutral');
		expect(all('[data-slot="record-card"] [data-slot="record-group-mark"]')).toHaveLength(0);
	});

	it('reads a kept grouping, and a stale one as the default', () => {
		const kept = mount({ groupings: GROUPINGS, kept: { group: 'band' } });
		expect(labels(kept.all)).toEqual(['Over $600k', 'Up to $600k']);
		kept.unmount();
		const stale = mount({ groupings: GROUPINGS, kept: { group: 'manager' } });
		expect(labels(stale.all)).toEqual(['Owned', 'Sold']);
	});

	it('resets to the module’s columns and its first grouping', async () => {
		const { all, probe } = mount({ groupings: GROUPINGS, kept: { group: 'none', columns: [] } });
		const menu = await openMenu();
		await fireEvent.click(within(menu).getByRole('button', { name: 'Reset' }));
		expect(labels(all)).toEqual(['Owned', 'Sold']);
		expect(JSON.parse(probe('emitted')!)).toEqual([{ columns: ['value'], group: 'status' }]);
	});

	it('offers three long-labelled choices one a row, whole, and warns of a label that repeats the heading', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const long = [
			{ key: 'letter', label: 'Group by letter', group: (r: Row) => r.title[3] ?? '' },
			{ key: 'replacement', label: 'Group by replacement', group: (r: Row) => r.group ?? '' }
		];
		mount({ groupings: long });
		const menu = await openMenu();
		const radios = within(within(menu).getByRole('radiogroup', { name: 'Group by' })).getAllByRole('radio');
		expect(radios.map((r) => r.textContent?.trim())).toEqual([
			'Group by letter',
			'Group by replacement',
			'None'
		]);
		expect(radios[0]).toHaveAttribute('aria-checked', 'true');
		expect(radios.every((r) => !r.className.includes('truncate') && !r.className.includes('whitespace-nowrap'))).toBe(true);
		expect(warn).toHaveBeenCalledOnce();
		warn.mockClear();
		cleanup();
		mount({ groupings: GROUPINGS });
		await openMenu();
		expect(warn).not.toHaveBeenCalled();
		warn.mockRestore();
	});

	it('offers the grouping alone on a list without heads', async () => {
		mount({ groupings: GROUPINGS, head: false });
		const menu = await openMenu('Grouping');
		expect(within(menu).queryAllByRole('checkbox')).toHaveLength(0);
		expect(within(menu).getByRole('radiogroup', { name: 'Group by' })).toBeInTheDocument();
	});
});

describe('RecordList: the viewer’s sort, inside each group', () => {
	const sortHead = (name: RegExp) => screen.getByRole('button', { name });

	it('sorts largest first, then reverses, then gives back the list’s own order', async () => {
		const { titles } = mount();
		await fireEvent.click(sortHead(/^Sort by Value/));
		expect(titles()).toEqual(['3. Ashgrove', '5. Coolabah', '4. Banksia', '2. Dorrigo']);
		await fireEvent.click(sortHead(/^Sorted by Value, descending/));
		expect(titles()).toEqual(['2. Dorrigo', '4. Banksia', '5. Coolabah', '3. Ashgrove']);
		await fireEvent.click(sortHead(/^Sorted by Value, ascending/));
		expect(titles()).toEqual(['3. Ashgrove', '4. Banksia', '2. Dorrigo', '5. Coolabah']);
	});

	it('sorts words from A first, then reverses, then gives back the list’s order', async () => {
		const { titles } = mount();
		await fireEvent.click(sortHead(/^Sort by Property/));
		expect(titles()).toEqual(['2. Dorrigo', '3. Ashgrove', '4. Banksia', '5. Coolabah']);
		await fireEvent.click(sortHead(/^Sorted by Property, ascending\. Click to reverse/));
		expect(titles()).toEqual(['5. Coolabah', '4. Banksia', '3. Ashgrove', '2. Dorrigo']);
		await fireEvent.click(sortHead(/^Sorted by Property, descending\. Click for the default order/));
		expect(titles()).toEqual(['3. Ashgrove', '4. Banksia', '2. Dorrigo', '5. Coolabah']);
	});

	it('sorts inside the groups, never across them', async () => {
		const { titles } = mount({ grouped: true });
		await fireEvent.click(sortHead(/^Sort by Value/));
		expect(titles()).toEqual(['3. Ashgrove', '5. Coolabah', '4. Banksia', '2. Dorrigo']);
	});

	it('sorts the title by its words, numerals as numbers', () => {
		expect(orderBy(['10. Z', '9. Y', '1. X'], (t) => t, 1)).toEqual(['1. X', '9. Y', '10. Z']);
		expect(orderBy([{ v: null }, { v: 2 }, { v: 1 }], (r) => r.v, -1)).toEqual([{ v: 2 }, { v: 1 }, { v: null }]);
	});
});

describe('RecordList: a row’s second line', () => {
	it('shows the first flag as a chip and names the rest as "+N more", to a screen reader too', () => {
		const { all } = mount();
		const banksia = all('[data-slot="record-row"]')[1]!;
		expect(banksia).toHaveTextContent('No insurance since 12 Mar');
		expect([...banksia.querySelectorAll('.ds-chip')].map((c) => c.textContent?.trim())).toEqual([
			'No insurance since 12 Mar'
		]);
		const more = banksia.querySelector('[data-slot="record-more"]')!;
		expect(more.firstChild?.textContent).toBe('+1 more');
		expect(more).toHaveAttribute('title', 'No lease on the house');
		expect(more.querySelector('.sr-only')?.textContent).toBe(': No lease on the house');
	});

	it('collapses phone flags and keeps the first end-aligned value by the title', () => {
		const { all } = mount({ layout: 'phone' });
		const banksia = all('[data-slot="record-row"]')[1]!;
		expect(banksia.querySelectorAll('.ds-chip')).toHaveLength(1);
		expect(banksia.querySelector('[data-slot=record-more]')).toHaveTextContent('+1 more');
		expect(banksia).toHaveTextContent('$575,000');
		expect(all('[data-slot="record-head"]')).toHaveLength(0);
	});

	it('gives every row a thumbnail once the list has a tile: its photo, or the tile', () => {
		const { all } = mount({ tile: true });
		const thumbs = all('[data-slot="record-thumbnail"]');
		expect(thumbs).toHaveLength(4);
		expect(thumbs[0]!.querySelector('img')).toHaveAttribute('src', '/a.jpg');
		expect(thumbs[1]!.querySelector('svg')).not.toBeNull();
		expect(thumbs[0]).toHaveAttribute('aria-hidden', 'true');
	});
});

describe('RecordList: how a row opens', () => {
	it('is a link named by the row’s title when the module gives it somewhere to go', () => {
		mount({ linked: true });
		expect(screen.getByRole('link', { name: '4. Banksia' })).toHaveAttribute('href', '/property/4');
	});

	it('opens a detail beside the list, and marks the open row', async () => {
		mount({ opening: true });
		const button = screen.getByRole('button', { name: 'Open 5. Coolabah' });
		expect(button).not.toHaveAttribute('aria-current');
		await fireEvent.click(button);
		expect(screen.getByRole('button', { name: 'Open 5. Coolabah' })).toHaveAttribute('aria-current', 'true');
		expect(screen.getByRole('button', { name: 'Open 4. Banksia' })).not.toHaveAttribute('aria-current');
	});

	it('leaves a control in a module’s own cell its own', async () => {
		const { probe } = mount({ opening: true, withCell: true });
		await fireEvent.click(screen.getByRole('button', { name: 'Run 3. Ashgrove' }));
		expect(probe('ran')).toBe('3');
	});

	it('keeps row actions operable on a phone without opening the row', async () => {
		const { probe } = mount({ layout: 'phone', opening: true, withActions: true });
		await fireEvent.click(screen.getByRole('button', { name: 'Run 3. Ashgrove' }));
		expect(probe('ran')).toBe('3');
		expect(screen.getByRole('button', { name: 'Open 3. Ashgrove' })).not.toHaveAttribute('aria-current');
	});

	it('says so when there are no rows', () => {
		mount({ rows: [] });
		expect(screen.getByText('No properties')).toBeInTheDocument();
	});
});

describe('list layout by the list’s own width', () => {
	it('keeps the narrow tracks for a list beside a ContextColumn at 1280px with the rail open', async () => {
		const { listLayout } = await import('#lib/components/ui/ledger/look.js');
		// 1280 window, 248px rail, 360px column: godswood measured 588px of list.
		expect(listLayout(588)).toBe('narrow');
		expect(listLayout(479)).toBe('phone');
		expect(listLayout(390)).toBe('phone');
		expect(listLayout(1200)).toBe('wide');
		expect(listLayout(0)).toBe('narrow');
	});
});

describe('lanes by the list’s own width', () => {
	it('splits a wide list into as many lanes as hold their minimum, and never a lane of under four rows', async () => {
		const { laneCount } = await import('#lib/components/ui/ledger/look.js');
		// A name and one value: 40rem a lane. 2550px of frame is about 143rem.
		expect(laneCount(143 * 16, 2, 20)).toBe(3);
		expect(laneCount(90 * 16, 2, 20)).toBe(2);
		expect(laneCount(60 * 16, 2, 20)).toBe(1);
		expect(laneCount(143 * 16, 2, 9)).toBe(2);
		expect(laneCount(143 * 16, 2, 3)).toBe(1);
		// Six columns need 69rem a lane: two from 139rem, one below.
		expect(laneCount(143 * 16, 6, 20)).toBe(2);
		expect(laneCount(120 * 16, 6, 20)).toBe(1);
		expect(laneCount(0, 2, 20)).toBe(1);
	});
});

describe('RecordList: a cell follows its row', () => {
	const figures = (c: HTMLElement) =>
		[...c.querySelectorAll<HTMLElement>('[data-probe="figure"]')].map((s) => s.textContent);

	it('redraws a cell of the consumer’s own markup when the rows are replaced by new objects', async () => {
		const { container, rerender } = render(Harness, { props: { rows: ROWS, figureCell: true } });
		expect(figures(container)).toEqual(['812000', '575000', '430000', '698000']);
		await rerender({ rows: ROWS.map((r) => ({ ...r, value: r.value + 1 })), figureCell: true });
		expect(figures(container)).toEqual(['812001', '575001', '430001', '698001']);
	});

	it('redraws a cell when a row’s figure is changed in place', async () => {
		const { container } = render(Harness, { props: { rows: ROWS, figureCell: true, mutable: true } });
		await fireEvent.click(screen.getByRole('button', { name: 'Bump' }));
		expect(figures(container)).toEqual(['812001', '575001', '430001', '698001']);
	});

	it.each(['phone', 'narrow', 'wide'] as const)('redraws a grouped, sorted %s list, text and cell alike', async (layout) => {
		const props = { figureCell: true, grouped: true, layout, totalLabel: 'All' };
		const { container, rerender } = render(Harness, { props: { rows: ROWS, ...props } });
		const next = ROWS.map((r) => ({ ...r, value: r.value + 1 }));
		await rerender({ rows: next, ...props });
		expect(container.textContent).toContain('$812,001');
		if (layout !== 'phone') expect(figures(container)).toContain('812001');
		expect(container.textContent).not.toContain('$812,000');
	});

	it('redraws under a sort the viewer chose, rows reordered by the new figures', async () => {
		const props = { figureCell: true };
		const { container, rerender } = render(Harness, { props: { rows: ROWS, ...props } });
		await fireEvent.click(screen.getByRole('button', { name: /Value/ }));
		await rerender({ rows: ROWS.map((r) => ({ ...r, value: 1_000_000 - r.value })), ...props });
		expect(figures(container)).toEqual(['570000', '425000', '302000', '188000']);
	});
});
