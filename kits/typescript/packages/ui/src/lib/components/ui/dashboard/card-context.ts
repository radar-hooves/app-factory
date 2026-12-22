import type { Snippet } from 'svelte';

/** The context a card body reads to reach its own header strip. */
export const CARD_STRIP = Symbol('dashboard-card-strip');

export interface CardStrip {
	set(content: Snippet | undefined): void;
}
