/**
 * The settings pages this package ships. An app serves them all from one route
 * (`settings/[...page]`) and lists them from here, so a page added here reaches
 * it by taking the version.
 */
import type { Component } from 'svelte';
import ClockClockwise from '#lib/icons/clock-clockwise.svelte';
import ChoresPage from '../chores/chores-page.svelte';
import type { IconComponent, PageType } from '../ui/app-shell/index.js';

/** What the app hands every page. */
export type PageProps = {
	/** The request function; the app's own where its API client stamps every call. */
	fetch?: typeof fetch;
	/** Whether the caller holds a module entitlement. */
	can: (module: string, write?: boolean) => boolean;
	/** What a 401 does: the app's own re-authentication. */
	onunauthorized?: () => void;
};

export type SettingsPageEntry = {
	title: string;
	pageType: PageType;
	/** The nav row. */
	label: string;
	icon: IconComponent;
	/** The entitlement the nav row needs. */
	module: string;
	component: Component<PageProps>;
};

/** Keyed by path under /settings. */
export const settingsPages: Record<string, SettingsPageEntry> = {
	chores: {
		title: 'Chores',
		// A tool page, not the panel its settings siblings are: the table takes the frame.
		pageType: 'tool',
		label: 'Chores',
		icon: ClockClockwise,
		module: 'admin',
		component: ChoresPage
	}
};
