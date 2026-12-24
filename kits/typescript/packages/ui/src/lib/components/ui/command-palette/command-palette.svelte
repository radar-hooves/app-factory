<script lang="ts">
	/**
	 * The ⌘K palette, wired to the same navigation the shell renders.
	 *
	 * It ships beside AppShell because it had the identical coupling: the
	 * reference implementation imported its app's navigation module directly, so
	 * lifting the shell without it would have left the shell's search affordance
	 * pointing at nothing. One nav config now feeds both.
	 *
	 * The shortcut is bound here rather than in the consuming layout — every app
	 * that had a palette had re-typed the same `(metaKey || ctrlKey) && 'k'`
	 * handler, and one of them then needed a synthetic-keydown hack to reach it
	 * from the shell. Owning the binding removes both.
	 *
	 *     let paletteOpen = $state(false);
	 *     <AppShell {nav} onSearch={() => (paletteOpen = true)}>…</AppShell>
	 *     <CommandPalette bind:open={paletteOpen} {nav} onNavigate={goto} />
	 *
	 * `query` is the text in the input, bindable, so an app can offer a row that
	 * acts on what was typed ("Ask the agent: …", "Search everything for …"). Pass
	 * `forceMount` on that row, or the palette's own filter hides it the moment
	 * the text matches no label. In `lead` it renders above the nav group and
	 * ungrouped, so it leads whether or not the text also matches a destination
	 * (the filter's sort moves every group after it), and it is what answers a
	 * text nothing else matches, so no "No results." line is drawn over it
	 * unless there is also a `search`.
	 * `children` is for groups of the app's own, beneath the nav group:
	 *
	 *     <CommandPalette bind:open bind:query {nav}>
	 *       {#snippet lead()}
	 *         {#if query.trim()}
	 *           <Command.Item forceMount value="ask" onSelect={() => ask(query)}>Ask: {query}</Command.Item>
	 *         {/if}
	 *       {/snippet}
	 *     </CommandPalette>
	 *
	 * `search` (`shell.paletteSearch`) answers the typed text from the app. Its
	 * rows are drawn last, in the order given and unfiltered, and never take the
	 * highlight from a row already holding it.
	 */
	import type { Snippet } from 'svelte';
	import { computeCommandScore } from 'bits-ui';
	import * as Command from '#lib/components/ui/command/index.js';
	import {
		isNavGroup,
		navChildren,
		type IconComponent,
		type NavSource
	} from '#lib/components/ui/app-shell/types.js';
	import type {
		PaletteGroup,
		PaletteItem,
		ShellData
	} from '#lib/components/ui/app-shell/shell-data.js';

	let {
		open = $bindable(false),
		query = $bindable(''),
		nav,
		onNavigate,
		placeholder = 'Search…',
		navHeading = 'Navigate',
		emptyText = 'No results.',
		shortcut = true,
		groups = [],
		search,
		failedText = 'Search failed. Try again.',
		lead,
		children
	}: {
		open?: boolean;
		/** What the user has typed. Cleared whenever the palette closes. */
		query?: string;
		/** The same value passed to AppShell. Filter for permissions first. */
		nav?: NavSource;
		/**
		 * How to go somewhere. Apps pass SvelteKit's `goto` for a client-side
		 * transition; the default is a full navigation, so the palette works in an
		 * app with no router rather than silently doing nothing.
		 */
		onNavigate?: (href: string) => void;
		placeholder?: string;
		navHeading?: string;
		emptyText?: string;
		/** Bind ⌘K / Ctrl-K to toggle. Turn off to drive `open` yourself. */
		shortcut?: boolean;
		/** Extra groups of destinations beneath the nav group (`shell.paletteGroups`). */
		groups?: readonly PaletteGroup[];
		/** Answers the typed text (`shell.paletteSearch`). */
		search?: ShellData['paletteSearch'];
		failedText?: string;
		/** App rows above the nav group, left ungrouped so they stay first while
		 *  the filter sorts: an action on what was typed. Given, the palette
		 *  draws no empty line of its own unless it is searching. */
		lead?: Snippet;
		/** Extra command groups: app-specific actions beneath the nav group. */
		children?: Snippet;
	} = $props();

	// A child is listed under its section's name ("Section · page"), so two
	// sections each holding an "Open questions" are told apart; a child that is
	// its section's landing page is the section's own row.
	const items = $derived.by(() => {
		const seen = new Set<string>();
		const rows: { label: string; href: string; icon?: IconComponent }[] = [];
		for (const entry of nav ?? []) {
			for (const item of isNavGroup(entry) ? entry.items : [entry]) {
				const candidates = [
					item,
					...navChildren(item).map((child) => ({
						...child,
						label: `${item.label} · ${child.label}`
					}))
				];
				for (const row of candidates) {
					if (seen.has(row.href)) continue;
					seen.add(row.href);
					rows.push(row);
				}
			}
		}
		return rows;
	});

	// Result rows and their groups are valued by position, under a prefix the
	// filter scores 0: two rows of one name stay two, and the sort leaves them be.
	const RESULT = 'palette-result:';
	const filter = (value: string, typed: string, keywords?: string[]) =>
		value.startsWith(RESULT) ? 0 : computeCommandScore(value, typed, keywords);

	/** The highlighted row's value. */
	let selected = $state('');
	let list = $state<HTMLElement | null>(null);
	const drawn = (value: string) =>
		[...(list?.querySelectorAll<HTMLElement>('[data-slot="command-item"]') ?? [])].some(
			(item) => item.dataset.value === value
		);
	const text = $derived(query.trim());
	let answer = $state.raw<
		{ text: string; groups: readonly PaletteGroup[]; failed: boolean } | undefined
	>();
	// Only an answer for the text now typed is drawn.
	const current = $derived(search && answer?.text === text ? answer : undefined);
	const searching = $derived(Boolean(search && text));

	$effect(() => {
		const run = search;
		const typed = text;
		if (!run || !typed) return;
		const controller = new AbortController();
		let restore: ReturnType<typeof setTimeout> | undefined;
		const pause = setTimeout(async () => {
			let found: readonly PaletteGroup[] = [];
			let failed = false;
			try {
				found = (await run(typed, controller.signal)).filter((group) => group.items.length > 0);
			} catch {
				failed = true;
			}
			if (controller.signal.aborted) return;
			const kept = selected;
			answer = { text: typed, groups: found, failed };
			// bits-ui selects the first row again as rows mount.
			if (kept)
				restore = setTimeout(() => {
					if (drawn(kept)) selected = kept;
				});
		}, 150);
		return () => {
			clearTimeout(pause);
			clearTimeout(restore);
			controller.abort();
		};
	});

	$effect(() => {
		if (open) return;
		query = '';
		answer = undefined;
	});

	function go(href: string) {
		open = false;
		if (onNavigate) onNavigate(href);
		else if (typeof window !== 'undefined') window.location.assign(href);
	}
</script>

<!-- Top-level, with the opt-out inside the handler: a <svelte:document> may not
     sit in a block, and an always-attached listener that returns immediately
     costs nothing next to the dialog it opens. -->
<svelte:document
	onkeydown={(e) => {
		if (!shortcut) return;
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			open = !open;
		}
	}}
/>

{#snippet row(item: PaletteItem)}
	{#if item.icon}<item.icon class="mr-2 size-4" />{/if}
	<span class="min-w-0 break-words">
		{item.label}
		{#if item.detail}<span class="text-muted-foreground block text-xs">{item.detail}</span>{/if}
	</span>
{/snippet}

<Command.Dialog
	bind:open
	bind:value={selected}
	{filter}
	title="Command palette"
	description={placeholder}
>
	<Command.Input {placeholder} bind:value={query} />
	<Command.List bind:ref={list}>
		{@render lead?.()}
		<!-- Result rows are outside the filter's count, so they are counted here. -->
		{#if (!lead || searching) && !current?.groups.length && !current?.failed}
			<Command.Empty>{searching && !current ? 'Searching…' : emptyText}</Command.Empty>
		{/if}

		{#if items.length > 0}
			<Command.Group heading={navHeading}>
				{#each items as item (item.href)}
					<Command.Item onSelect={() => go(item.href)} value={item.label}>
						{#if item.icon}<item.icon class="mr-2 size-4" />{/if}
						{item.label}
					</Command.Item>
				{/each}
			</Command.Group>
		{/if}

		{#each groups as group (group.heading)}
			<Command.Separator />
			<Command.Group heading={group.heading}>
				{#each group.items as item (item.href)}
					<Command.Item
						onSelect={() => go(item.href)}
						value={[group.heading, item.label, item.detail].filter(Boolean).join(' ')}
					>
						{@render row(item)}
					</Command.Item>
				{/each}
			</Command.Group>
		{/each}

		{#if children}
			{#if items.length > 0}<Command.Separator />{/if}
			{@render children()}
		{/if}

		<!-- Last, so a late answer pushes no page down. -->
		{#key current}
			{#each current?.groups ?? [] as group, g}
				<Command.Group forceMount value={`${RESULT}${g}`} heading={group.heading}>
					{#each group.items as item, i}
						<Command.Item onSelect={() => go(item.href)} value={`${RESULT}${g} ${i}`}>
							{@render row(item)}
						</Command.Item>
					{/each}
				</Command.Group>
			{/each}
		{/key}
		{#if current?.failed}
			<div role="status" class="py-6 text-center text-sm">{failedText}</div>
		{/if}
	</Command.List>
</Command.Dialog>
