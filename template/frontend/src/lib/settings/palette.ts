import type { PaletteSpec } from '@poodle64/ui/palette-editor';

/**
 * This app's own colours, listed after the kit's on the Colours settings page.
 *
 * THE extension point for routes/(protected)/settings/colours. Each colour is a
 * custom property this app declares on `:root` and `.dark` in app.css (never on an
 * inner element, which would shadow the operator's edit), named by what it paints:
 *
 *   colours: [{ name: '--app-holiday-fill', label: 'Holiday fill', group: 'Planner' }],
 *   pairs: [{ ink: '--app-holiday-ink', on: '--app-holiday-fill', label: 'Holiday text' }]
 *
 * A pair is text and the fill it is read on; Save refuses a pair the operator edited
 * below 4.5:1. Empty is the correct state until the app has colours of its own.
 */
export const appPalette: PaletteSpec = { colours: [], pairs: [] };
