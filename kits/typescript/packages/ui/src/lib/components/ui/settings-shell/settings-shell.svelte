<script lang="ts" module>
	import type { IconComponent } from '../app-shell/types.js';

	/** A section of a single-route app: identified by `id`, switched by state. */
	export interface SettingsSection {
		id: string;
		label: string;
		icon?: IconComponent;
		badge?: string | number;
	}
	export interface SettingsSectionGroup {
		heading?: string;
		items: SettingsSection[];
	}
</script>

<script lang="ts">
	/**
	 * The settings destination. Inside an AppShell its sections are the rail's
	 * own list (`PageRailRegistration`), under one row back to the app, and the
	 * page renders only the section being read, so the page's own pane and
	 * aside stay free. The bar names "Settings › Account". Outside a shell (a
	 * desktop window) it draws a `panel` frame with the list in its pane.
	 *
	 * The list is AppNav's: the group eyebrow, the active row's edge and tint,
	 * `aria-current`, the segment-safe prefix match. Group by WHOSE setting it
	 * is, the person's then the workspace's; a group with no `items` renders
	 * nothing. One label per row; the page introduces its own sections.
	 */
	import type { Snippet } from 'svelte';
	import AppNav from '../app-shell/app-nav.svelte';
	import { getPageSlots, type PageRailRegistration } from '../app-shell/page.js';
	import type { NavSource } from '../app-shell/types.js';

	type Shared = {
		/** The list's accessible name. */
		listLabel?: string;
		/** What the destination is called, in the bar. */
		title?: string;
		children: Snippet;
	};

	let {
		sections,
		currentPath,
		selected,
		onSelect,
		listLabel = 'Settings sections',
		title = 'Settings',
		children
	}: Shared &
		(
			| {
					/**
					 * ROUTED: the sections, as the package's own navigation vocabulary:
					 * groups of `NavItem` (`{ heading, items }`), bare items, or a mix.
					 * A row at the settings ROOT (`/settings`) needs `exact: true`, or
					 * its prefix match keeps it lit on every section beneath it.
					 */
					sections: NavSource;
					/** The active path. Apps pass `page.url.pathname`, as to AppShell. */
					currentPath?: string;
					selected?: undefined;
					onSelect?: undefined;
			  }
			| {
					/**
					 * STATE-DRIVEN, for a single-route app whose sections swap in place
					 * (canonical-app-shape §Applicability): groups of `SettingsSection`
					 * (`{ id, label, icon? }`). Rows are buttons; `selected` is the
					 * current `id` and `onSelect` fires with the `id` chosen.
					 */
					sections: readonly (SettingsSection | SettingsSectionGroup)[];
					selected: string;
					onSelect: (id: string) => void;
					currentPath?: undefined;
			  }
		) = $props();

	/** The state-driven sections as the rail's vocabulary, the `id` standing as the key. */
	const nav = $derived<NavSource>(
		onSelect
			? (sections as readonly (SettingsSection | SettingsSectionGroup)[]).map((entry) =>
					'items' in entry
						? { heading: entry.heading, items: entry.items.map(({ id, ...rest }) => ({ ...rest, href: id })) }
						: (({ id, ...rest }) => ({ ...rest, href: id }))(entry)
				)
			: (sections as NavSource)
	);

	const slots = getPageSlots();

	$effect(() => {
		if (!slots) return;
		const registration: PageRailRegistration = {
			title,
			label: listLabel,
			sections: nav,
			currentPath,
			selected,
			onSelect
		};
		slots.rail = registration;
		return () => {
			if (slots.rail === registration) slots.rail = null;
		};
	});
</script>

{#if !slots}
	<div class="ds-page" data-page="panel">
		<div class="ds-page-pane">
			<div class="ds-page-pane-body">
				<AppNav {nav} {currentPath} {selected} {onSelect} label={listLabel} />
			</div>
		</div>
		<div class="ds-page-main">{@render children()}</div>
	</div>
{:else}
	{@render children()}
{/if}
