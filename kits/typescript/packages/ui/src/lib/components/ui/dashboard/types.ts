import type { Component } from 'svelte';

/** One card on a dashboard: which component, its config, where it sits (in cells) and whether it is pinned. */
export interface DashboardItem {
	id: string;
	component: string;
	config: Record<string, unknown>;
	x: number;
	y: number;
	w: number;
	h: number;
	pinned: boolean;
}

/** The app's own card body for one component key. It gets its config and nothing else. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each card types its own config
export type DashboardCard = Component<{ config: any }>;

/** Per-component size limits in cells. */
export type DashboardConstraints = Record<
	string,
	{ min?: { w: number; h: number }; max?: { w: number; h: number } | null }
>;

/** A component the surface declares (`GET {endpoint}/components`). */
export interface DashboardComponent {
	key: string;
	surface: string;
	title: string;
	description: string;
	size: { w: number; h: number };
	min: { w: number; h: number };
	max: { w: number; h: number } | null;
	config_schema: Record<string, unknown> | null;
}

/** A preset layout a surface declares (`GET {endpoint}/presets`). */
export interface DashboardPreset {
	key: string;
	surface: string;
	title: string;
	default: boolean;
	items: DashboardItem[];
}

export interface DashboardSummary {
	id: string;
	surface: string;
	name: string;
	position: number;
	version: number;
}

export interface DashboardDocument extends DashboardSummary {
	items: DashboardItem[];
}
