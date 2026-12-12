// A table edited in place: click a cell and type, Enter or Tab saves the row,
// Esc cancels, the blank row at the foot adds, and the row menu edits,
// duplicates and deletes. One save per row; a refusal returns to the row.
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/svelte';
import Fixture from './editable-table.svelte';

const cell = (r: number, c: number) => document.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)!;
const draftCell = (c: number) => document.querySelector<HTMLElement>(`[data-draft][data-c="${c}"]`)!;
const editor = (name: string) => screen.getByRole('textbox', { name });
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(el, { key: k, ...init });
const rightClick = (el: Element) =>
	el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 4, clientY: 4 }));

describe('EditableTable', () => {
	it("startAdd, from a page's own Add button, opens the foot row with its first editor focused", async () => {
		render(Fixture, { log: [] });
		await fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
		await waitFor(() => expect(editor('Name')).toHaveFocus());
		expect(draftCell(0)).toContainElement(editor('Name'));
	});

	it('edits a cell by click, saves the whole row once on Enter', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		await fireEvent.click(cell(0, 0));
		const name = editor('Name') as HTMLInputElement;
		expect(name).toHaveFocus();
		await fireEvent.input(name, { target: { value: 'Oat milk' } });
		await key(name, 'Enter');
		await waitFor(() => expect(log).toHaveLength(1));
		expect(log[0]).toEqual(['update', 1, { name: 'Oat milk', price: 3.5, due: '2026-12-01', kind: 'a', paid: false }]);
		await waitFor(() => expect(cell(0, 0)).toHaveTextContent('Oat milk'));
		expect(cell(0, 0)).toHaveFocus();
	});

	it('starts editing on a typed character and replaces the cell', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		cell(0, 0).focus();
		await key(cell(0, 0), 'Z');
		await waitFor(() => expect((editor('Name') as HTMLInputElement).value).toBe('Z'));
	});

	it('Tab moves between editors of the row and saves once when it leaves the row', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		await fireEvent.click(cell(0, 0));
		await key(editor('Name'), 'Tab');
		await waitFor(() => expect(editor('Price')).toHaveFocus());
		await fireEvent.input(editor('Price'), { target: { value: '$5.25' } });
		await key(editor('Price'), 'Tab');
		await key(screen.getByLabelText('Due'), 'Tab');
		await key(screen.getByLabelText('Kind'), 'Tab');
		await key(screen.getByLabelText('Paid'), 'Tab');
		await waitFor(() => expect(log).toHaveLength(1));
		expect((log[0] as any)[2].price).toBe(5.25);
		await waitFor(() => expect(cell(1, 0)).toHaveFocus());
	});

	it('Shift+Tab goes back, and an unchanged row saves nothing', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		await fireEvent.click(cell(0, 1));
		await key(editor('Price'), 'Tab', { shiftKey: true });
		await waitFor(() => expect(editor('Name')).toHaveFocus());
		await key(editor('Name'), 'Enter');
		expect(log).toEqual([]);
	});

	it('Esc cancels the edit and keeps the old value', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		await fireEvent.click(cell(0, 0));
		await fireEvent.input(editor('Name'), { target: { value: 'Nope' } });
		await key(editor('Name'), 'Escape');
		expect(log).toEqual([]);
		expect(cell(0, 0)).toHaveTextContent('Milk');
		expect(cell(0, 0)).toHaveFocus();
		expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
	});

	it('moves between cells with the arrow keys', async () => {
		render(Fixture, { log: [] });
		cell(0, 0).focus();
		await key(cell(0, 0), 'ArrowRight');
		expect(cell(0, 1)).toHaveFocus();
		await key(cell(0, 1), 'ArrowDown');
		expect(cell(1, 1)).toHaveFocus();
		await key(cell(1, 1), 'ArrowLeft');
		await key(cell(1, 0), 'ArrowUp');
		expect(cell(0, 0)).toHaveFocus();
	});

	it('the blank row at the foot adds a record', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		await fireEvent.click(draftCell(0));
		await fireEvent.input(editor('Name'), { target: { value: 'Eggs' } });
		await key(editor('Name'), 'Enter');
		await waitFor(() => expect(log).toHaveLength(1));
		expect(log[0]).toEqual(['create', { name: 'Eggs', price: null, due: null, kind: null, paid: false }]);
		await waitFor(() => expect(screen.getAllByTestId('editable-row')).toHaveLength(3));
		expect(screen.getByTestId('row-draft')).toHaveTextContent('Add item');
	});

	it('a blank add row saves nothing; a missing required value stays open with its error', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		await fireEvent.click(draftCell(0));
		await key(editor('Name'), 'Enter');
		expect(log).toEqual([]);
		await fireEvent.click(cell(0, 0));
		await fireEvent.input(editor('Name'), { target: { value: '' } });
		await key(editor('Name'), 'Enter');
		expect(await screen.findByRole('alert')).toHaveTextContent('Name is required');
		expect(editor('Name')).toBeInTheDocument();
		expect(log).toEqual([]);
	});

	it('a refused save returns the typed values and the reason to the row', async () => {
		const log: unknown[] = [];
		render(Fixture, { log, fail: true });
		await fireEvent.click(cell(0, 0));
		await fireEvent.input(editor('Name'), { target: { value: 'Bread' } });
		await key(editor('Name'), 'Enter');
		expect(await screen.findByRole('alert')).toHaveTextContent('Name already exists');
		await waitFor(() => expect((editor('Name') as HTMLInputElement).value).toBe('Bread'));
	});

	it('a click on a checkbox cell toggles it into the row', async () => {
		render(Fixture, { log: [] });
		await fireEvent.click(cell(0, 4));
		await waitFor(() => expect(screen.getByLabelText('Paid')).toBeChecked());
	});

	it('right-click gives Edit, Duplicate and Delete from one menu for the whole table', async () => {
		const log: unknown[] = [];
		render(Fixture, { log });
		rightClick(cell(1, 0));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Duplicate' }));
		await waitFor(() => expect(log).toHaveLength(1));
		expect(log[0]).toEqual(['create', { name: 'Bread', price: 4, due: null, kind: 'b', paid: true }]);

		rightClick(cell(0, 2));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
		await waitFor(() => expect(editor('Name')).toHaveFocus());
		await key(editor('Name'), 'Escape');

		rightClick(cell(0, 0));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
		await waitFor(() => expect(log.at(-1)).toEqual(['delete', 1]));
		expect(document.querySelectorAll('[data-slot="context-menu-trigger"]')).toHaveLength(1);
	});

	it('the ⋯ button opens the same menu, and the header and add row open none', async () => {
		render(Fixture, { log: [] });
		await fireEvent.click(within(screen.getAllByTestId('editable-row')[0]!).getByRole('button', { name: 'item actions' }));
		expect(await screen.findByRole('menuitem', { name: 'Duplicate' })).toBeInTheDocument();
		await key(document.activeElement ?? document.body, 'Escape');
		await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
		rightClick(draftCell(0));
		await new Promise((r) => setTimeout(r, 50));
		expect(screen.queryByRole('menu')).toBeNull();
	});
});
