import ClockClockwise from '#lib/icons/clock-clockwise.svelte';
import type { SettingsPageEntry } from '../pages/index.js';
import ChoresPage from './chores-page.svelte';

/** The chores part's settings pages, keyed by path under /settings. */
export const choresPages: Record<string, SettingsPageEntry> = {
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

export { ChoresPage, ChoresPage as default };
