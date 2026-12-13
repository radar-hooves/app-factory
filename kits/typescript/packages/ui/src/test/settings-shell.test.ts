/**
 * Behaviour proof for the settings destination
 * (rules-library/core/verification.md §"Behaviour vs Appearance").
 *
 * The claims here are about what is in the accessibility tree and which row is
 * marked as the page, because that is what a reader and a screen reader
 * actually get. The rail's GEOMETRY and the page's free columns are measured
 * with a real layout in `harness/drive.mjs`; jsdom has no layout.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import Harness from './settings-shell.svelte';
import SettingsShell from '#lib/components/ui/settings-shell/settings-shell.svelte';
import { windowWidth } from './window-width.js';

beforeEach(() => windowWidth(100));

const list = () => screen.getByRole('navigation', { name: 'Settings sections' });

describe('SettingsShell — the section list', () => {
	it('renders each group behind its own eyebrow, in source order', () => {
		render(Harness, { props: { currentPath: '/settings/users' } });
		const nav = list();

		// The eyebrow is the package's own nav-group heading, so a settings group
		// and a rail group are the same treatment rather than two near-copies.
		const headings = [...nav.querySelectorAll('.ds-nav-heading')].map((h) => h.textContent);
		expect(headings).toEqual(['This company', 'About']);
	});

	it('drops a group with no sections rather than stubbing a row that leads nowhere', () => {
		// The app has no personal settings yet. It leaves the group in its list;
		// `toGroups` drops it, so nothing renders and nothing has to be commented
		// out and remembered later.
		render(Harness, { props: { currentPath: '/settings/users', personal: false } });
		expect([...list().querySelectorAll('.ds-nav-heading')].map((h) => h.textContent)).not.toContain(
			'Yours'
		);
	});

	it('renders the personal group the moment it has a section', () => {
		render(Harness, { props: { currentPath: '/settings/users', personal: true } });
		expect([...list().querySelectorAll('.ds-nav-heading')].map((h) => h.textContent)).toEqual([
			'Yours',
			'This company',
			'About'
		]);
		expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute(
			'href',
			'/settings/profile'
		);
	});

	it('marks the current row as the page, and only that row', () => {
		render(Harness, { props: { currentPath: '/settings/users' } });
		const current = [...list().querySelectorAll('a[aria-current="page"]')];
		expect(current.map((a) => a.getAttribute('href'))).toEqual(['/settings/users']);
	});

	it('reads the active row as the rail does — the leading edge, not colour alone', () => {
		// WCAG 1.4.1: the tint and weight are colour and would be all a
		// colour-blind reader got. The edge bar is the redundant signal, and it is
		// the rail's own element rather than a second one drawn here.
		render(Harness, { props: { currentPath: '/settings/users' } });
		const row = list().querySelector('a[aria-current="page"]');
		expect(row).toHaveAttribute('data-active', 'true');
		expect(row?.querySelector('.ds-nav-indicator')).toBeInTheDocument();
	});

	it('keeps the section lit on a page beneath it', () => {
		render(Harness, { props: { currentPath: '/settings/users/new' } });
		expect(
			[...list().querySelectorAll('a[aria-current="page"]')].map((a) => a.getAttribute('href'))
		).toEqual(['/settings/users']);
	});

	it('does not light a section on a path that merely starts with its name', () => {
		// The segment boundary `matchesPrefix` enforces. Without it
		// `/settings/users-archive` would light Users, and a reader would be told
		// they are somewhere they are not.
		render(Harness, { props: { currentPath: '/settings/users-archive' } });
		expect(list().querySelectorAll('a[aria-current="page"]')).toHaveLength(0);
	});

	it('carries no "Settings" heading of its own', () => {
		// The shell's bar names the section (2026.9.16). A heading here is the
		// same word twice, one above the other.
		render(Harness, { props: { currentPath: '/settings/users' } });
		expect(
			[...list().querySelectorAll('.ds-nav-heading')].map((h) => h.textContent?.toLowerCase())
		).not.toContain('settings');
	});

});

describe('SettingsShell — in the rail', () => {
	it('puts the sections in the rail in place of the app nav, under one row back to the app', () => {
		render(Harness, { props: { currentPath: '/settings/users' } });
		const rail = document.querySelector('.ds-shell-rail')!;
		expect(rail).toContainElement(list());
		expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull();

		const back = within(list()).getByRole('link', { name: 'Back to Harness' });
		expect(back).toHaveAttribute('href', '/');
		expect(list().querySelector('a')).toBe(back);
		expect(within(list()).queryAllByRole('link', { name: /^Back/ })).toHaveLength(1);
	});

	it('registers no pane and draws no panel frame, so the page keeps its own columns', () => {
		render(Harness, { props: { currentPath: '/settings/users' } });
		expect(document.querySelector('.ds-page-pane')).toBeNull();
		expect(document.querySelector('.ds-page[data-page="panel"]')).toBeNull();
		expect(screen.queryByTestId('ds-page-pane-open')).toBeNull();
		const main = document.querySelector('[data-slot="page-main"]')!;
		expect(main.textContent).toContain('Who can sign in');
		expect(main.querySelector('nav')).toBeNull();
	});

	it('names where the reader is in the bar', () => {
		render(Harness, { props: { currentPath: '/settings/users' } });
		expect(screen.getByTestId('ds-shell-location')).toHaveTextContent('Settings Users');
	});

	it('names the destination alone on a path that is no section', () => {
		render(Harness, { props: { currentPath: '/settings/users-archive' } });
		expect(screen.getByTestId('ds-shell-location')).toHaveTextContent(/^\s*Settings\s*$/);
	});

	it('gives the rail back to the app nav when it unmounts', async () => {
		const { rerender } = render(Harness, { props: { currentPath: '/overview', open: true } });
		expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull();
		await rerender({ currentPath: '/overview', open: false });
		expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
		expect(screen.queryByRole('navigation', { name: 'Settings sections' })).toBeNull();
	});

	it('keeps the sections in the rail below 64rem, with no sheet and no bar action', () => {
		windowWidth(50);
		render(Harness, { props: { currentPath: '/settings/users' } });
		expect(list()).toBeInTheDocument();
		expect(screen.queryByTestId('ds-page-pane-open')).toBeNull();
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('drives the same rail by state: buttons for sections, the back row still a link', async () => {
		render(Harness, { props: { stateful: true } });
		const nav = list();
		expect(within(nav).getByRole('link', { name: 'Back to Harness' })).toHaveAttribute('href', '/');
		expect(within(nav).getByRole('button', { name: 'Users' })).toHaveAttribute('aria-current', 'true');
		expect(screen.getByTestId('ds-shell-location')).toHaveTextContent('Settings Users');

		await fireEvent.click(within(nav).getByRole('button', { name: 'Delegation limits' }));
		expect(within(nav).getByRole('button', { name: 'Delegation limits' })).toHaveAttribute(
			'aria-current',
			'true'
		);
		expect(screen.getByTestId('ds-shell-location')).toHaveTextContent('Settings Delegation limits');
	});
});

describe('SettingsShell — with no shell', () => {
	// A desktop window or an element has no AppShell to host the pane, so the
	// destination draws the same panel frame itself rather than stacking.
	it('draws the panel frame in place: the sections in its pane, the section beside it', () => {
		render(SettingsShell, {
			props: {
				sections: [{ items: [{ label: 'Users', href: '/settings/users' }] }],
				currentPath: '/settings/users',
				children: createRawSnippet(() => ({ render: () => '<p>Who can sign in</p>' }))
			}
		});
		const frame = document.querySelector('.ds-page[data-page="panel"]');
		expect(frame).not.toBeNull();
		expect(frame!.querySelector('.ds-page-pane')).toContainElement(list());
		expect(frame!.querySelector('.ds-page-main')?.textContent).toContain('Who can sign in');
	});
});
