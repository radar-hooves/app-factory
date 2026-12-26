<script lang="ts">
	/** The mark between two steps of a trail, the record switcher's included. */
	import type { HTMLAttributes } from 'svelte/elements';
	import ChevronRight from '#lib/icons/caret-right.svelte';
	import { cn } from '#lib/utils.js';

	let { class: className, ...restProps }: HTMLAttributes<HTMLSpanElement> = $props();
</script>

<span class={cn('flex-none', className)} aria-hidden="true" {...restProps}>
	<ChevronRight class="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
</span>
