/**
 * What a page this package ships is, and what an app hands it. Each part exports
 * its own group, keyed by path under /settings (`choresPages` from
 * `@poodle64/ui/chores`): an app spreads the groups of the parts it mounts into
 * one registry, serves it from one route (`settings/[...page]`) and lists it, so
 * a page a part adds reaches the app by taking the version.
 */
import type { Component } from 'svelte';
import type { IconComponent, PageType } from '../ui/app-shell/index.js';

/** What the app hands every page. */
export type PageProps = {
	/** The root of the app's API, under which a page finds its part's routes. */
	apiRoot: string;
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
