import ClockClockwise from '@poodle64/ui/icons/clock-clockwise';
import Palette from '@poodle64/ui/icons/palette';
import SlidersHorizontal from '@poodle64/ui/icons/sliders-horizontal';
import Users from '@poodle64/ui/icons/users';
import { toItems, type NavSource } from '@poodle64/ui/app-shell';
import { shell } from '#lib/shell.js';
import { auth } from '#lib/auth.svelte.js';
import { appSettingsSections } from './app';

/**
 * Everything the settings destination lists: this app's own groups (`./app`),
 * then the workspace's own (its Members, under the name the frame declares:
 * the same frame as every other setting, never a page of its own), then the
 * factory's "This deployment", the operator-facing runtime settings
 * any declared Setting joins (app-factory docs/design/settings.md), and the app's Colours (the palette, `#lib/settings/palette.ts`). That group is shown
 * only to whoever holds the admin entitlement; a caller without it sees the
 * app's groups alone, rather than a 403 page, since the rail's own Settings row
 * is what sent them here.
 *
 * Read inside a `$derived`, so the list follows the auth store.
 */
export function settingsSections(): NavSource {
	return [
		...appSettingsSections(),
		{
			heading: `This ${shell.workspaceLabel.toLowerCase()}`,
			items: [{ href: '/settings/members', label: 'Members', icon: Users }]
		},
		{
			heading: 'This deployment',
			items: auth.can('admin')
				? [
						{ href: '/settings/application', label: 'Application', icon: SlidersHorizontal },
						{ href: '/settings/colours', label: 'Colours', icon: Palette },
						{ href: '/settings/chores', label: 'Chores', icon: ClockClockwise }
					]
				: []
		}
	];
}

/** Where `/settings` goes: the first page the caller can open, if any. */
export function firstSettingsHref(sections: NavSource): string | undefined {
	return toItems(sections)[0]?.href;
}
