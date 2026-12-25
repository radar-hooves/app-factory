/**
 * The ledger's look, held once for every list that wears it: the Ledger and
 * the RecordList. A head card, row cards with hairlines between rows, and each
 * group's label on the page ground.
 */

/**
 * The layout a list's own width picks: a phone's list below 480px, the wide
 * tracks from 1200px, the narrow tracks between. The list's width, not the
 * window's: beside a ContextColumn at 1280px with the rail open it is 588px,
 * which is a laptop's list, not a phone's.
 */
export const PHONE_BELOW = 480;
export const WIDE_FROM = 1200;
export function listLayout(width: number): 'phone' | 'narrow' | 'wide' {
	return width === 0 ? 'narrow' : width < PHONE_BELOW ? 'phone' : width >= WIDE_FROM ? 'wide' : 'narrow';
}

/**
 * A wide list reads as columns of rows, never one row across the whole screen:
 * a name and its value 100rem apart cannot be followed by the eye, and a list
 * held to a measure leaves a band beside it. Rows flow into as many lanes as
 * each hold a lane's own minimum (the name track, 9rem a further column and a
 * margin, never under 40rem) and at least four rows, so a list of five columns
 * keeps one lane until the frame is twice its minimum.
 */
export const LANE_GAP = 1.5;
export function laneCount(width: number, columns: number, rows: number): number {
	const min = Math.max(40, 24 + 9 * (columns - 1));
	const fit = Math.floor((width / 16 + LANE_GAP) / (min + LANE_GAP));
	return Math.max(1, Math.min(fit, Math.floor(rows / 4)));
}

export const CELL = 'min-w-0 truncate px-2';
export const END = 'pr-5 text-right';
/** The row's height rides the package's density ramp: 3.5rem, 3rem compact. */
export const ROW_HEIGHT = 'min-height: calc(var(--ds-control-height-md) + 1rem);';
/** The row text's size, between the body and the small print. */
export const ROW_TEXT = 'text-[0.8125rem]';
/** The hairline between two rows of one card. */
export const RULE = 'border-border/60 border-t';
/** The card that holds a group's rows. */
export const CARD = 'bg-card border-border overflow-hidden rounded-lg border';
/** The head card, and the ground behind it that hides the rows scrolling under it. */
export const HEAD_GROUND = 'bg-background sticky top-0 z-3 pb-3';
export const HEAD = 'bg-card border-border grid h-9 items-center rounded-lg border';
/** Over grouped rows the heads are labels on the ground, not a card detached above the first group's heading. */
export const HEAD_GROUPED = 'rounded-none border-0 border-b bg-transparent';
export const HEAD_TEXT = 'ds-label';
/** A group's label line on the ground; the spacing is padding, so a measured height is the height it takes. */
export const GROUP = 'text-muted-foreground h-7 text-xs';
/** A group's heading, a subsection's on the type scale: a step over the rows, a step under the list's title. */
export const GROUP_LABEL = 'text-foreground text-body font-semibold';
export const groupSpacing = (index: number) => (index > 0 ? 'pt-4.5 pb-1.5' : 'pb-1.5');
/** The house focus ring, and the same ring drawn inside a control that fills a clipped card. */
export const RING = 'focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:outline-none';
export const RING_INSET =
	'focus-visible:inset-ring-ring/50 focus-visible:inset-ring-3 focus-visible:outline-none';
/** A phone row's controls keep the 44px touch floor at a coarse pointer. */
export const TAP = 'pointer-coarse:[&_:is(a,button)]:min-h-11 pointer-coarse:[&_:is(a,button)]:min-w-11';
/**
 * A list's scroller reserves its scroll bar's gutter out of the 0.5rem beside
 * its cards, and out of the margin past that, so the cards end where the bar
 * and the section above do, with a scroll bar or without.
 */
export function gutterInset(outer: number, inner: number): string {
	const spare = `0.5rem - ${Math.max(0, outer - inner)}px`;
	return `padding-right: max(0px, ${spare}); margin-right: min(0px, ${spare});`;
}
/**
 * A cell over an openable row lets a click through to the row beneath it, and
 * gives one back to any control a module's cell renders, so a link or a button
 * in a cell is never silently inert.
 */
export const THROUGH =
	'pointer-events-none [&_:is(a,button,input,select,textarea,label,summary,[role=button],[role=link],[role=checkbox],[tabindex])]:pointer-events-auto';
