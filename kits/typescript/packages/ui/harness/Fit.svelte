<script lang="ts">
	/**
	 * `?surface=fit&case=select|switcher|list|error`: what has to hold when the
	 * content is longer or wider than the room it was drawn for. Driven by
	 * `fit.mjs`. The data is invented.
	 */
	import AppShell from '../dist/components/ui/app-shell/app-shell.svelte';
	import PageAside from '../dist/components/ui/app-shell/page-aside.svelte';
	import ShellControls from '../dist/components/ui/app-shell/shell-controls.svelte';
	import Button from '../dist/components/ui/button/button.svelte';
	import ErrorState from '../dist/components/ui/error-state/error-state.svelte';
	import Panel from '../dist/components/ui/panel/panel.svelte';
	import RecordList from '../dist/components/ui/record-list/record-list.svelte';
	import RecordSwitcher from '../dist/components/ui/record-switcher/record-switcher.svelte';
	import * as Select from '../dist/components/ui/select/index.js';
	import Bank from '#lib/icons/bank.svelte';

	let { params }: { params: URLSearchParams } = $props();
	const show = params.get('case') ?? 'select';

	const LONG = 'The Example Family Discretionary Investment Trust No. 2 (Northern Holdings)';
	let picked = $state('long');
	let retries = $state(0);

	const rows = Array.from({ length: 6 }, (_, i) => ({
		id: i + 1,
		title: `${i + 1}. Ashgrove`,
		note: '14 Ashgrove Street, Kenmore'
	}));
	const columns = [
		['held', 'Held by', '14rem', 'Owner A 40% · Owner B 60%'],
		['value', 'Value', '9rem', '$812,000'],
		['loan', 'Loan', '9rem', '$402,500'],
		['rent', 'Rent a week', '7.5rem', '$940'],
		['lease', 'Lease ends', '8.5rem', 'House, 21 Jan'],
		['insured', 'Insured to', '8rem', '02 Feb 2027'],
		['manager', 'Manager', 'minmax(10rem, 1fr)', 'Northside Property Co.'],
		['net', 'Net, FY 2027', '10rem', '$7,412']
	].map(([key, label, width, text]) => ({ key: key!, label: label!, width, text: () => text! }));
</script>

{#snippet trigger(testid: string, cls: string, kind: 'text' | 'icon' | 'slot' = 'text')}
	<Select.Root type="single" bind:value={picked}>
		<Select.Trigger class={cls} data-testid={testid} aria-label="Entity">
			{#if kind === 'icon'}
				<Bank />
				{LONG}
			{:else if kind === 'slot'}
				<span data-slot="select-value"><Bank />{LONG}</span>
			{:else}
				{LONG}
			{/if}
		</Select.Trigger>
		<Select.Content>
			<Select.Item value="long" label={LONG} />
			<Select.Item value="short" label="Personal" />
		</Select.Content>
	</Select.Root>
{/snippet}

{#if show === 'select'}
	<div class="flex max-w-96 flex-col gap-4 p-4">
		<div data-box>{@render trigger('full', 'w-full')}</div>
		<div class="flex items-center gap-2" data-box>
			{@render trigger('row', '')}
			<Button variant="outline">Apply</Button>
		</div>
		<div class="grid" data-box>{@render trigger('grid', 'w-fit')}</div>
		<div data-box>{@render trigger('icon', 'w-full', 'icon')}</div>
		<div data-box>{@render trigger('slot', 'w-full', 'slot')}</div>
	</div>
{:else if show === 'switcher'}
	<AppShell
		nav={[{ label: 'Property', href: '#/property', icon: Bank }]}
		currentPath="#/property"
		brandTitle="Harness"
		pageType="tool"
	>
		<ShellControls>
			<RecordSwitcher
				name={LONG}
				current={1}
				groups={[{ items: [{ id: 1, label: LONG, href: '#/property/1' }] }]}
				pages={['Overview', 'Ledger', 'Documents'].map((label, i) => ({
					label,
					href: `#/property/1/${label}`,
					current: i === 0
				}))}
			/>
		</ShellControls>
		<p>Record</p>
	</AppShell>
{:else if show === 'list'}
	<AppShell
		nav={[{ label: 'Property', href: '#/property', icon: Bank }]}
		currentPath="#/property"
		brandTitle="Harness"
		pageType="tool"
	>
		<PageAside label="At a glance">
			<Panel title="At a glance"><p class="text-sm">Six properties held.</p></Panel>
		</PageAside>
		<RecordList title="Owned properties" {rows} {columns} />
	</AppShell>
{:else}
	<div class="flex flex-col gap-4 p-4">
		<ErrorState message="Could not load the properties." onretry={() => void retries++} />
		<ErrorState
			message="Could not load the ledger."
			onretry={() => new Promise<void>(() => {})}
			retryLabel="Load it again"
		/>
		<output>{retries}</output>
	</div>
{/if}
