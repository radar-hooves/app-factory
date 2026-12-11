import type { Component } from 'svelte';

/** What a destructive action asks before it acts. Defaults: the label as the title, "This cannot be undone." */
export type MenuActionConfirm = { title?: string; description?: string; confirmLabel?: string };

/** One thing a record can do. An app writes the list once; the right-click menu and the row's dropdown both read it. */
export type MenuAction = {
	id: string;
	label: string;
	icon?: Component<{ class?: string }>;
	shortcut?: string;
	onSelect?: () => void;
	disabled?: boolean;
	/** Red, and asks before it acts. */
	destructive?: boolean | MenuActionConfirm;
	/** A rule above this item. */
	separatorBefore?: boolean;
	/** A sub-menu; `onSelect` is then unused. */
	children?: MenuAction[];
};
