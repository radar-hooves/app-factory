<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface SettingsTab {
		/** Also the URL hash that opens the tab. */
		id: string;
		label: string;
		icon: Component<{ class?: string }>;
		content: Component;
	}
</script>

<script lang="ts">
	/**
	 * A desktop app's Settings window (Tauri): a draggable header of tabs over a
	 * scrolling body. `location.hash` picks the tab and Escape closes the window.
	 * The app needs `core:window:allow-close` and `core:window:allow-start-dragging`.
	 */
	import { tick, type Snippet } from 'svelte';
	import { Tabs } from 'bits-ui';
	import { isTauri } from '@tauri-apps/api/core';
	import { getCurrentWindow } from '@tauri-apps/api/window';

	let {
		tabs,
		actions
	}: {
		tabs: readonly SettingsTab[];
		/** Top right of the header: an info button, or Linux window controls. */
		actions?: Snippet;
	} = $props();

	const LAST_TAB = 'ds-settings-window-tab';

	const known = (id: string | null) => tabs.find((tab) => tab.id === id)?.id;

	function fromHash() {
		if (typeof location === 'undefined') return undefined;
		let id = location.hash.slice(1);
		try {
			id = decodeURIComponent(id);
		} catch {
			// A malformed escape is an unknown tab.
		}
		return known(id);
	}

	function remembered() {
		try {
			return known(localStorage.getItem(LAST_TAB));
		} catch {
			return undefined;
		}
	}

	const resolve = () => fromHash() ?? remembered() ?? tabs[0]?.id ?? '';

	let selected = $state(resolve());
	let body = $state<HTMLElement>();
	let list = $state<HTMLElement | null>(null);

	$effect(() => {
		const id = selected;
		try {
			localStorage.setItem(LAST_TAB, id);
		} catch {
			// Remembering the tab is a convenience.
		}
		if (body) body.scrollTop = 0;
	});

	// A trigger selects itself on focus, and WebKit hands focus back to it when a
	// hidden window is shown: the focus has to move with a hash set from outside.
	async function onHashChange() {
		const onTab = list?.contains(document.activeElement);
		selected = resolve();
		if (!onTab) return;
		await tick();
		list?.querySelector<HTMLElement>('[data-state="active"]')?.focus();
	}

	function onKeydown(event: KeyboardEvent) {
		// An open select, dialogue or popover prevents the default: Escape is its own.
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		// WebKit ends a composition with keyCode 229 and isComposing already false.
		if (event.isComposing || event.keyCode === 229) return;
		if (isTauri()) void getCurrentWindow().close();
	}
</script>

<svelte:window onhashchange={onHashChange} onkeydown={onKeydown} />

<Tabs.Root
	bind:value={() => selected, (id) => (location.hash = id)}
	data-slot="settings-window"
	data-ds-density="compact"
	class="bg-background text-foreground flex h-dvh flex-col overflow-hidden [&_[data-slot=input]]:h-7 [&_[data-slot=input]]:text-[0.8125rem] [&_[data-slot=textarea]]:text-[0.8125rem]"
>
	<!-- 52px is AppKit's title bar; the side columns keep the tabs clear of the traffic lights. -->
	<header
		data-slot="settings-window-header"
		data-tauri-drag-region="deep"
		class="border-border grid h-[52px] flex-none grid-cols-[minmax(80px,1fr)_auto_minmax(80px,1fr)] items-center border-b select-none"
	>
		<Tabs.List bind:ref={list} class="col-start-2 flex items-center gap-1">
			{#each tabs as tab (tab.id)}
				<Tabs.Trigger
					value={tab.id}
					class="text-muted-foreground hover:text-foreground data-active:bg-muted dark:data-active:bg-card data-active:text-foreground focus-visible:ring-ring flex h-[44px] min-w-[72px] flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 text-xs leading-4 font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none data-active:font-semibold [&[data-state=active]>svg]:text-primary"
				>
					<tab.icon class="size-[17px] flex-none" />
					{tab.label}
				</Tabs.Trigger>
			{/each}
		</Tabs.List>
		{#if actions}
			<div class="col-start-3 flex items-center justify-end gap-1 pr-3">{@render actions()}</div>
		{/if}
	</header>
	<div bind:this={body} data-slot="settings-window-body" class="min-h-0 flex-1 overflow-y-auto">
		{#each tabs as tab (tab.id)}
			<Tabs.Content value={tab.id} class="outline-none">
				{#if selected === tab.id}
					<div class="flex flex-col gap-4 px-5 py-4">
						<tab.content />
					</div>
				{/if}
			</Tabs.Content>
		{/each}
	</div>
</Tabs.Root>
