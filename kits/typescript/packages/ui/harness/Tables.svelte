<script lang="ts">
	import RecordList from '../dist/components/ui/record-list/record-list.svelte';
	import DataTableToolbar from '../dist/components/ui/data-table-toolbar/data-table-toolbar.svelte';
	import Button from '../dist/components/ui/button/button.svelte';
	import type { RecordListColumn, RecordListRow } from '../dist/components/ui/record-list/index.js';
	let { params }: { params: URLSearchParams } = $props();
	let result = $state('');
	let selected = $state('all');
	let tone = $state('all');
	const statuses = ['success', 'info', 'neutral', 'warning', 'error'] as const;
	const rows: RecordListRow[] = [{ id: 1, title: 'A suggestion', flags: [
		{ status: 'warning', label: 'Needs review' },
		{ status: 'warning', label: 'Missing source' },
		{ status: 'warning', label: 'Missing date' }
	] }];
	const columns: RecordListColumn[] = [
		{ key: 'title', label: 'Word', width: 'minmax(12rem, 2fr)' },
		{ key: 'writer', label: 'Written by', width: 'minmax(9rem, 1fr)', text: () => 'Writer' },
		{ key: 'from', label: 'From', width: '9rem', text: () => 'Device' },
		{ key: 'added', label: 'Added', width: '7rem', align: 'end', text: () => '15 Dec' },
		{ key: 'actions', label: 'Actions', width: '12rem', actions }
	];
</script>

{#snippet actions(row: RecordListRow)}
	<Button onclick={() => result = `Accepted ${row.id}`}>Accept</Button>
	<Button onclick={() => result = `Dismissed ${row.id}`}>Dismiss</Button>
{/snippet}

<main style="width: {params.get('width') ?? '100%'}; max-width: 100%; height: 100dvh; padding: 8px; display: flex; flex-direction: column;">
	<DataTableToolbar searchValue="" onSearch={() => {}} chipGroups={[{
		columnId: 'type', activeValue: selected, onSelect: (value) => selected = value,
		chips: Array.from({ length: 20 }, (_, i) => ({ value: String(i), label: `Manual Account ${i + 1}`, status: 'neutral' as const }))
	}]} />
	{#if params.has('statuses')}
		<!-- On the page canvas, where an app puts its toolbar. -->
		<div style="background: var(--ds-color-background)">
			<DataTableToolbar searchValue="" onSearch={() => {}} chipGroups={[{
				columnId: 'status', activeValue: tone, onSelect: (value) => tone = value,
				chips: statuses.map((status) => ({ value: status, label: `State ${status}`, status }))
			}]} />
		</div>
	{/if}
	<RecordList {rows} {columns} title="Suggestions" layout={params.get('narrow') ? 'narrow' : 'auto'} onOpen={() => result = 'Opened'} />
	<output aria-live="polite">{result} Filter {selected}</output>
</main>
