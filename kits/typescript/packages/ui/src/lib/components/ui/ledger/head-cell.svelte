<script lang="ts">
	/**
	 * One column's head in a head card. A sortable column's head is a button:
	 * a click sorts (largest or newest first, unless `first` says otherwise),
	 * again reverses, a third time restores the list's own order.
	 */
	import ChevronDown from '#lib/icons/caret-down.svelte';
	import ChevronUp from '#lib/icons/caret-up.svelte';
	import { cn } from '#lib/utils.js';
	import { CELL, END, HEAD_TEXT, RING_INSET } from './look.js';

	let {
		label,
		name,
		align = 'start',
		sortable,
		sort,
		first = 'desc',
		onsort,
		owner,
		onresize,
		class: className
	}: {
		/** What the head says. */
		label: string;
		/** The column's whole name, for the sort button's label. */
		name: string;
		align?: 'start' | 'end';
		sortable: boolean;
		/** This column's sort, when it is the one in force. */
		sort: 'asc' | 'desc' | null;
		/** The direction the first click sorts in. */
		first?: 'asc' | 'desc';
		onsort: () => void;
		/** The `data-slot` prefix: the list that owns the head. */
		owner: string;
		/**
		 * Makes the head's right edge a handle: a drag, or an arrow key on it,
		 * resizes the column. `px` is the new width, `commit` false while the
		 * drag is live; a double-click asks for `null`, the module's own width.
		 */
		onresize?: (px: number | null, commit: boolean) => void;
		class?: string;
	} = $props();

	const MIN = 48;
	const STEP = 16;
	let box = $state<HTMLElement>();
	let from: { x: number; w: number } | null = null;

	function down(e: PointerEvent) {
		if (e.button !== 0 || !box) return;
		from = { x: e.clientX, w: box.offsetWidth };
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		e.preventDefault();
	}
	const at = (e: PointerEvent) => Math.max(MIN, Math.round(from!.w + e.clientX - from!.x));
	function move(e: PointerEvent) {
		if (from) onresize?.(at(e), false);
	}
	function up(e: PointerEvent) {
		if (!from) return;
		onresize?.(at(e), true);
		from = null;
	}
	function key(e: KeyboardEvent) {
		if (!box || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
		e.preventDefault();
		onresize?.(Math.max(MIN, box.offsetWidth + (e.key === 'ArrowRight' ? STEP : -STEP)), true);
	}

	const klass = $derived(cn(CELL, HEAD_TEXT, align === 'end' && END, className));
</script>

{#snippet cell()}
{#if sortable}
	<button
		type="button"
		class={cn(
			klass,
			'group flex w-full cursor-pointer items-center gap-0.5 rounded-md hover:text-foreground',
			RING_INSET,
			align === 'end' && 'justify-end',
			sort && 'text-foreground'
		)}
		aria-label={sort
			? `Sorted by ${name}, ${sort === 'desc' ? 'descending' : 'ascending'}. Click ${sort === first ? 'to reverse' : 'for the default order'}`
			: `Sort by ${name}`}
		onclick={onsort}
		data-slot="{owner}-sort"
		data-sort={sort ?? undefined}
	>
		<span class="truncate">{label}</span>
		{#if sort === 'asc'}
			<ChevronUp class="size-3 flex-none" />
		{:else}
			<ChevronDown
				class={cn(
					'size-3 flex-none',
					!sort && 'opacity-0 group-hover:opacity-50 group-focus-visible:opacity-50'
				)}
			/>
		{/if}
	</button>
{:else}
	<span class={cn(klass, onresize && 'block')}>{label}</span>
{/if}
{/snippet}

{#if onresize}
	<div class="relative min-w-0" bind:this={box}>
		{@render cell()}
		<!-- A focusable separator is the ARIA window-splitter widget. -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
		<div
			role="separator"
			aria-orientation="vertical"
			aria-label="Resize {name}"
			tabindex="0"
			class={cn(
				'group/resize absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize touch-none',
				RING_INSET
			)}
			onpointerdown={down}
			onpointermove={move}
			onpointerup={up}
			onpointercancel={up}
			onkeydown={key}
			ondblclick={() => onresize(null, true)}
			data-slot="{owner}-resize"
		>
			<span
				class="bg-border group-hover/resize:bg-primary group-focus-visible/resize:bg-primary absolute top-2 right-0 h-5 w-px"
			></span>
		</div>
	</div>
{:else}
	{@render cell()}
{/if}
