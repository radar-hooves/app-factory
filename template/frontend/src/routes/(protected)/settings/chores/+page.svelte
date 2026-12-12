<!--
	The chores the app declares (app_hooks.CHORES): when each is next due, how
	its last run went, and a hand run for an admin who can write. A chore runs
	once per period across every process, so this page reads and asks; it never
	schedules (app-factory docs/design/chores.md). The backend gates every call
	on the admin entitlement; the Run now button only hides what would be refused.
-->
<script lang="ts">
	import ArrowsClockwise from '@poodle64/ui/icons/arrows-clockwise';
	import ClockClockwise from '@poodle64/ui/icons/clock-clockwise';
	import Play from '@poodle64/ui/icons/play';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '@poodle64/ui/button';
	import { EmptyState } from '@poodle64/ui/empty-state';
	import { ErrorState } from '@poodle64/ui/error-state';
	import { LoadingState } from '@poodle64/ui/loading-state';
	import { Panel } from '@poodle64/ui/panel';
	import { StatusBadge } from '@poodle64/ui/status-badge';
	import * as Table from '@poodle64/ui/table';
	import { formatDateTime } from '@poodle64/ui/format';
	import { api, describeApiError, toastApiError } from '#lib/api/index.js';
	import type { components } from '#lib/api/schema.js';
	import { auth } from '#lib/auth.svelte.js';

	type Chore = components['schemas']['ChoreRead'];
	type Run = components['schemas']['ChoreRunRead'];

	const RECENT_RUNS = 10;

	let chores = $state<Chore[]>([]);
	let loading = $state(true);
	let failure = $state<string | null>(null);
	let running = $state<string | null>(null);
	let open = $state<Record<string, Run[] | 'loading'>>({});

	const canRun = $derived(auth.can('admin', true));

	const OUTCOMES = {
		succeeded: { status: 'success', label: 'Succeeded' },
		failed: { status: 'error', label: 'Failed' },
		interrupted: { status: 'warning', label: 'Interrupted' },
		running: { status: 'info', label: 'Running' }
	} as const;

	function every(seconds: number): string {
		const units: [number, string][] = [
			[86400, 'day'],
			[3600, 'hour'],
			[60, 'minute'],
			[1, 'second']
		];
		for (const [size, name] of units) {
			if (seconds >= size && seconds % size === 0) {
				const n = seconds / size;
				return n === 1 ? `Every ${name}` : `Every ${n} ${name}s`;
			}
		}
		return `Every ${Math.round(seconds)} seconds`;
	}

	const who = (run: Run) =>
		run.trigger === 'hand' ? `by hand${run.actor ? `, ${run.actor}` : ''}` : 'on schedule';

	async function load() {
		const { data, error } = await api.GET('/api/chores/');
		loading = false;
		if (error || !data) {
			failure = describeApiError(error, 'Could not load the chores');
			return;
		}
		failure = null;
		chores = data;
	}

	onMount(load);

	async function loadRuns(name: string) {
		const { data, error } = await api.GET('/api/chores/{name}/runs', {
			params: { path: { name }, query: { limit: RECENT_RUNS } }
		});
		if (error || !data) {
			toastApiError(error, 'Could not load the runs');
			delete open[name];
			return;
		}
		open[name] = data;
	}

	async function toggleRuns(name: string) {
		if (open[name]) {
			delete open[name];
			return;
		}
		open[name] = 'loading';
		await loadRuns(name);
	}

	async function runNow(chore: Chore) {
		running = chore.name;
		const { error, response } = await api.POST('/api/chores/{name}/run', {
			params: { path: { name: chore.name } }
		});
		running = null;
		if (error) {
			toastApiError(
				error,
				response.status === 409 ? 'Already running' : 'Could not run the chore',
				response.status === 409 ? `${chore.name} is running now.` : undefined
			);
		} else {
			toast.success(`${chore.name} started`);
		}
		await load();
		if (open[chore.name]) await loadRuns(chore.name);
	}
</script>

{#if loading}
	<LoadingState message="Loading chores…" />
{:else if failure}
	<ErrorState message={failure}>
		{#snippet action()}
			<Button variant="outline" onclick={load}>Try again</Button>
		{/snippet}
	</ErrorState>
{:else if chores.length === 0}
	<EmptyState
		icon={ClockClockwise}
		title="No chores declared"
		description="An app lists its recurring work in app_hooks.CHORES; each appears here."
	/>
{:else}
	<div class="@container space-y-6" data-testid="chores">
		{#each chores as chore (chore.name)}
			{@const last = chore.last_run}
			<Panel title={chore.name} subtitle={chore.purpose} icon={ClockClockwise} data-testid="chore">
				{#snippet action()}
					{#if canRun}
						<Button
							size="sm"
							disabled={running === chore.name}
							onclick={() => runNow(chore)}
							aria-label="Run {chore.name} now"
							data-testid="chore-run"
						>
							<Play />Run now
						</Button>
					{/if}
				{/snippet}
				<dl
					class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm @xl:grid-cols-[auto_auto_minmax(0,1fr)]"
				>
					<div>
						<dt class="text-muted-foreground text-xs uppercase">Period</dt>
						<dd data-testid="chore-period">{every(chore.period_seconds)}</dd>
					</div>
					<div>
						<dt class="text-muted-foreground text-xs uppercase">Next due</dt>
						<dd data-testid="chore-next-due">
							{formatDateTime(chore.next_due, { fallback: 'Not yet' })}
						</dd>
					</div>
					<div>
						<dt class="text-muted-foreground text-xs uppercase">Last run</dt>
						<dd class="max-w-prose space-y-1 text-pretty" data-testid="chore-last-run">
							{#if last}
								<StatusBadge
									status={OUTCOMES[last.outcome].status}
									label={OUTCOMES[last.outcome].label}
									pulse={last.outcome === 'running'}
								/>
								<div>{formatDateTime(last.started_at)}, {who(last)}</div>
								{#if last.note}
									<div class="text-muted-foreground">{last.note}</div>
								{/if}
							{:else}
								<span class="text-muted-foreground">Never run</span>
							{/if}
						</dd>
					</div>
				</dl>
				<div class="mt-4">
					<Button
						variant="ghost"
						size="sm"
						onclick={() => toggleRuns(chore.name)}
						aria-expanded={!!open[chore.name]}
						data-testid="chore-runs-toggle"
					>
						<ArrowsClockwise />{open[chore.name] ? 'Hide recent runs' : 'Recent runs'}
					</Button>
					{#if open[chore.name] === 'loading'}
						<LoadingState message="Loading runs…" />
					{:else if open[chore.name]}
						{@const runs = open[chore.name] as Run[]}
						{#if runs.length === 0}
							<p class="text-muted-foreground mt-2 text-sm">No runs recorded.</p>
						{:else}
							<Table.Root class="mt-2">
								<Table.Header>
									<Table.Row>
										<Table.Head>Started</Table.Head>
										<Table.Head>Outcome</Table.Head>
										<Table.Head class="hidden @xl:table-cell">Note</Table.Head>
									</Table.Row>
								</Table.Header>
								<Table.Body>
									{#each runs as run (run.id)}
										<Table.Row data-testid="chore-run-row">
											<Table.Cell>
												<div>{formatDateTime(run.started_at)}</div>
												<div class="text-muted-foreground text-xs">{who(run)}</div>
												{#if run.note}
													<div class="text-muted-foreground text-xs whitespace-normal @xl:hidden">
														{run.note}
													</div>
												{/if}
											</Table.Cell>
											<Table.Cell>
												<StatusBadge
													status={OUTCOMES[run.outcome].status}
													label={OUTCOMES[run.outcome].label}
													pulse={run.outcome === 'running'}
												/>
											</Table.Cell>
											<Table.Cell class="text-muted-foreground hidden @xl:table-cell">
												{run.note ?? ''}
											</Table.Cell>
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						{/if}
					{/if}
				</div>
			</Panel>
		{/each}
	</div>
{/if}
