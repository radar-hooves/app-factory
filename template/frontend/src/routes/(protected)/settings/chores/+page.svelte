<!--
	The chores the app declares (app_hooks.CHORES), as one table: when each is
	next due, how its last run went, and a hand run for an admin who can write.
	The selected chore's recent runs stand beside it, in the page's aside. A
	chore runs once per period across every process, so this page reads and
	asks; it never schedules (app-factory docs/design/chores.md). The backend
	gates every call on the admin entitlement; the Run now button only hides
	what would be refused.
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
	import { PageAside } from '@poodle64/ui/app-shell';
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
	let runsFailure = $state<string | null>(null);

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
				return n === 1 ? `Every ${name}` : `Every ${n}\u00a0${name}s`;
			}
		}
		return `Every ${Math.round(seconds)}\u00a0seconds`;
	}

	/** A chore's key in words: `sweep-orphans` reads "Sweep orphans". */
	const titleOf = (name: string) =>
		(name.charAt(0).toUpperCase() + name.slice(1)).replaceAll('-', ' ');

	const cadence = (chore: Chore) =>
		chore.schedule ? `Cron ${chore.schedule}` : every(chore.period_seconds ?? 0);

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
		if (!data.some((c) => c.name === selected)) {
			const first = data[0]?.name ?? null;
			selected = first;
			if (first) await loadRuns(first);
		}
	}

	onMount(load);

	async function loadRuns(name: string) {
		selected = name;
		runs = 'loading';
		runsFailure = null;
		const { data, error } = await api.GET('/api/chores/{name}/runs', {
			params: { path: { name }, query: { limit: RECENT_RUNS } }
		});
		if (selected !== name) return;
		if (error || !data) {
			runsFailure = describeApiError(error, 'Could not load the runs');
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
				response.status === 409 ? `${titleOf(chore.name)} is running now.` : undefined
			);
		} else {
			toast.success(`${titleOf(chore.name)} started`);
		}
		await load();
		if (selected) await loadRuns(selected);
	}
</script>

{#if loading}
	<LoadingState message="Loading chores…" />
{:else if failure}
	<ErrorState message={failure} onretry={load} />
{:else if chores.length === 0}
	<EmptyState
		icon={ClockClockwise}
		title="No chores declared"
		description="An app lists its recurring work in app_hooks.CHORES; each appears here."
	/>
{:else}
	<div class="@container" data-testid="chores">
		<Panel
			title="Chores"
			subtitle={`${chores.length}\u00a0declared`}
			icon={ClockClockwise}
			pad={false}
			class="w-fit max-w-full"
		>
			<Table.Root class="w-auto" containerClass="hidden @2xl:block">
				<Table.Header>
					<Table.Row>
						<Table.Head>Chore</Table.Head>
						<Table.Head>Period</Table.Head>
						<Table.Head>Next due</Table.Head>
						<Table.Head>Last run</Table.Head>
						<Table.Head><span class="sr-only">Actions</span></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each chores as chore (chore.name)}
						{@const last = chore.last_run}
						<Table.Row
							data-state={selected === chore.name ? 'selected' : undefined}
							data-testid="chore"
						>
							<Table.Cell class="whitespace-normal">
								<Button
									variant="link"
									class="h-auto p-0 font-medium"
									aria-pressed={selected === chore.name}
									aria-current={selected === chore.name ? 'true' : undefined}
									aria-label="Show recent runs of {titleOf(chore.name)}"
									onclick={() => loadRuns(chore.name)}
									data-testid="chore-select"
								>
									{titleOf(chore.name)}
								</Button>
								<div class="text-muted-foreground max-w-prose min-w-xs text-xs text-pretty">
									{chore.purpose}
								</div>
							</Table.Cell>
							<Table.Cell data-testid="chore-period">
								{cadence(chore)}
							</Table.Cell>
							<Table.Cell data-testid="chore-next-due">
								{formatDateTime(chore.next_due, { fallback: 'Not yet' })}
							</Table.Cell>
							<Table.Cell class="whitespace-normal" data-testid="chore-last-run">
								{#if last}
									<StatusBadge
										status={OUTCOMES[last.outcome].status}
										label={OUTCOMES[last.outcome].label}
										pulse={last.outcome === 'running'}
									/>
									<div class="text-xs">{formatDateTime(last.started_at)}, {who(last)}</div>
								{:else}
									<span class="text-muted-foreground">Never run</span>
								{/if}
							</Table.Cell>
							<Table.Cell class="text-right">
								{#if canRun}
									<Button
										size="sm"
										disabled={running === chore.name}
										onclick={() => runNow(chore)}
										aria-label="Run {titleOf(chore.name)} now"
										data-testid="chore-run"
									>
										<Play />Run now
									</Button>
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
			<ul class="divide-border divide-y @2xl:hidden" data-testid="chore-list">
				{#each chores as chore (chore.name)}
					{@const last = chore.last_run}
					<li
						class="space-y-1 py-3 text-sm"
						data-state={selected === chore.name ? 'selected' : undefined}
						data-testid="chore-item"
					>
						<div class="flex items-center justify-between gap-2">
							<Button
								variant="link"
								class="h-auto p-0 font-medium"
								aria-pressed={selected === chore.name}
								aria-current={selected === chore.name ? 'true' : undefined}
								aria-label="Show recent runs of {titleOf(chore.name)}"
								onclick={() => loadRuns(chore.name)}
							>
								{titleOf(chore.name)}
							</Button>
							{#if canRun}
								<Button
									size="sm"
									disabled={running === chore.name}
									onclick={() => runNow(chore)}
									aria-label="Run {titleOf(chore.name)} now"
								>
									<Play />Run now
								</Button>
							{/if}
						</div>
						<div class="text-muted-foreground text-xs text-pretty">{chore.purpose}</div>
						<div class="text-xs">
							{cadence(chore)} · Next due {formatDateTime(chore.next_due, {
								fallback: 'Not yet'
							})}
						</div>
						{#if last}
							<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
								<StatusBadge
									status={OUTCOMES[last.outcome].status}
									label={OUTCOMES[last.outcome].label}
									pulse={last.outcome === 'running'}
								/>
								<span class="text-xs">{formatDateTime(last.started_at)}, {who(last)}</span>
							</div>
							{#if last.note}
								<div class="text-muted-foreground text-xs text-pretty">{last.note}</div>
							{/if}
						{:else}
							<div class="text-muted-foreground text-xs">Never run</div>
						{/if}
					</li>
				{/each}
			</ul>
		</Panel>
	</div>

	<PageAside label="Recent runs" icon={ArrowsClockwise}>
		<Panel title={titleOf(selected ?? '')} subtitle="Recent runs" icon={ArrowsClockwise}>
			{#if runsFailure}
				<ErrorState message={runsFailure} class="p-4" onretry={() => loadRuns(selected ?? '')} />
			{:else if runs === 'loading'}
				<LoadingState message="Loading runs…" />
			{:else if runs.length === 0}
				<p class="text-muted-foreground text-sm">No runs recorded.</p>
			{:else}
				<ul class="divide-border divide-y">
					{#each runs as run (run.id)}
						<li class="space-y-1 py-2 text-sm first:pt-0" data-testid="chore-run-row">
							<div class="flex items-center justify-between gap-2">
								<StatusBadge
									status={OUTCOMES[run.outcome].status}
									label={OUTCOMES[run.outcome].label}
									pulse={run.outcome === 'running'}
								/>
								<span class="text-muted-foreground text-xs tabular-nums">
									{formatDateTime(run.started_at)} · {who(run)}
								</span>
							</div>
							{#if run.note}
								<div>{run.note}</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</Panel>
	</PageAside>
{/if}
