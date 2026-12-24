<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	// A titled box of SettingsRows in a desktop Settings window. The row is
	// restyled from here, so it stays as it is everywhere else.
	let {
		title,
		children,
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>> & {
		title?: string;
		children: Snippet;
	} = $props();

	const headingId = $props.id();
</script>

<section
	bind:this={ref}
	data-slot="settings-group"
	aria-labelledby={title ? headingId : undefined}
	class={cn('flex flex-col gap-1.5', className)}
	{...restProps}
>
	{#if title}
		<h2 id={headingId} class="text-muted-foreground px-0.5 text-[0.8125rem] font-semibold">{title}</h2>
	{/if}
	<div
		class="bg-card text-card-foreground border-border rounded-lg border [&_[data-slot=settings-row]]:border-border/60 [&_[data-slot=settings-row]]:min-h-10 [&_[data-slot=settings-row]]:px-3.5 [&_[data-slot=settings-row]]:py-1.5 [&_[data-slot=settings-row]:last-child]:border-b-0 [&_[data-slot=settings-row]_.text-body]:text-[0.8125rem] [&_[data-slot=settings-row]>div>p]:mt-0.5 [&_[data-slot=settings-row]>div>p]:text-xs"
	>
		{@render children()}
	</div>
</section>
