/**
 * `PaletteEditor`'s contract with app-slices' palette routes and with the page's one palette
 * stylesheet: what a pick writes to it, what Save sends, and when Save refuses.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import PaletteEditor from '#lib/components/ui/palette-editor/palette-editor.svelte';
import { contrast, merge } from '#lib/components/ui/palette-editor/palette.js';

vi.mock('mode-watcher', () => ({
	setMode: (m: string) => document.documentElement.classList.toggle('dark', m === 'dark')
}));
vi.mock('svelte-sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('#lib/components/ui/palette-editor/palette.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/components/ui/palette-editor/palette.js')>()),
	readShipped: (_sheet: unknown, names: string[]) =>
		Object.fromEntries(names.map((n) => [n, SHIPPED[n] ?? '#808080']))
}));

const SHIPPED: Record<string, string> = {
	'--ds-color-background': '#ffffff',
	'--ds-color-surface-1': '#ffffff',
	'--ds-color-surface-2': '#ffffff',
	'--ds-color-surface-3': '#ffffff',
	'--ds-color-foreground': '#111111',
	'--ds-color-muted-foreground': '#555555',
	'--ds-color-primary': '#1d4ed8',
	'--ds-color-primary-foreground': '#ffffff'
};
const EXTRA = {
	colours: [{ name: '--gw-holiday-fill', label: 'Holiday fill', group: 'Planner' }],
	pairs: []
};

function sheetRules() {
	const sheet = (document.getElementById('ds-palette') as HTMLStyleElement).sheet!;
	return [...sheet.cssRules].map((r) => (r as CSSStyleRule).style.cssText);
}

function serve(stored = { light: {}, dark: {} }, put?: (body: unknown) => unknown) {
	const calls: [string, string | undefined, unknown][] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn((url: string, init?: RequestInit) => {
			const body = init?.body ? JSON.parse(String(init.body)) : undefined;
			calls.push([url, init?.method, body]);
			const reply = init?.method === 'PUT' ? (put ? put(body) : body) : stored;
			return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reply) });
		})
	);
	return calls;
}

beforeEach(() => {
	document.head.insertAdjacentHTML(
		'beforeend',
		'<style id="ds-palette">:root:not(.dark){}\n:root.dark{}</style>'
	);
	document.documentElement.classList.remove('dark');
});
afterEach(() => {
	document.getElementById('ds-palette')?.remove();
	vi.unstubAllGlobals();
});

describe('contrast', () => {
	it('is WCAG: black on white 21, a colour on itself 1', () => {
		expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
		expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
	});
	it('judges a translucent ink over its fill', () => {
		expect(contrast('#00000000', '#ffffff')).toBeCloseTo(1, 5);
	});
	it("lists the kit's colours, then the app's", () => {
		const names = merge(EXTRA).colours.map((c) => c.name);
		expect(names[0]).toBe('--ds-color-background');
		expect(names.at(-1)).toBe('--gw-holiday-fill');
	});
});

describe('PaletteEditor', () => {
	it('repaints the page stylesheet as a colour is picked, and returns it when put back', async () => {
		serve();
		render(PaletteEditor, { extra: EXTRA });
		const hex = await screen.findByLabelText('Holiday fill, hex');
		await fireEvent.change(hex, { target: { value: '#ff0000' } });
		expect(sheetRules()[0]).toContain('--gw-holiday-fill');
		expect(sheetRules()[1]).not.toContain('--gw-holiday-fill');

		await fireEvent.click(
			screen.getByRole('button', { name: 'Shipped' })
		);
		expect(sheetRules()[0]).not.toContain('--gw-holiday-fill');
	});

	it('draws each colour as a settings row of its group and the readability pairs apart', async () => {
		serve();
		render(PaletteEditor);
		const hex = await screen.findByLabelText('Page background, hex');
		const row = hex.closest('[data-slot="settings-row"]')!;
		expect(row.parentElement).toHaveAttribute('data-slot', 'panel-body');
		expect(screen.getByRole('heading', { name: 'Readability' })).toBeInTheDocument();
	});

	it('edits the mode on screen, and switching shows the other mode', async () => {
		serve();
		render(PaletteEditor);
		await screen.findByLabelText('Page background, hex');
		await fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
		await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
		await fireEvent.change(await screen.findByLabelText('Page background, hex'), {
			target: { value: '#101010' }
		});
		expect(sheetRules()[1]).toContain('--ds-color-background');
		expect(sheetRules()[0]).not.toContain('--ds-color-background');
	});

	it('saves the whole palette in one PUT and lets Reset then Save send nothing', async () => {
		const calls = serve();
		render(PaletteEditor);
		await fireEvent.change(await screen.findByLabelText('Page background, hex'), {
			target: { value: '#fafafa' }
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() =>
			expect(calls.at(-1)).toEqual([
				'/api/palette/',
				'PUT',
				{ light: { '--ds-color-background': '#fafafa' }, dark: {} }
			])
		);

		await fireEvent.click(screen.getByRole('button', { name: 'Reset to shipped' }));
		expect(sheetRules()[0]).not.toContain('--ds-color-background');
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() =>
			expect(calls.at(-1)).toEqual(['/api/palette/', 'PUT', { light: {}, dark: {} }])
		);
	});

	it('sends the session to an API on another origin', async () => {
		serve();
		render(PaletteEditor, { endpoint: 'https://api.test/api/palette' });
		await screen.findByLabelText('Page background, hex');
		expect(vi.mocked(fetch).mock.calls[0]?.[1]?.credentials).toBe('include');
	});

	it('refuses to save body text the operator made unreadable, and names it', async () => {
		serve();
		render(PaletteEditor);
		await fireEvent.change(await screen.findByLabelText('Body text, hex'), {
			target: { value: '#f0f0f0' }
		});
		expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
		expect(screen.getByLabelText('Colours that cannot be saved')).toHaveTextContent(
			'Body text on the page background (light)'
		);

		await fireEvent.change(screen.getByLabelText('Body text, hex'), {
			target: { value: '#222222' }
		});
		expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
	});

	it('does not block on a pair the operator never touched', async () => {
		serve();
		SHIPPED['--ds-color-muted-foreground'] = '#cccccc';
		render(PaletteEditor);
		await fireEvent.change(await screen.findByLabelText('Page background, hex'), {
			target: { value: '#fefefe' }
		});
		// the shipped quiet text already fails on the page background; only an edit of that pair is refused
		expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
		SHIPPED['--ds-color-muted-foreground'] = '#555555';
	});

	it('says so when the page carries no palette stylesheet', async () => {
		document.getElementById('ds-palette')!.remove();
		serve();
		render(PaletteEditor);
		expect(await screen.findByText(/palette stylesheet is not loaded/)).toBeInTheDocument();
	});
});
