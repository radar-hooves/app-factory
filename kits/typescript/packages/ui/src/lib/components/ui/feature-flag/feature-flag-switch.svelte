<script lang="ts">
	/**
	 * A feature flag's switch, for the top bar. Place it inside the page's own
	 * `ShellControls`; it registers none.
	 */
	import { formatDate } from '#lib/format.js';
	import { cn } from '#lib/utils.js';
	import { Segmented } from '../segmented/index.js';
	import { StatusBadge } from '../status-badge/index.js';
	import type { FeatureFlag } from './feature-flag.svelte.js';

	let { flag, class: className }: { flag: FeatureFlag<string>; class?: string } = $props();

	const until = $derived(formatDate(flag.until));
	const provenance = $derived(
		`${flag.key} · owner ${flag.owner} · ` +
			(flag.overdue ? `meant to end on ${until}` : `until ${until}`)
	);
</script>

<div
	class={cn('flex flex-none items-center gap-2', className)}
	data-slot="feature-flag"
	data-overdue={flag.overdue ? '' : undefined}
	title={provenance}
>
	<Segmented bind:value={flag.value} options={flag.options} label={flag.label} size="sm" />
	{#if flag.overdue}
		<StatusBadge status="warning" label="Overdue" />
	{/if}
</div>
