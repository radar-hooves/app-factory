/** The palette editor's model: what can be edited, how each colour is read back, and the contrast it must keep. */

export type Mode = 'light' | 'dark';
/** The operator's colours, a hex colour per custom property per mode: what `GET /api/palette/` answers. */
export type Palette = { light: Record<string, string>; dark: Record<string, string> };

/** One colour the page paints, named in the words of what it paints. */
export type PaletteColour = {
	/** The custom property, e.g. `--ds-color-background`; declared on `:root` and `.dark`, never on an inner element. */
	name: string;
	/** What it paints, in plain words: "Page background", "Holiday text". */
	label: string;
	/** The heading it is listed under. */
	group: string;
};

/** Text (or a line) and the fill it is read on. */
export type PalettePair = {
	ink: string;
	on: string;
	label: string;
	/** The contrast it must keep. Defaults to 4.5, the floor for text. */
	min?: number;
	/** Whether Save refuses a pair below `min` that the operator has edited. Defaults to true; a line is shown, not guarded. */
	guard?: boolean;
};

export type PaletteSpec = { colours: PaletteColour[]; pairs: PalettePair[] };

const SURFACES = [
	['--ds-color-background', 'the page background'],
	['--ds-color-surface-1', 'the sidebar and bars'],
	['--ds-color-surface-2', 'cards and panels'],
	['--ds-color-surface-3', 'menus and raised panels']
] as const;

/** What the kit paints with. Status colours (success, warning, error, info) are fixed by the design tokens and not listed. */
export const KIT_SPEC: PaletteSpec = {
	colours: [
		{ name: '--ds-color-background', label: 'Page background', group: 'Page' },
		{ name: '--ds-color-foreground', label: 'Body text', group: 'Page' },
		{ name: '--ds-color-muted-foreground', label: 'Quiet text', group: 'Page' },
		{ name: '--ds-color-surface-1', label: 'Sidebar and bars', group: 'Surfaces' },
		{ name: '--ds-color-surface-2', label: 'Cards and panels', group: 'Surfaces' },
		{ name: '--ds-color-surface-3', label: 'Menus and raised panels', group: 'Surfaces' },
		{ name: '--ds-color-border', label: 'Lines and table grid', group: 'Lines' },
		{ name: '--ds-color-border-strong', label: 'Strong lines and input outlines', group: 'Lines' },
		{ name: '--ds-color-primary', label: 'Buttons and highlights', group: 'Accent' },
		{ name: '--ds-color-primary-foreground', label: 'Text on buttons', group: 'Accent' },
		{ name: '--ds-color-ring', label: 'Focus ring', group: 'Accent' }
	],
	pairs: [
		...SURFACES.flatMap(([on, where]) => [
			{ ink: '--ds-color-foreground', on, label: `Body text on ${where}` },
			{ ink: '--ds-color-muted-foreground', on, label: `Quiet text on ${where}` }
		]),
		{
			ink: '--ds-color-primary-foreground',
			on: '--ds-color-primary',
			label: 'Text on buttons'
		},
		{
			ink: '--ds-color-border',
			on: '--ds-color-background',
			label: 'Lines on the page background',
			min: 1.3,
			guard: false
		},
		{
			ink: '--ds-color-border',
			on: '--ds-color-surface-2',
			label: 'Lines on cards and panels',
			min: 1.3,
			guard: false
		}
	]
};

/** The kit's colours, then the app's own. */
export function merge(extra?: PaletteSpec): PaletteSpec {
	return {
		colours: [...KIT_SPEC.colours, ...(extra?.colours ?? [])],
		pairs: [...KIT_SPEC.pairs, ...(extra?.pairs ?? [])]
	};
}

type Rgba = [number, number, number, number];

export function parseHex(hex: string): Rgba {
	const digits = hex.replace('#', '');
	const byte = (i: number) => parseInt(digits.slice(i, i + 2), 16);
	return [byte(0), byte(2), byte(4), digits.length >= 8 ? byte(6) : 255];
}

export function toHex([r, g, b, a]: Rgba): string {
	const two = (n: number) => Math.round(n).toString(16).padStart(2, '0');
	return `#${two(r)}${two(g)}${two(b)}${a < 255 ? two(a) : ''}`;
}

/** `top` laid over the opaque `base`, as the eye sees a translucent ink on its fill. */
function over(top: Rgba, base: Rgba): Rgba {
	const a = top[3] / 255;
	return [0, 1, 2].map((i) => top[i] * a + base[i] * (1 - a)).concat(255) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
	const lin = (c: number) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The WCAG contrast of `ink` on `fill`, both hex; a translucent ink is judged over the fill, a translucent fill over white. */
export function contrast(ink: string, fill: string): number {
	const base = over(parseHex(fill), [255, 255, 255, 255]);
	const a = luminance(over(parseHex(ink), base));
	const b = luminance(base);
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The stylesheet's rules for each mode, in the order the server writes them (`app_slices.palette.stylesheet`). */
function modeRules(sheet: CSSStyleSheet): Record<Mode, CSSStyleRule> {
	const rules = [...sheet.cssRules] as CSSStyleRule[];
	return {
		light: rules.find((r) => !r.selectorText.endsWith('.dark'))!,
		dark: rules.find((r) => r.selectorText.endsWith('.dark'))!
	};
}

/** The one stylesheet that applies the palette: the `<link id="ds-palette">` in `app.html`. */
export function paletteSheet(): CSSStyleSheet | null {
	const sheet = (document.getElementById('ds-palette') as HTMLLinkElement | HTMLStyleElement | null)
		?.sheet;
	return sheet && sheet.cssRules.length >= 2 ? sheet : null;
}

/** Make the page paint `palette`, in place and at once: the stylesheet's two rules are rewritten, nothing is reloaded. */
export function applyPalette(sheet: CSSStyleSheet, palette: Palette): void {
	const rules = modeRules(sheet);
	for (const mode of ['light', 'dark'] as const) {
		const style = rules[mode].style;
		while (style.length) style.removeProperty(style.item(0));
		for (const [name, value] of Object.entries(palette[mode]))
			style.setProperty(name, value, 'important');
	}
}

/** Any CSS colour, as the browser paints it, in sRGB hex. */
function toSrgbHex(css: string): string {
	const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
	context.fillStyle = css;
	context.clearRect(0, 0, 1, 1);
	context.fillRect(0, 0, 1, 1);
	const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
	return toHex([r, g, b, a]);
}

/**
 * What the app ships for `names` in the mode now on screen: the page is read
 * with the operator's colours lifted, then put back, in one task and with
 * transitions off so nothing is seen to move.
 */
export function readShipped(
	sheet: CSSStyleSheet,
	names: string[],
	current: Palette
): Record<string, string> {
	const root = document.documentElement;
	const probe = document.createElement('span');
	probe.style.display = 'none';
	document.body.append(probe);
	root.classList.add('ds-no-transition');
	applyPalette(sheet, { light: {}, dark: {} });
	const shipped: Record<string, string> = {};
	for (const name of names) {
		probe.style.color = `var(${name})`;
		shipped[name] = toSrgbHex(getComputedStyle(probe).color);
	}
	applyPalette(sheet, current);
	void getComputedStyle(root).color;
	root.classList.remove('ds-no-transition');
	probe.remove();
	return shipped;
}
