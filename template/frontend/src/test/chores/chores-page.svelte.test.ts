/** A run history that could not be read is said, never shown as none (self-test only). */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ GET: vi.fn() }));

vi.mock('#lib/api/index.js', async () => ({
	...(await import('#lib/api/error.js')),
	api: { GET: fake.GET, POST: vi.fn() },
	toastApiError: vi.fn()
}));

import Shell from './Shell.svelte';

const CHORE = {
	name: 'sweep',
	purpose: 'Sweeps.',
	schedule: null,
	period_seconds: 3600,
	next_due: null,
	last_run: null
};

it('says a run history that could not be read, with a retry', async () => {
	// A wide screen, where the run history is a column and not a closed sheet.
	vi.mocked(window.matchMedia).mockImplementation(
		(query: string) =>
			({
				matches: query.startsWith('(min-width'),
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}) as unknown as MediaQueryList
	);
	let down = true;
	fake.GET.mockImplementation(async (path: string) => {
		if (path === '/api/chores/') return { data: [CHORE] };
		return down ? { error: { error: 'network_error' } } : { data: [] };
	});
	render(Shell);
	const retry = await screen.findByRole('button', { name: 'Try again' });
	expect(screen.queryByText('No runs recorded.')).toBeNull();

	down = false;
	await fireEvent.click(retry);
	expect(await screen.findByText('No runs recorded.')).toBeInTheDocument();
});
