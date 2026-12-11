<script lang="ts">
	import { ContextActions, ActionsDropdown, type MenuAction } from '#lib/components/ui/action-menu/index.js';

	let { log }: { log: string[] } = $props();

	const actions: MenuAction[] = [
		{ id: 'edit', label: 'Edit', onSelect: () => log.push('edit') },
		{ id: 'move', label: 'Move to', children: [{ id: 'archive', label: 'Archive', onSelect: () => log.push('archive') }] },
		{ id: 'dup', label: 'Duplicate', disabled: true, onSelect: () => log.push('dup') },
		{ id: 'delete', label: 'Delete', separatorBefore: true, destructive: true, onSelect: () => log.push('delete') }
	];
</script>

<ContextActions {actions}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div data-testid="row" tabindex="0">
		Row one <a href="/x">a link</a> <input aria-label="note" />
	</div>
</ContextActions>
<p data-testid="plain">Outside</p>
<ActionsDropdown {actions} label="Row actions" />
