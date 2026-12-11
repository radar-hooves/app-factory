<script lang="ts">
	import type { Component } from 'svelte';
	import type { MenuAction } from './types.js';
	import ActionMenuItems from './action-menu-items.svelte';

	// The part set is the dropdown's or the context menu's: the two expose one shape.
	type Parts = {
		Item: Component<any>;
		Separator: Component<any>;
		Sub: Component<any>;
		SubTrigger: Component<any>;
		SubContent: Component<any>;
	};

	let {
		actions,
		parts,
		run
	}: { actions: MenuAction[]; parts: Parts; run: (action: MenuAction) => void } = $props();
</script>

{#each actions as action (action.id)}
	{#if action.separatorBefore}<parts.Separator />{/if}
	{#if action.children?.length}
		<parts.Sub>
			<parts.SubTrigger disabled={action.disabled}>
				{#if action.icon}<action.icon />{/if}
				{action.label}
			</parts.SubTrigger>
			<parts.SubContent>
				<ActionMenuItems actions={action.children} {parts} {run} />
			</parts.SubContent>
		</parts.Sub>
	{:else}
		<parts.Item
			disabled={action.disabled}
			variant={action.destructive ? 'destructive' : 'default'}
			onSelect={() => run(action)}
		>
			{#if action.icon}<action.icon />{/if}
			{action.label}
			{#if action.shortcut}<span class="text-muted-foreground ml-auto pl-4 text-xs">{action.shortcut}</span>{/if}
		</parts.Item>
	{/if}
{/each}
