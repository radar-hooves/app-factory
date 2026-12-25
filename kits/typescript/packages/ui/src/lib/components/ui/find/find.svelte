<script lang="ts">
	/**
	 * The household's one Find: a search box, views, filter chips, many-valued
	 * fields, the page's own conditions and saved searches, as one titled section of the page's context column (so it folds like the rest).
	 * Every list page draws it the same way, whatever the list: the page owns the
	 * query, which view and filters are on and what is saved, and answers the
	 * callbacks. A part it gives nothing for is not drawn.
	 * It never takes focus by itself, so on a phone the sheet it opens in shows
	 * the filters and the keyboard comes only when the box is tapped.
	 */
	import { tick, untrack, type Snippet } from 'svelte';
	import Panel from '../panel/panel.svelte';
	import FieldPicker from './find-field.svelte';
	import Segmented from '../segmented/segmented.svelte';
	import * as AlertDialog from '../alert-dialog/index.js';
	import * as DropdownMenu from '../dropdown-menu/index.js';
	import { Input } from '../input/index.js';
	import Button from '../button/button.svelte';
	import Search from '#lib/icons/magnifying-glass.svelte';
	import X from '#lib/icons/x.svelte';
	import Check from '#lib/icons/check.svelte';
	import DotsThree from '#lib/icons/dots-three.svelte';
	import { cn } from '#lib/utils.js';
	import type { FindApplied, FindField, FindFilter, FindSaved } from './types.js';

	let {
		query = $bindable(''),
		filters = [],
		views = [],
		fields = [],
		applied = [],
		saved = [],
		title = 'Find',
		placeholder = 'Search',
		onquery,
		onfilter,
		onview,
		onfield,
		onunapply,
		onsave,
		onrename,
		onapply,
		onremove,
		onclear,
		children,
		class: className
	}: {
		/** The search text. The page filters its list by it. */
		query?: string;
		filters?: FindFilter[];
		/** The list's own views; one is always `active`. */
		views?: FindFilter[];
		fields?: FindField[];
		/** Every filter that is on and that the search box, views, chips and fields do not show. */
		applied?: FindApplied[];
		saved?: FindSaved[];
		title?: string;
		placeholder?: string;
		/** The search text changed (the form to use where `query` is not bound, as in ContextColumn's `find`). */
		onquery?: (query: string) => void;
		/** A chip was tapped: turn that filter on or off. */
		onfilter?: (key: string) => void;
		onview?: (key: string) => void;
		/** A field's value was picked: turn it on or off. */
		onfield?: (field: string, option: string) => void;
		/** Take this applied filter off. */
		onunapply?: (key: string) => void;
		/**
		 * Keep the current search under this name; given, "Save this search" shows.
		 * `replaces` is the saved search that already has the name, which this one
		 * takes the place of.
		 */
		onsave?: (name: string, replaces?: string) => void;
		/** Given, each saved search has a menu to rename or delete it. */
		onrename?: (id: string, name: string) => void;
		onapply?: (id: string) => void;
		/** Delete a saved search; Find asks first. */
		onremove?: (id: string) => void;
		/** Clear the query and every filter (not the view); given, "Clear" shows while any is set. */
		onclear?: () => void;
		/** Conditions the page draws itself; it lists those that are on in `applied`. */
		children?: Snippet;
		class?: string;
	} = $props();

	const active = $derived(
		query !== '' ||
			applied.length > 0 ||
			filters.some((f) => f.active) ||
			fields.some((f) => f.options.some((o) => o.active))
	);
	const view = $derived(views.find((v) => v.active)?.key);
	let naming = $state(false);
	let name = $state('');
	let renaming = $state<string | null>(null);
	let newName = $state('');
	let deleting = $state<FindSaved | null>(null);
	let asking = $state(false);
	let body = $state<HTMLElement | null>(null);
	let opener: HTMLElement | null = null;

	const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
	/** The saved search of this name: the exact one, else one that differs only in case. */
	const named = (label: string) =>
		saved.find((s) => s.label === label) ?? saved.find((s) => same(s.label, label));
	const replaced = $derived(named(name.trim()));
	// No rename makes a pair differing only in case; one already in a pair keeps its name.
	const taken = $derived.by(() => {
		const label = newName.trim();
		const own = saved.find((s) => s.id === renaming)?.label ?? '';
		return saved.some(
			(s) => s.id !== renaming && (s.label === label || (same(s.label, label) && !same(own, label)))
		);
	});

	function save() {
		const label = name.trim();
		if (!label) return;
		if (replaced) onsave?.(replaced.label, replaced.id);
		else onsave?.(label);
		stopNaming();
	}

	function stopNaming() {
		name = '';
		naming = false;
		refocus('[data-slot="find-save"]');
	}

	/** The control that had focus may be gone: keep focus in Find. */
	async function refocus(selector?: string) {
		await tick();
		const next = selector ? body?.querySelector<HTMLElement>(selector) : null;
		(next ?? body)?.focus();
	}

	// The page may take its time to remove a chip or a saved search: if the one
	// holding focus goes, focus stays in Find.
	$effect.pre(() => {
		void applied.map((a) => a.key);
		void saved.map((s) => s.id);
		const had = document.activeElement as HTMLElement | null;
		if (!had || !untrack(() => body)?.contains(had)) return;
		tick().then(() => {
			const now = document.activeElement;
			if (had.isConnected || (now && !now.contains(body))) return;
			refocus(had.dataset.slot === 'find-applied' ? '[data-slot="find-applied"]' : undefined);
		});
	});

	function rename(s: FindSaved) {
		const label = newName.trim();
		if (!label || taken) return;
		if (label !== s.label) onrename?.(s.id, label);
		stopRenaming(s.id);
	}

	function stopRenaming(id: string) {
		renaming = null;
		refocus(`[data-saved="${CSS.escape(id)}"]`);
	}

	function ask(s: FindSaved, from: HTMLElement | null) {
		opener = from;
		deleting = s;
		asking = true;
	}

	async function restore(e: Event) {
		e.preventDefault();
		await tick();
		if (opener?.isConnected) opener.focus();
		else refocus();
	}

	const focus = (el: HTMLElement) => el.focus();
</script>

<Panel {title} class={cn('shrink-0', className)} data-slot="find">
	<div bind:this={body} tabindex="-1" class="flex flex-col gap-3 outline-none">
		<div class="relative">
			<Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
			<Input
				type="search"
				bind:value={query}
				{placeholder}
				aria-label={title}
				oninput={() => onquery?.(query)}
				enterkeyhint="search"
				autocomplete="off"
				class="pl-8 pointer-coarse:h-11"
				data-slot="find-input"
			/>
		</div>

		{#if views.length}
			<Segmented
				bind:value={() => view ?? views[0]!.key, (v) => onview?.(v)}
				options={views.map((v) => ({ value: v.key, label: v.label, count: v.count }))}
				label="{title} view"
				class="max-w-full flex-wrap self-start pointer-coarse:*:h-11"
			/>
		{/if}

		{#if filters.length}
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="{title} filters">
				{#each filters as f (f.key)}
					<button
						type="button"
						aria-pressed={f.active}
						onclick={() => onfilter?.(f.key)}
						class={cn(
							'focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors focus-visible:ring-1 focus-visible:outline-none pointer-coarse:h-11',
							f.active
								? 'border-primary bg-primary/10 text-foreground'
								: 'border-border text-muted-foreground hover:text-foreground'
						)}
						data-slot="find-chip"
					>
						{f.label}
						{#if f.count !== undefined}<span class="tabular-nums opacity-70">{f.count}</span>{/if}
					</button>
				{/each}
			</div>
		{/if}

		{#each fields as f (f.key)}
			<FieldPicker field={f} onpick={(option) => onfield?.(f.key, option)} />
		{/each}

		{@render children?.()}

		{#if applied.length}
			<ul class="flex flex-wrap gap-1.5" aria-label="{title}: also filtering by">
				{#each applied as a (a.key)}
					<li class="max-w-full">
						<button
							type="button"
							class="border-primary bg-primary/10 focus-visible:ring-ring inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-left text-xs focus-visible:ring-1 focus-visible:outline-none pointer-coarse:min-h-11"
							aria-label="Remove filter: {a.label}"
							onclick={(e) => {
								e.currentTarget.focus();
								onunapply?.(a.key);
							}}
							data-slot="find-applied"
						>
							<span class="min-w-0 break-words">{a.label}</span>
							<X class="size-3 flex-none" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if onclear && active}
			<Button
				variant="ghost"
				size="sm"
				class="self-start pointer-coarse:h-11"
				onclick={() => {
					onclear();
					refocus();
				}}
				data-slot="find-clear"
			>
				<X /> Clear
			</Button>
		{/if}

		{#if saved.length || onsave}
			<div class="border-border flex flex-col gap-1 border-t pt-3" data-slot="find-saved">
				<span class="ds-label">Saved searches</span>
				{#each saved as s (s.id)}
					{#if renaming === s.id}
						<form
							class="flex flex-wrap items-center gap-1.5"
							onsubmit={(e) => {
								e.preventDefault();
								rename(s);
							}}
						>
							<Input
								bind:value={newName}
								{@attach focus}
								onkeydown={(e: KeyboardEvent) => {
									if (e.key !== 'Escape') return;
									e.preventDefault();
									e.stopPropagation();
									stopRenaming(s.id);
								}}
								aria-label="New name for {s.label}"
								autocomplete="off"
								class="min-w-0 basis-full pointer-coarse:h-11"
							/>
							<Button type="submit" size="sm" class="pointer-coarse:h-11" disabled={!newName.trim() || taken}>
								Rename
							</Button>
							<Button variant="ghost" size="sm" class="pointer-coarse:h-11" onclick={() => stopRenaming(s.id)}>
								Cancel
							</Button>
							<p class="text-muted-foreground basis-full text-xs empty:hidden" role="status">
								{taken ? 'Another saved search has that name.' : ''}
							</p>
						</form>
					{:else}
						<div class="flex items-center gap-1">
							<button
								type="button"
								class={cn(
									'hover:bg-muted focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm focus-visible:ring-1 focus-visible:outline-none pointer-coarse:min-h-11',
									s.active && 'bg-muted font-semibold'
								)}
								aria-current={s.active ? 'true' : undefined}
								onclick={() => onapply?.(s.id)}
								data-saved={s.id}
							>
								<span class="truncate">{s.label}</span>
								{#if s.active}<Check class="size-3.5 flex-none" />{/if}
							</button>
							{#if onrename}
								<DropdownMenu.Root>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<Button
												{...props}
												variant="ghost"
												size="icon-sm"
												class="pointer-coarse:size-11"
												aria-label="Actions for {s.label}"
												data-actions={s.id}
											>
												<DotsThree />
											</Button>
										{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content
										align="end"
										onCloseAutoFocus={(e) => {
											if (renaming !== null || asking) e.preventDefault();
										}}
									>
										<DropdownMenu.Item
											class="pointer-coarse:min-h-11"
											onSelect={() => {
												newName = s.label;
												renaming = s.id;
											}}
										>
											Rename
										</DropdownMenu.Item>
										{#if onremove}
											<DropdownMenu.Item
												variant="destructive"
												class="pointer-coarse:min-h-11"
												onSelect={() =>
													ask(s, body?.querySelector<HTMLElement>(`[data-actions="${CSS.escape(s.id)}"]`) ?? null)}
											>
												Delete
											</DropdownMenu.Item>
										{/if}
									</DropdownMenu.Content>
								</DropdownMenu.Root>
							{:else if onremove}
								<Button
									variant="ghost"
									size="icon-sm"
									class="pointer-coarse:size-11"
									aria-label="Remove {s.label}"
									onclick={(e: MouseEvent) => ask(s, e.currentTarget as HTMLElement)}
								>
									<X />
								</Button>
							{/if}
						</div>
					{/if}
				{/each}
				{#if onsave && active}
					{#if naming}
						<form
							class="flex flex-wrap items-center gap-1.5"
							onsubmit={(e) => {
								e.preventDefault();
								save();
							}}
						>
							<Input
								bind:value={name}
								{@attach focus}
								onkeydown={(e: KeyboardEvent) => {
									if (e.key !== 'Escape') return;
									e.preventDefault();
									e.stopPropagation();
									stopNaming();
								}}
								placeholder="Name this search"
								aria-label="Name this search"
								autocomplete="off"
								class="min-w-0 flex-1 pointer-coarse:h-11"
							/>
							<Button type="submit" size="sm" class="pointer-coarse:h-11" disabled={!name.trim()}>
								{replaced ? 'Replace' : 'Save'}
							</Button>
							<p class="text-muted-foreground basis-full text-xs empty:hidden" role="status">
								{replaced ? `Replaces the saved search “${replaced.label}”.` : ''}
							</p>
						</form>
					{:else}
						<Button variant="ghost" size="sm" class="self-start pointer-coarse:h-11" onclick={() => (naming = true)} data-slot="find-save">
							Save this search
						</Button>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</Panel>

{#if onremove}
	<AlertDialog.Root bind:open={asking}>
		<AlertDialog.Content onCloseAutoFocus={restore}>
			<AlertDialog.Header>
				<AlertDialog.Title>Delete “{deleting?.label}”?</AlertDialog.Title>
				<AlertDialog.Description>The saved search is deleted. The list is not changed.</AlertDialog.Description>
			</AlertDialog.Header>
			<AlertDialog.Footer>
				<AlertDialog.Cancel class="pointer-coarse:h-11">Cancel</AlertDialog.Cancel>
				<AlertDialog.Action
					variant="destructive"
					class="pointer-coarse:h-11"
					onclick={() => {
						onremove(deleting!.id);
						asking = false;
					}}
				>
					Delete
				</AlertDialog.Action>
			</AlertDialog.Footer>
		</AlertDialog.Content>
	</AlertDialog.Root>
{/if}
