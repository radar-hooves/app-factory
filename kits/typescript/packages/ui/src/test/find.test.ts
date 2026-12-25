/** Find: views, many-valued fields, applied filters and saved searches. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';

import Find from '#lib/components/ui/find/find.svelte';

const fields = [
	{
		key: 'category',
		label: 'Category',
		options: [
			{ key: 'a', label: 'Rates', active: true, count: 4 },
			{ key: 'b', label: 'Water', active: true, count: 2 },
			{ key: 'c', label: 'Repairs', active: true },
			{ key: 'd', label: 'Insurance', active: false, count: 9 }
		]
	}
];
const saved = [
	{ id: 'one', label: 'This month', active: true },
	{ id: 'two', label: 'Last year' }
];
const open = (el: HTMLElement) => fireEvent.click(el);

describe('Find at its simplest', () => {
	it('is a search box and nothing else', () => {
		render(Find, {});
		expect(screen.getByRole('searchbox')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /Clear|Save/ })).toBeNull();
		expect(screen.queryByRole('radio')).toBeNull();
		expect(document.querySelector('ul,[data-slot="find-field"]')).toBeNull();
	});
});

describe('a many-valued field', () => {
	it('names what is picked while closed, in full for a screen reader', () => {
		render(Find, { fields });
		const control = screen.getByRole('button', { name: 'Category: Rates, Water, Repairs' });
		expect(control).toHaveTextContent('Rates, Water +1');
	});

	it('shows each count and tick, finds by typing, and stays open while ticking', async () => {
		const onfield = vi.fn();
		render(Find, { fields, onfield });
		await open(screen.getByRole('button', { name: /^Category/ }));
		const options = await screen.findAllByRole('option');
		expect(options.map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'true', 'true', 'false']);
		expect(options[3]).toHaveTextContent('Insurance 9');
		await fireEvent.input(screen.getByRole('combobox'), { target: { value: 'insu' } });
		await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
		await fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
		await waitFor(() => expect(onfield).toHaveBeenCalledWith('category', 'd'));
		await fireEvent.click(screen.getByRole('option'));
		expect(onfield).toHaveBeenCalledTimes(2);
		expect(screen.getByRole('listbox')).toBeInTheDocument();
	});

	it('says when nothing matches', async () => {
		render(Find, { fields });
		await open(screen.getByRole('button', { name: /^Category/ }));
		await fireEvent.input(await screen.findByRole('combobox'), { target: { value: 'zzz' } });
		expect(await screen.findByText('No match')).toBeInTheDocument();
	});
});

describe('views', () => {
	const views = [
		{ key: 'owned', label: 'Owned', active: true, count: 3 },
		{ key: 'sold', label: 'Sold', active: false, count: 1 }
	];

	it('keeps one on and reports the other', async () => {
		const onview = vi.fn();
		render(Find, { views, onview });
		const [owned, sold] = screen.getAllByRole('radio');
		expect(owned).toHaveAttribute('aria-checked', 'true');
		expect(sold).toHaveTextContent('Sold 1');
		await fireEvent.click(owned!);
		expect(onview).not.toHaveBeenCalled();
		await fireEvent.click(sold!);
		expect(onview).toHaveBeenCalledWith('sold');
	});

	it('is not a filter: nothing to clear', () => {
		render(Find, { views, onclear: () => {} });
		expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
	});
});

describe('applied filters and the page’s own conditions', () => {
	it('lists each in words and takes one off by itself', async () => {
		const onunapply = vi.fn();
		render(Find, {
			applied: [
				{ key: 'amount', label: 'Amount over 100' },
				{ key: 'payee', label: 'Payee is not Acme' }
			],
			onunapply,
			onclear: () => {}
		});
		expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Payee is not Acme' }));
		expect(onunapply).toHaveBeenCalledExactlyOnceWith('payee');
	});

	it('draws what the page gives it', () => {
		render(Find, { children: createRawSnippet(() => ({ render: () => '<p>Amount between</p>' })) });
		expect(screen.getByText('Amount between')).toBeInTheDocument();
	});
});

describe('saved searches', () => {
	it('marks the one showing', () => {
		render(Find, { saved });
		expect(screen.getByRole('button', { name: 'This month' })).toHaveAttribute('aria-current', 'true');
		expect(screen.getByRole('button', { name: 'Last year' })).not.toHaveAttribute('aria-current');
	});

	it('asks before deleting', async () => {
		const onremove = vi.fn();
		render(Find, { saved, onremove });
		await fireEvent.click(screen.getByRole('button', { name: 'Remove Last year' }));
		let dialog = await screen.findByRole('alertdialog');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
		expect(onremove).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove Last year' }));
		dialog = await screen.findByRole('alertdialog');
		expect(dialog).toHaveTextContent('Delete “Last year”?');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
		expect(onremove).toHaveBeenCalledExactlyOnceWith('two');
	});

	async function menu(label: string, item: string) {
		const trigger = screen.getByRole('button', { name: `Actions for ${label}` });
		await fireEvent.keyDown(trigger, { key: 'Enter' });
		await fireEvent.click(await screen.findByRole('menuitem', { name: item }));
	}

	it('renames from the row’s menu, never onto another’s name', async () => {
		const onrename = vi.fn();
		render(Find, { saved, onrename, onremove: () => {} });
		await menu('Last year', 'Rename');
		const box = await screen.findByRole('textbox', { name: 'New name for Last year' });
		await waitFor(() => expect(box).toHaveFocus());
		await fireEvent.input(box, { target: { value: 'this month' } });
		expect(screen.getByText('Another saved search has that name.')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled();
		await fireEvent.input(box, { target: { value: 'Year before' } });
		await fireEvent.submit(box.closest('form')!);
		expect(onrename).toHaveBeenCalledExactlyOnceWith('two', 'Year before');
	});

	it('leaves a rename on Escape', async () => {
		const onrename = vi.fn();
		render(Find, { saved, onrename });
		await menu('Last year', 'Rename');
		await fireEvent.keyDown(await screen.findByRole('textbox', { name: /New name/ }), { key: 'Escape' });
		expect(screen.queryByRole('textbox', { name: /New name/ })).toBeNull();
		expect(onrename).not.toHaveBeenCalled();
	});

	it('asks before deleting from the menu', async () => {
		const onremove = vi.fn();
		render(Find, { saved, onremove, onrename: () => {} });
		await menu('Last year', 'Delete');
		const dialog = await screen.findByRole('alertdialog');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
		expect(onremove).toHaveBeenCalledExactlyOnceWith('two');
	});

	it('puts the keyboard in the name box, and back after saving or Escape', async () => {
		render(Find, { onsave: () => {}, query: 'rates' });
		for (const leave of ['submit', 'escape']) {
			await fireEvent.click(screen.getByRole('button', { name: 'Save this search' }));
			const box = screen.getByRole('textbox', { name: 'Name this search' });
			await waitFor(() => expect(box).toHaveFocus());
			await fireEvent.input(box, { target: { value: 'Mine' } });
			if (leave === 'submit') await fireEvent.submit(box.closest('form')!);
			else await fireEvent.keyDown(box, { key: 'Escape' });
			await waitFor(() => expect(screen.getByRole('button', { name: 'Save this search' })).toHaveFocus());
		}
	});

	it('says a taken name replaces that search, and passes which', async () => {
		const onsave = vi.fn();
		render(Find, { saved, onsave, query: 'rates' });
		await fireEvent.click(screen.getByRole('button', { name: 'Save this search' }));
		const box = screen.getByRole('textbox', { name: 'Name this search' });
		await fireEvent.input(box, { target: { value: 'last year' } });
		expect(screen.getByText('Replaces the saved search “Last year”.')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
		expect(onsave).toHaveBeenCalledExactlyOnceWith('Last year', 'two');
	});
});
