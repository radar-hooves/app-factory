<script lang="ts">
	import AppShell from '../dist/components/ui/app-shell/app-shell.svelte';
	import ShellControls from '../dist/components/ui/app-shell/shell-controls.svelte';
	import ShellActions from '../dist/components/ui/app-shell/shell-actions.svelte';
	import RecordSwitcher from '../dist/components/ui/record-switcher/record-switcher.svelte';
	import Segmented from '../dist/components/ui/segmented/segmented.svelte';
	import Toaster from '../dist/components/ui/sonner/sonner.svelte';
	import Plus from '../dist/icons/plus.svelte';
	import { toast } from 'svelte-sonner';
	let view = $state('everyday');
	let added = $state(0);
</script>

<AppShell brandTitle="Fixture" nav={[{ label: 'Rounds', href: '/rounds' }]}
	currentPath="/rounds/21/trades/11" onSearch={() => toast.info('Search opened')}
	breadcrumbs={[
		{ label: 'Rounds', href: '/rounds' },
		{ label: 'Round 21', href: '/rounds/21' },
		{ label: 'Trades', href: '/rounds/21/trades' },
		{ label: 'Trade #11' }
	]}>
	{#snippet identity()}
		<button class="size-9 rounded-full border" aria-label="Account">A</button>
	{/snippet}
	<ShellActions actions={[
		{ label: 'Add trade', icon: Plus, primary: true, onclick: () => { added++; toast.success('Trade added', { duration: Infinity }); } },
		{ label: 'Export', icon: Plus, onclick: () => toast.info('Exported') }
	]} />
	<ShellControls>
		<RecordSwitcher name="Everyday account" current="one" noun="account"
			groups={[{ label: 'Accounts', items: [{ id: 'one', label: 'Everyday account', href: '#account' }] }]}
			pages={[{ label: 'Overview', href: '#overview' }, { label: 'Ledger', href: '#ledger', current: true }]} />
		<Segmented bind:value={view} label="Ledger view" size="sm"
			options={[{ value: 'everyday', label: 'Everyday' }, { value: 'printed', label: 'As printed' }]} />
	</ShellControls>
	<output data-testid="phone-added">{added}</output>
	<output data-testid="phone-view">{view}</output>
</AppShell>
<Toaster />
