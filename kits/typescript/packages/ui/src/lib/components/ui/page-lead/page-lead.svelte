<script lang="ts">
	/**
	 * A page's lead: a title, and a byline of a little more detail under it, then
	 * the page's figures (KeyFigures) after it. It is the largest type on the page,
	 * so the eye starts there. The shell writes the document's one hidden <h1>,
	 * so this title is a second-level heading. The page's actions go to the bar
	 * (`ShellActions`), not here.
	 */
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	let {
		title,
		byline,
		meta,
		icon,
		class: className,
		...restProps
	}: HTMLAttributes<HTMLDivElement> & {
		/** A title, never a sentence restating the figures. */
		title: string;
		/** One line of a little more detail. */
		byline?: string;
		/** Facts about the page, under the byline: badges, dates, a status. */
		meta?: Snippet;
		/** The mark of the thing the page is about (a record type's icon), drawn beside the title. */
		icon?: Snippet;
	} = $props();
</script>

<div data-slot="page-lead" class={cn('min-w-0', className)} {...restProps}>
	<div class="flex min-w-0 items-start gap-2.5">
		{#if icon}
			<span class="ds-icon-accent text-muted-foreground mt-1.25 grid size-6 flex-none place-items-center" data-slot="page-lead-icon">
				{@render icon()}
			</span>
		{/if}
		<h2 class="font-display text-display max-w-3xl font-semibold tracking-[var(--ds-font-display-tracking,-0.02em)] text-balance">
			{title}
		</h2>
	</div>
	{#if byline}
		<p class="text-muted-foreground mt-1 max-w-3xl text-base">{byline}</p>
	{/if}
	{#if meta}
		<div
			class="text-muted-foreground mt-3 flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5 text-sm"
		>
			{@render meta()}
		</div>
	{/if}
</div>
