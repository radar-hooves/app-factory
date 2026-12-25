<script lang="ts">
	// `?surface=find`: the kit's Find at its simplest and at its fullest, as a
	// list page's context column.
	import AppShell from '../dist/components/ui/app-shell/app-shell.svelte';
	import PageContainer from '../dist/components/ui/page-container/page-container.svelte';
	import ContextColumn from '../dist/components/ui/context-column/context-column.svelte';
	import Find from '../dist/components/ui/find/find.svelte';
	import { Input } from '../dist/components/ui/input/index.js';

	let query = $state('');
	let view = $state('open');
	let picked = $state<Record<string, string[]>>({ category: ['c1', 'c2', 'c3'], source: [] });
	let atLeast = $state('100');
	let notDraft = $state(true);
	let on = $state<string[]>([]);
	let saved = $state([
		{ id: 'a', label: 'Large this quarter' },
		{ id: 'b', label: 'Waiting on a reply from the supplier' }
	]);
	let showing = $state('a');
	let simple = $state('');

	const names = ['Rates', 'Water', 'Repairs', 'Insurance', 'Power', 'Cleaning', 'Gardening', 'Legal'];
	const categories = Array.from({ length: 80 }, (_, i) => ({
		key: `c${i + 1}`,
		label: i < names.length ? names[i]! : `${names[i % names.length]} ${Math.floor(i / names.length) + 1}`,
		count: 80 - i
	}));
	const sources = ['North account', 'South account', 'Card'].map((label, i) => ({ key: `s${i}`, label, count: 12 - i }));
	const field = (key: string, label: string, options: typeof categories) => ({
		key,
		label,
		options: options.map((o) => ({ ...o, active: picked[key]!.includes(o.key) }))
	});
	const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
</script>

{#snippet conditions()}
	<label class="text-muted-foreground flex items-center justify-between gap-2 text-sm">
		At least
		<Input bind:value={atLeast} inputmode="numeric" class="w-28 pointer-coarse:h-11" />
	</label>
{/snippet}

<AppShell nav={[{ label: 'Items', href: '#/items' }]} currentPath="#/items" brandTitle="Harness" pageType="tool">
	<ContextColumn
		stats={[{ label: 'Items', value: 80 }]}
		find={{
			query,
			onquery: (q) => (query = q),
			views: [
				{ key: 'open', label: 'Open', count: 14 },
				{ key: 'closed', label: 'Closed', count: 66 },
				{ key: 'all', label: 'All', count: 80 }
			].map((v) => ({ ...v, active: v.key === view })),
			onview: (k) => (view = k),
			filters: [{ key: 'review', label: 'Needs review', active: on.includes('review'), count: 2 }],
			onfilter: (k) => (on = toggle(on, k)),
			fields: [field('category', 'Category', categories), field('source', 'Paid from', sources)],
			onfield: (f, o) => (picked[f] = toggle(picked[f]!, o)),
			children: conditions,
			applied: [
				...(atLeast ? [{ key: 'amount', label: `Amount at least ${atLeast}` }] : []),
				...(notDraft ? [{ key: 'draft', label: 'Status is not draft' }] : [])
			],
			onunapply: (k) => (k === 'amount' ? (atLeast = '') : (notDraft = false)),
			saved: saved.map((s) => ({ ...s, active: s.id === showing })),
			onapply: (id) => (showing = id),
			onsave: (name, replaces) => {
				if (!replaces) saved = [...saved, { id: name, label: name }];
				showing = replaces ?? name;
			},
			onrename: (id, label) => (saved = saved.map((s) => (s.id === id ? { id, label } : s))),
			onremove: (id) => (saved = saved.filter((s) => s.id !== id)),
			onclear: () => {
				query = atLeast = '';
				notDraft = false;
				on = [];
				picked = { category: [], source: [] };
			}
		}}
	/>
	<PageContainer>
		<h1 class="text-heading font-semibold">Find at its simplest</h1>
		<div class="max-w-72" data-probe="simple">
			<Find bind:query={simple} title="Find a note" />
		</div>
	</PageContainer>
</AppShell>
