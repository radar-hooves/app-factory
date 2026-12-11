<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as ContextMenu from '#lib/components/ui/context-menu/index.js';
	import ActionConfirm from './action-confirm.svelte';
	import ActionMenuItems from './action-menu-items.svelte';
	import type { MenuAction } from './types.js';

	// `child` takes the element to attach to (a table row, a cell, a calendar entry)
	// where a wrapping `div` would break its layout.
	let {
		actions,
		children,
		child,
		disabled = false
	}: {
		actions: MenuAction[];
		children?: Snippet;
		child?: Snippet<[{ props: Record<string, unknown> }]>;
		disabled?: boolean;
	} = $props();

	let pending = $state<MenuAction | null>(null);
	const run = (action: MenuAction) => (action.destructive ? (pending = action) : action.onSelect?.());
</script>

<ContextMenu.Root>
	<ContextMenu.Trigger {disabled} {child} {children} />
	<ContextMenu.Content>
		<ActionMenuItems {actions} parts={ContextMenu} {run} />
	</ContextMenu.Content>
</ContextMenu.Root>
<ActionConfirm bind:pending />
