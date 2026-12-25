<script lang="ts">
	/** One many-valued field of `Find`: a closed control naming what is picked, opening a searchable list. */
	import * as Popover from '../popover/index.js';
	import Command from '../command/command.svelte';
	import CommandInput from '../command/command-input.svelte';
	import CommandList from '../command/command-list.svelte';
	import CommandEmpty from '../command/command-empty.svelte';
	import CommandItem from '../command/command-item.svelte';
	import CaretDown from '#lib/icons/caret-down.svelte';
	import type { FindField } from './types.js';

	let { field, onpick }: { field: FindField; onpick?: (option: string) => void } = $props();

	let open = $state(false);
	let text = $state('');
	let content = $state<HTMLElement | null>(null);

	const picked = $derived(field.options.filter((o) => o.active).map((o) => o.label));
	const shown = $derived(
		field.options.filter((o) => o.label.toLowerCase().includes(text.trim().toLowerCase()))
	);
	const summary = $derived(
		picked.length > 2 ? `${picked.slice(0, 2).join(', ')} +${picked.length - 2}` : picked.join(', ')
	);

	// A touch screen's keyboard comes only when the box is tapped.
	function focusOnOpen(e: Event) {
		if (!window.matchMedia('(pointer: coarse)').matches) return;
		e.preventDefault();
		content?.focus();
	}
</script>

<Popover.Root bind:open onOpenChange={() => (text = '')}>
	<Popover.Trigger
		class="border-border hover:bg-muted focus-visible:ring-ring flex h-8 w-full min-w-0 items-center gap-2 rounded-md border px-2.5 text-left text-sm focus-visible:ring-1 focus-visible:outline-none pointer-coarse:h-11"
		aria-label="{field.label}: {picked.length ? picked.join(', ') : 'any'}"
		data-slot="find-field"
	>
		<span class="text-muted-foreground flex-none">{field.label}</span>
		<span class="min-w-0 flex-1 truncate text-right">{summary || 'Any'}</span>
		<CaretDown class="text-muted-foreground size-3.5 flex-none" />
	</Popover.Trigger>
	<Popover.Content
		bind:ref={content}
		class="w-(--bits-popover-anchor-width) min-w-56 p-0"
		align="start"
		role="dialog"
		aria-label={field.label}
		onOpenAutoFocus={focusOnOpen}
	>
		<Command shouldFilter={false} label={field.label} class="pointer-coarse:**:data-[slot=input-group]:h-11!">
			<CommandInput bind:value={text} placeholder="Type to find" aria-label="Find {field.label}" />
			<CommandList aria-label={field.label} aria-multiselectable="true">
				{#if !shown.length}<CommandEmpty>No match</CommandEmpty>{/if}
				{#each shown as o (o.key)}
					<CommandItem
						value={o.key}
						onSelect={() => onpick?.(o.key)}
						aria-checked={o.active}
						data-checked={o.active}
						class="pointer-coarse:min-h-11"
					>
						<span class="min-w-0 flex-1 truncate">{o.label}</span>
						{#if o.count !== undefined}
							<span class="text-muted-foreground text-xs tabular-nums">{o.count}</span>
						{/if}
					</CommandItem>
				{/each}
			</CommandList>
		</Command>
	</Popover.Content>
</Popover.Root>
