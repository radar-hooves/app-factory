<script lang="ts">
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import type { MenuAction, MenuActionConfirm } from './types.js';

	let { pending = $bindable(null) }: { pending: MenuAction | null } = $props();

	const words = $derived<MenuActionConfirm>(
		pending && typeof pending.destructive === 'object' ? pending.destructive : {}
	);
</script>

<AlertDialog.Root open={pending !== null} onOpenChange={(open) => !open && (pending = null)}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>{words.title ?? `${pending?.label}?`}</AlertDialog.Title>
			<AlertDialog.Description>{words.description ?? 'This cannot be undone.'}</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				variant="destructive"
				onclick={() => {
					pending?.onSelect?.();
					pending = null;
				}}>{words.confirmLabel ?? pending?.label}</AlertDialog.Action
			>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
