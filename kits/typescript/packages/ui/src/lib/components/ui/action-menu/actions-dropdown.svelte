<script lang="ts">
	import DotsThreeIcon from '#lib/icons/dots-three.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import ActionConfirm from './action-confirm.svelte';
	import ActionMenuItems from './action-menu-items.svelte';
	import type { MenuAction } from './types.js';

	let {
		actions,
		label = 'Actions',
		align = 'end'
	}: { actions: MenuAction[]; label?: string; align?: 'start' | 'center' | 'end' } = $props();

	let pending = $state<MenuAction | null>(null);
	const run = (action: MenuAction) => (action.destructive ? (pending = action) : action.onSelect?.());
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" aria-label={label}><DotsThreeIcon /></Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content {align}>
		<ActionMenuItems {actions} parts={DropdownMenu} {run} />
	</DropdownMenu.Content>
</DropdownMenu.Root>
<ActionConfirm bind:pending />
