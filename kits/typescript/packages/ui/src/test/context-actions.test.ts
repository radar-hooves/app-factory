// One MenuAction list drives the right-click menu and the row dropdown; the
// menu opens by right-click, touch long-press and Shift+F10 / the ContextMenu key.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import Fixture from './context-actions.svelte';

const open = () => screen.queryByRole('menu');
afterEach(() => vi.useRealTimers());

describe('ContextActions', () => {
	it('opens on right-click and replaces the browser menu', async () => {
		render(Fixture, { log: [] });
		const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
		screen.getByTestId('row').dispatchEvent(e);
		await waitFor(() => expect(open()).toBeInTheDocument());
		expect(e.defaultPrevented).toBe(true);
		expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
		expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveAttribute('data-disabled');
		expect(screen.getByRole('menuitem', { name: 'Move to' })).toBeInTheDocument();
		expect(document.querySelector('[data-slot="context-menu-separator"]')).not.toBeNull();
	});

	it('opens on a touch long-press, not on a short tap', async () => {
		vi.useFakeTimers();
		render(Fixture, { log: [] });
		const row = screen.getByTestId('row');
		await fireEvent.pointerDown(row, { pointerType: 'touch', clientX: 3, clientY: 3 });
		vi.advanceTimersByTime(300);
		await fireEvent.pointerUp(row, { pointerType: 'touch' });
		vi.advanceTimersByTime(800);
		expect(open()).toBeNull();
		await fireEvent.pointerDown(row, { pointerType: 'touch', clientX: 3, clientY: 3 });
		vi.advanceTimersByTime(750);
		await vi.waitFor(() => expect(open()).toBeInTheDocument());
	});

	it.each([
		['Shift+F10', { key: 'F10', shiftKey: true }],
		['the ContextMenu key', { key: 'ContextMenu' }]
	])('opens from the keyboard with %s', async (_, key) => {
		render(Fixture, { log: [] });
		const row = screen.getByTestId('row');
		row.focus();
		await fireEvent.keyDown(row, key);
		await waitFor(() => expect(open()).toBeInTheDocument());
	});

	it('leaves the browser menu on a link, a field and selected text, and on the page', async () => {
		render(Fixture, { log: [] });
		for (const el of [screen.getByRole('link'), screen.getByLabelText('note'), screen.getByTestId('plain')]) {
			const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
			el.dispatchEvent(e);
			expect(e.defaultPrevented).toBe(false);
		}
		const text = screen.getByTestId('row').firstChild!;
		const range = document.createRange();
		range.selectNodeContents(text);
		window.getSelection()!.removeAllRanges();
		window.getSelection()!.addRange(range);
		const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
		text.parentElement!.dispatchEvent(e);
		expect(e.defaultPrevented).toBe(false);
		window.getSelection()!.removeAllRanges();
		expect(open()).toBeNull();
	});

	it('runs an item, opens a sub-menu, and confirms a destructive item before acting', async () => {
		const log: string[] = [];
		render(Fixture, { log });
		screen.getByTestId('row').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
		expect(log).toEqual(['edit']);

		screen.getByTestId('row').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Move to' }));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Archive' }));
		expect(log).toEqual(['edit', 'archive']);

		screen.getByTestId('row').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
		expect(log).toEqual(['edit', 'archive']);
		await fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(log).toEqual(['edit', 'archive']);

		screen.getByTestId('row').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
		expect(log).toEqual(['edit', 'archive', 'delete']);
	});

	it('shows the same list in the row dropdown', async () => {
		render(Fixture, { log: [] });
		await fireEvent.pointerDown(screen.getByRole('button', { name: 'Row actions' }), { button: 0, pointerType: 'mouse', ctrlKey: false });
		for (const name of ['Edit', 'Move to', 'Duplicate', 'Delete'])
			expect(await screen.findByRole('menuitem', { name })).toBeInTheDocument();
	});
});
