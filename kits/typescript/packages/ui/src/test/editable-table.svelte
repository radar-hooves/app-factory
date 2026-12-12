<script lang="ts">
	import EditableTable from '#lib/components/ui/editable-table/index.js';

	type Row = { id: number; name: string; price: number; due: string | null; kind: string; paid: boolean };
	let { log, fail = false }: { log: unknown[]; fail?: boolean } = $props();

	let rows = $state<Row[]>([
		{ id: 1, name: 'Milk', price: 3.5, due: '2026-12-01', kind: 'a', paid: false },
		{ id: 2, name: 'Bread', price: 4, due: null, kind: 'b', paid: true }
	]);

	let table: { startAdd: () => Promise<void> } | undefined = $state();

	const refuse = () => {
		if (fail) throw new Error('Name already exists');
	};
</script>

<button onclick={() => table?.startAdd()}>Add item</button>
<EditableTable
	bind:this={table}
	noun="item"
	{rows}
	rowKey={(r) => r.id}
	columns={[
		{ key: 'name', header: 'Name', required: true },
		{ key: 'price', header: 'Price', type: 'money' },
		{ key: 'due', header: 'Due', type: 'date' },
		{ key: 'kind', header: 'Kind', type: 'select', options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] },
		{ key: 'paid', header: 'Paid', type: 'checkbox' }
	]}
	onUpdate={async (row, values) => {
		log.push(['update', row.id, values]);
		refuse();
		Object.assign(row, values);
	}}
	onCreate={async (values) => {
		log.push(['create', values]);
		refuse();
		rows.push({ id: rows.length + 10, ...(values as Omit<Row, 'id'>) });
	}}
	onDelete={async (row) => {
		log.push(['delete', row.id]);
		rows = rows.filter((r) => r.id !== row.id);
	}}
/>
