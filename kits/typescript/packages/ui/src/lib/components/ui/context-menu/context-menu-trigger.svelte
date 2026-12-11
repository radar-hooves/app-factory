<script lang="ts">
	import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';
	import { keepsBrowserMenu, openAtFocus } from './browser-menu.js';

	let { ref = $bindable(null), ...restProps }: ContextMenuPrimitive.TriggerProps = $props();

	// Capture phase, before bits-ui's own handlers: a link, an editable field or a
	// text selection keeps the browser's menu (and its touch long-press).
	function yieldToBrowser(e: Event) {
		if (keepsBrowserMenu(e.target as Element | null)) e.stopPropagation();
	}
</script>

<ContextMenuPrimitive.Trigger
	bind:ref
	data-slot="context-menu-trigger"
	oncontextmenucapture={yieldToBrowser}
	onpointerdowncapture={yieldToBrowser}
	onkeydown={openAtFocus}
	{...restProps}
/>
