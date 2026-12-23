import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Page from './+page.svelte';

const held = vi.hoisted(() => ({ entitlements: [] as string[] }));
const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));

vi.mock('#lib/auth.svelte.js', () => ({
	auth: {
		can: (module: string, write = false) =>
			write
				? held.entitlements.includes(`${module}:write`)
				: held.entitlements.includes(module) || held.entitlements.includes(`${module}:write`)
	}
}));

vi.mock('#lib/api/index.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/api/index.js')>()),
	api
}));

const CHORE = {
	name: 'sweep-orphans',
	purpose: 'Remove files nothing refers to',
	kind: 'operational',
	acts: true,
	autonomy: 'R1',
	period_seconds: 3600,
	schedule: null,
	mechanism: 'app scheduled job',
	escalation: 'escalate-once',
	next_due: '2026-12-12T03:00:00Z',
	last_run: {
		id: '0198a8c2-0000-7000-8000-000000000001',
		chore: 'sweep-orphans',
		trigger: 'hand',
		actor: 'paul',
		started_at: '2026-12-12T02:00:00Z',
		ended_at: '2026-12-12T02:00:05Z',
		outcome: 'succeeded',
		note: 'removed 3 files'
	}
};

function listing(chores: unknown[]) {
	api.GET.mockImplementation(async (path: string) =>
		path === '/api/chores/'
			? { data: chores, error: undefined }
			: { data: [CHORE.last_run], error: undefined }
	);
}

beforeEach(() => {
	api.GET.mockReset();
	api.POST.mockReset();
	held.entitlements = ['admin:write'];
});

describe('the chores page', () => {
	it('lists each chore with its period, next due and last run', async () => {
		listing([CHORE]);
		render(Page);

		expect(await screen.findByTestId('chore-select')).toHaveTextContent('sweep-orphans');
		expect(screen.getAllByText('Remove files nothing refers to')).toHaveLength(2);
		expect(screen.getByTestId('chore-period').textContent).toBe('Every hour');
		expect(screen.getByTestId('chore-next-due').textContent).toMatch(/12 Dec 2026/);
		const last = screen.getByTestId('chore-last-run').textContent ?? '';
		expect(last).toContain('Succeeded');
		expect(last).toContain('by hand, paul');
		expect(last).not.toContain('removed 3 files');
		expect(screen.getByTestId('chore-item')).toHaveTextContent('removed 3 files');
	});

	it('shows the cron expression of a chore that runs at a time', async () => {
		listing([{ ...CHORE, period_seconds: null, schedule: '0 7 * * *' }]);
		render(Page);

		expect((await screen.findByTestId('chore-period')).textContent?.trim()).toBe('Cron 0 7 * * *');
	});

	it('selects the first chore on load and shows its recent runs, and another on choosing it', async () => {
		const OTHER = { ...CHORE, name: 'tidy-cache', last_run: null };
		listing([CHORE, OTHER]);
		render(Page);

		const rows = await screen.findAllByTestId('chore-run-row');
		expect(rows).toHaveLength(1);
		expect(rows[0]).toHaveTextContent('Succeeded');
		expect(rows[0]).toHaveTextContent('by hand, paul');
		expect(rows[0]).toHaveTextContent('removed 3 files');
		expect(api.GET).toHaveBeenCalledWith('/api/chores/{name}/runs', {
			params: { path: { name: 'sweep-orphans' }, query: { limit: 10 } }
		});
		const [first, second] = screen.getAllByTestId('chore-select');
		expect(first!.getAttribute('aria-pressed')).toBe('true');

		await fireEvent.click(second!);
		await waitFor(() => expect(second!.getAttribute('aria-pressed')).toBe('true'));
		expect(first!.getAttribute('aria-pressed')).toBe('false');
		expect(api.GET).toHaveBeenCalledWith('/api/chores/{name}/runs', {
			params: { path: { name: 'tidy-cache' }, query: { limit: 10 } }
		});
	});

	it('offers Run now only to a caller who can write admin, and runs the chore', async () => {
		listing([CHORE]);
		api.POST.mockResolvedValue({ data: CHORE.last_run, error: undefined });
		render(Page);
		await fireEvent.click(await screen.findByTestId('chore-run'));

		expect(api.POST).toHaveBeenCalledWith('/api/chores/{name}/run', {
			params: { path: { name: 'sweep-orphans' } }
		});
		await waitFor(() => expect(api.GET).toHaveBeenCalledTimes(4));
	});

	it('hides Run now from a read-only admin', async () => {
		held.entitlements = ['admin'];
		listing([CHORE]);
		render(Page);

		await screen.findByTestId('chore-select');
		expect(screen.queryByTestId('chore-run')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Run sweep-orphans now' })).toBeNull();
	});

	it('says so when no chore is declared', async () => {
		listing([]);
		render(Page);

		expect(await screen.findByText('No chores declared')).toBeTruthy();
	});
});
