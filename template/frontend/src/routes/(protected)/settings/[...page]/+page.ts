// Every settings page `@poodle64/ui` ships, from this one route. A route of the
// app's own (settings/<path>/+page.svelte) is more specific, so it wins.
import { error } from '@sveltejs/kit';
import { settingsPages } from '#lib/settings/sections.js';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const entry = Object.hasOwn(settingsPages, params.page) ? settingsPages[params.page] : undefined;
	if (!entry) error(404, 'Not found');
	return { title: entry.title, pageType: entry.pageType, component: entry.component };
};
