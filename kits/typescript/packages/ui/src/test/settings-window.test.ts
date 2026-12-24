import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import SettingsWindow from '#lib/components/ui/settings-window/settings-window.svelte';
import House from '#lib/icons/house.svelte';
import General from './settings-window-general.svelte';
import Words from './settings-window-words.svelte';

const tauri = vi.hoisted(() => ({ inside: true, close: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => tauri.inside }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ close: tauri.close }) }));

const tabs = [
	{ id: 'general', label: 'General', icon: House, content: General },
	{ id: 'words', label: 'Words', icon: House, content: Words }
];

const open = () => render(SettingsWindow, { props: { tabs } });
const tab = (name: string) => screen.getByRole('tab', { name });
const selected = (name: string) => expect(tab(name)).toHaveAttribute('aria-selected', 'true');
const escape = (init: KeyboardEventInit = {}) =>
	fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', ...init });

beforeEach(() => {
	vi.restoreAllMocks();
	history.replaceState(null, '', location.pathname);
	localStorage.clear();
	tauri.inside = true;
	tauri.close.mockClear();
});

describe('SettingsWindow tabs', () => {
	it('takes its tabs from the declaration and mounts only the selected content', () => {
		open();
		expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual(['General', 'Words']);
		selected('General');
		expect(screen.getByRole('tabpanel')).toHaveTextContent('At login');
		expect(screen.queryByText('Words panel')).toBeNull();
	});

	it('opens at the hash', () => {
		location.hash = 'words';
		open();
		selected('Words');
		expect(screen.getByText('Words panel')).toBeInTheDocument();
	});

	it('follows a hash set from outside', async () => {
		open();
		location.hash = 'words';
		await waitFor(() => selected('Words'));
		expect(screen.queryByText('At login')).toBeNull();
	});

	it('moves a focused trigger with the hash, so returning focus selects nothing else', async () => {
		open();
		tab('General').focus();
		location.hash = 'words';
		await waitFor(() => expect(tab('Words')).toHaveFocus());
		selected('Words');
		await fireEvent.blur(window);
		await fireEvent.focus(window);
		await fireEvent.focus(document.activeElement!);
		selected('Words');
		expect(location.hash).toBe('#words');
	});

	it('leaves focus outside the tabs alone when the hash changes', async () => {
		open();
		const field = document.body.appendChild(document.createElement('input'));
		field.focus();
		location.hash = 'words';
		await waitFor(() => selected('Words'));
		expect(field).toHaveFocus();
		field.remove();
	});

	it('sets the hash on a click', async () => {
		open();
		await fireEvent.click(tab('Words'));
		await waitFor(() => selected('Words'));
		expect(location.hash).toBe('#words');
	});

	it.each(['nothing', '%E0%A4%A'])('falls back from the unknown hash %s', (hash) => {
		location.hash = hash;
		open();
		selected('General');
	});

	it('remembers the last tab seen', () => {
		location.hash = 'words';
		open().unmount();
		history.replaceState(null, '', location.pathname);
		open();
		selected('Words');
	});

	it('works when storage throws', () => {
		const denied = () => {
			throw new Error('denied');
		};
		vi.spyOn(localStorage, 'getItem').mockImplementation(denied);
		vi.spyOn(localStorage, 'setItem').mockImplementation(denied);
		open();
		selected('General');
	});

	it('still scrolls a new tab to the top when storage itself is denied', async () => {
		vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
			throw new Error('denied');
		});
		open();
		const body = document.querySelector('[data-slot="settings-window-body"]')!;
		body.scrollTop = 50;
		await fireEvent.click(tab('Words'));
		await waitFor(() => selected('Words'));
		await waitFor(() => expect(body.scrollTop).toBe(0));
	});

	it('scrolls a new tab to the top', async () => {
		open();
		const body = document.querySelector('[data-slot="settings-window-body"]')!;
		body.scrollTop = 50;
		await fireEvent.click(tab('Words'));
		await waitFor(() => expect(body.scrollTop).toBe(0));
	});

	it('draws a draggable header at the compact density', () => {
		open();
		const header = document.querySelector('header')!;
		expect(header).toHaveAttribute('data-tauri-drag-region', 'deep');
		expect(header.closest('[data-ds-density="compact"]')).not.toBeNull();
	});
});

describe('SettingsWindow Escape', () => {
	it('closes the window once', async () => {
		open();
		await escape();
		expect(tauri.close).toHaveBeenCalledTimes(1);
	});

	it('does nothing outside Tauri', async () => {
		tauri.inside = false;
		open();
		await escape();
		expect(tauri.close).not.toHaveBeenCalled();
	});

	it('leaves a key that is composing or already taken', async () => {
		open();
		await escape({ isComposing: true });
		const take = (event: Event) => event.preventDefault();
		document.body.addEventListener('keydown', take);
		await escape();
		document.body.removeEventListener('keydown', take);
		expect(tauri.close).not.toHaveBeenCalled();
	});

	it('leaves the Escape that ends a composition in WebKit', async () => {
		open();
		await escape({ keyCode: 229 });
		expect(tauri.close).not.toHaveBeenCalled();
	});

	it('closes an open select first, and the window on the next', async () => {
		location.hash = 'words';
		open();
		const trigger = screen.getByRole('button', { name: 'Language' });
		trigger.focus();
		await fireEvent.keyDown(trigger, { key: 'Enter' });
		await screen.findByRole('listbox');
		await escape();
		await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
		expect(tauri.close).not.toHaveBeenCalled();
		await escape();
		expect(tauri.close).toHaveBeenCalledTimes(1);
	});
});

describe('SettingsGroup', () => {
	it('is a region named by its heading, and unnamed without one', () => {
		open();
		expect(screen.getByRole('region', { name: 'Startup' })).toHaveClass('extra');
		expect(screen.getByRole('heading', { name: 'Startup' })).toBeInTheDocument();
		expect(screen.getAllByRole('region')).toHaveLength(1);
	});

	it('restyles from the box, leaving the row itself as it is anywhere else', () => {
		open();
		const [grouped, loose] = [...document.querySelectorAll('[data-slot="settings-row"]')];
		expect(grouped!.getAttribute('class')).toBe(loose!.getAttribute('class'));
		expect(loose!.closest('[data-slot="settings-group"]')).toBeNull();
	});
});
