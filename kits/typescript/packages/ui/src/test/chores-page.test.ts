/** `ChoresPage`'s contract with app-slices' chores routes: what it reads, asks and shows. */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'svelte-sonner';

import { choresPages } from '#lib/components/chores/index.js';
import ChoresPage from '#lib/components/chores/chores-page.svelte';
import Shell from './chores-page.svelte';

vi.mock('svelte-sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const RUN = {
	id: '0198a8c2-0000-7000-8000-000000000001',
	trigger: 'hand',
	actor: 'sam',
	started_at: '2026-12-12T02:00:00Z',
	outcome: 'succeeded',
	note: 'removed 3 files'
};

const CHORE = {
	name: 'sweep-orphans',
	purpose: 'Remove files nothing refers to',
	period_seconds: 3600,
	schedule: null,
	next_due: '2026-12-12T03:00:00Z',
	last_run: RUN
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const send = vi.fn<typeof fetch>();
const urls = () => send.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);

function listing(chores: unknown[], act: () => Response = () => reply(RUN)) {
	send.mockImplementation(async (url, init) => {
		if (init?.method === 'POST') return act();
		return reply(url === '/api/chores/' ? chores : [RUN]);
	});
}

const admin = { apiRoot: '/api', fetch: send, can: () => true };

beforeEach(() => {
	send.mockReset();
	vi.mocked(toast.error).mockClear();
});

describe('the chores page', () => {
	it('is the part\'s page group, serving /settings/chores', () => {
		expect(choresPages.chores!.component).toBe(ChoresPage);
	});

	it('lists each chore with its period, next due and last run', async () => {
		listing([CHORE]);
		render(ChoresPage, admin);

		expect(await screen.findByTestId('chore-select')).toHaveTextContent('Sweep orphans');
		expect(screen.getAllByText('Remove files nothing refers to')).toHaveLength(2);
		expect(screen.getByTestId('chore-period').textContent).toBe('Every hour');
		expect(screen.getByTestId('chore-next-due').textContent).toMatch(/12 Dec 2026/);
		const last = screen.getByTestId('chore-last-run').textContent ?? '';
		expect(last).toContain('Succeeded');
		expect(last).toContain('by hand, sam');
		expect(last).not.toContain('removed 3 files');
		expect(screen.getByTestId('chore-item')).toHaveTextContent('removed 3 files');
	});

	it('shows the cron expression of a chore that runs at a time', async () => {
		listing([{ ...CHORE, period_seconds: null, schedule: '0 7 * * *' }]);
		render(ChoresPage, admin);

		expect((await screen.findByTestId('chore-period')).textContent?.trim()).toBe('Cron 0 7 * * *');
	});

	it('selects the first chore on load and shows its recent runs, and another on choosing it', async () => {
		listing([CHORE, { ...CHORE, name: 'tidy-cache', last_run: null }]);
		render(Shell, admin);

		const [first, second] = await screen.findAllByTestId('chore-select');
		expect(first!.getAttribute('aria-pressed')).toBe('true');
		await waitFor(() => expect(urls()).toContain('GET /api/chores/sweep-orphans/runs?limit=10'));

		await fireEvent.click(second!);
		await waitFor(() => expect(second!.getAttribute('aria-pressed')).toBe('true'));
		expect(first!.getAttribute('aria-pressed')).toBe('false');
		expect(urls()).toContain('GET /api/chores/tidy-cache/runs?limit=10');
	});

	it('offers Run now only to a caller who can write admin, and runs the chore', async () => {
		listing([CHORE]);
		const can = vi.fn(() => true);
		render(ChoresPage, { ...admin, can });
		await fireEvent.click(await screen.findByTestId('chore-run'));

		expect(can).toHaveBeenCalledWith('admin', true);
		await waitFor(() => expect(send).toHaveBeenCalledTimes(5));
		expect(urls()[2]).toBe('POST /api/chores/sweep-orphans/run');
		expect(toast.success).toHaveBeenCalledWith('Sweep orphans started');
	});

	it('says a chore already running is running', async () => {
		listing([CHORE], () => reply({}, 409));
		render(ChoresPage, admin);
		await fireEvent.click(await screen.findByTestId('chore-run'));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith('Already running', {
				description: 'Sweep orphans is running now.'
			})
		);
	});

	it('hides Run now from a read-only admin', async () => {
		listing([CHORE]);
		render(ChoresPage, { ...admin, can: (_: string, write?: boolean) => !write });

		await screen.findByTestId('chore-select');
		expect(screen.queryByTestId('chore-run')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Run Sweep orphans now' })).toBeNull();
	});

	it('says so when no chore is declared', async () => {
		listing([]);
		render(ChoresPage, admin);

		expect(await screen.findByText('No chores declared')).toBeTruthy();
	});

	it("reads under the app's API root, and hands a 401 to the app", async () => {
		send.mockResolvedValue(reply({ error: 'unauthorised', message: 'Sign in.' }, 401));
		const onunauthorized = vi.fn();
		render(ChoresPage, { ...admin, apiRoot: 'https://api.test/v1', onunauthorized });

		expect(await screen.findByText('Unauthorised: Sign in.')).toBeInTheDocument();
		expect(urls()).toEqual(['GET https://api.test/v1/chores/']);
		expect(onunauthorized).toHaveBeenCalled();
	});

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
		send.mockImplementation(async (url) => {
			if (url === '/api/chores/') return reply([CHORE]);
			if (down) throw new TypeError('down');
			return reply([]);
		});
		render(Shell, admin);
		const retry = await screen.findByRole('button', { name: 'Try again' });
		expect(screen.queryByText('No runs recorded.')).toBeNull();

		down = false;
		await fireEvent.click(retry);
		expect(await screen.findByText('No runs recorded.')).toBeInTheDocument();
	});
});
