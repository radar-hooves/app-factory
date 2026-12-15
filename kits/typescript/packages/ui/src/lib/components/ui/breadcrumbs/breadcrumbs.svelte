<script lang="ts" module>
	/** One step of the trail. With `href` it is a way back; without, it is where you are. */
	export type BreadcrumbItem = { label: string; href?: string };
</script>

<script lang="ts">
	/**
	 * Where you are, as a trail of the routes above it. Three apps had written
	 * this by hand (one copy three times, one as a 28-call-site wrapper, one with
	 * slash separators), and none named the landmark, so a screen reader met an
	 * unlabelled list of links.
	 *
	 * The links are plain `<a href>`: SvelteKit routes them client-side, so a
	 * package with no router of its own can still render the app's routes, as
	 * AppNav does for `NavItem.href`.
	 *
	 * On a phone only the final two steps show. The trail never wraps. Each step
	 * truncates instead: an ancestor at 40% of
	 * its container (the viewport when there is none) up to 32rem, and three
	 * times as readily as where you are, so on a phone one long collection name
	 * gives way while short steps and the current one stay whole, and on a
	 * laptop it shows in full. Not a percentage: PageHeader's title column is
	 * as wide as its content, so 40% of it would truncate at any width.
	 */
	import type { HTMLAttributes } from 'svelte/elements';
	import ChevronRight from '#lib/icons/caret-right.svelte';
	import { cn, type WithElementRef } from '#lib/utils.js';

	let {
		items,
		label = 'Breadcrumb',
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>> & {
		items: BreadcrumbItem[];
		/** The landmark's accessible name. */
		label?: string;
	} = $props();
</script>

<nav
	bind:this={ref}
	aria-label={label}
	data-slot="breadcrumbs"
	class={cn('text-muted-foreground min-w-0 text-sm', className)}
	{...restProps}
>
	<ol class="flex min-w-0 items-center gap-1.5">
		{#each items as item, i (i)}
			{@const last = i === items.length - 1}
			<li class={cn(
				'flex min-w-0 items-center gap-1.5',
				!last && 'max-w-[min(40cqi,32rem)] shrink-[3]',
				i < items.length - 2 && 'max-sm:hidden'
			)}>
				{#if i > 0}
					<span class={i === items.length - 2 ? 'max-sm:hidden' : undefined} aria-hidden="true">
						<ChevronRight class="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
					</span>
				{/if}
				{#if item.href}
					<a
						href={item.href}
						class="hover:text-foreground focus-visible:ring-ring/50 min-w-0 truncate rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3"
						>{item.label}</a
					>
				{:else}
					<span
						class="text-foreground min-w-0 truncate"
						aria-current={last ? 'page' : undefined}>{item.label}</span
					>
				{/if}
			</li>
		{/each}
	</ol>
</nav>
