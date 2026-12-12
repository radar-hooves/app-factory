<!--
	The chores the app declares (app_hooks.CHORES): when each is next due, how
	its last run went, and a hand run for an admin who can write. A chore runs
	once per period across every process, so this page reads and asks; it never
	schedules (app-factory docs/design/chores.md). The backend gates every call
	on the admin entitlement; the Run now button only hides what would be refused.
	List and detail: the chores in the main column, the selected chore's recent
	runs in the page's aside (a sheet from the bar below 80rem).
-->
<script lang="ts">
	import ClockClockwise from '@poodle64/ui/icons/clock-clockwise';
	import ClockCounterClockwise from '@poodle64/ui/icons/clock-counter-clockwise';
	import Play from '@poodle64/ui/icons/play';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '@poodle64/ui/button';
	import { EmptyState } from '@poodle64/ui/empty-state';
	import { PageAside } from '@poodle64/ui/app-shell';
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
	let selected = $state<string | null>(null);
	let runs = $state<Run[] | 'loading'>('loading');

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
		if (!data.some((c) => c.name === selected) && data[0]) await select(data[0].name);
	}

	onMount(load);

	async function select(name: string) {
		selected = name;
		runs = 'loading';
		const { data, error } = await api.GET('/api/chores/{name}/runs', {
			params: { path: { name }, query: { limit: RECENT_RUNS } }
		});
		if (selected !== name) return;
		if (error || !data) {
			toastApiError(error, 'Could not load the runs');
			runs = [];
			return;
		}
		runs = data;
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
		if (selected === chore.name) await select(chore.name);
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
	<div class="space-y-6" data-testid="chores">
		{#each chores as chore (chore.name)}
			{@const last = chore.last_run}
			<Panel
				title={chore.name}
				subtitle={chore.purpose}
				icon={ClockClockwise}
				foldable={false}
				data-testid="chore"
			>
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
				<dl class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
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
					<div class="col-span-2">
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
				<Button
					variant={selected === chore.name ? 'secondary' : 'ghost'}
					size="sm"
					class="mt-4"
					onclick={() => select(chore.name)}
					aria-pressed={selected === chore.name}
					data-testid="chore-runs-toggle"
				>
					<ClockCounterClockwise />Recent runs
				</Button>
			</Panel>
		{/each}
	</div>
	<PageAside label="Recent runs">
		<Panel
			title="Recent runs"
			subtitle={selected ?? undefined}
			icon={ClockCounterClockwise}
			foldable={false}
		>
			{#if runs === 'loading'}
				<LoadingState message="Loading runs…" />
			{:else if runs.length === 0}
				<p class="text-muted-foreground text-sm">No runs recorded.</p>
			{:else}
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Started</Table.Head>
							<Table.Head>Outcome</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each runs as run (run.id)}
							<Table.Row data-testid="chore-run-row">
								<Table.Cell>
									<div>{formatDateTime(run.started_at)}</div>
									<div class="text-muted-foreground text-xs">{who(run)}</div>
									{#if run.note}
										<div class="text-muted-foreground text-xs whitespace-normal">{run.note}</div>
									{/if}
								</Table.Cell>
								<Table.Cell class="align-top">
									<StatusBadge
										status={OUTCOMES[run.outcome].status}
										label={OUTCOMES[run.outcome].label}
										pulse={run.outcome === 'running'}
									/>
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			{/if}
		</Panel>
	</PageAside>
{/if}
