# The proposed skin: Deepvue's language in our tokens

Every value the "proposed" mockups use. Nothing else; a value not here is a question, not a choice.

## Neutrals (kit-owned, the same in every app)

| token | dark | light |
| --- | --- | --- |
| ground (page, rail, top bar) | #121721 | #eef1f6 |
| panel (every tile) | #1a1f2b | #ffffff |
| raised (hover, active tab, active rail row, popover) | #293142 | #f3f5fa |
| row hover | #1f2533 | #f6f8fd |
| border (panel edge, input) | #262d3b | #e0e4ee |
| hairline (rows, header strip) | rgba(235,241,253,0.08) | #e9ecf3 |
| text | #f3f5f9 | #1d2230 |
| text secondary | #b5bac9 | #434a5c |
| text muted (labels, column heads, icons) | #8c93a1 | #5f6678 |

## Accent (the one per-app choice)

- godswood green: dark #4fb772, light #007a32
- eight gold: dark #d9a421, light #b8890f

Used only for: the primary button fill, the active rail row's icon, the focus ring, links, the selected segment's underline-free fill tint (accent at 14%). Never on panel borders or headings.

## Status (kit-owned)

gain / met / on track #00b875 (light #008a58); loss / not met / over #ff5a4e (light #d92d20); warning / partly #f5a524 (light #b26b00); info / running / under #4a85f8 (light #2f6fe0); neutral / no result / in category = text secondary.
Status is a coloured word with a 6px dot; a tile or badge uses the status colour at 16% fill with the status colour text. No pills with borders.

## Type: one face, Inter (OFL), tabular numerals on every figure

| step | size/line | weight | use |
| --- | --- | --- | --- |
| caption | 11/14 | 500 | badge text, tile glyph labels |
| label | 12/16 | 500 | column heads, field labels, rail group names; muted; sentence case |
| data | 13/18 | 500 (figures 600) | table cells, rail rows, controls, definition values |
| prose | 14/21 | 400 | paragraphs |
| panel title | 13/18 | 600 | the panel header strip |
| figure | 16/22 | 600, tabular | a secondary figure beside the answer (a stat strip, a definition value) |
| page title | 20/26 | 600, -0.01em | one per page |
| answer | 24/30 | 600, tabular | the page's one headline figure or sentence; the largest type on the page |

`font-variant-numeric: tabular-nums` on every number. No uppercase, no letter-spacing except the page title.

## Space: 4px base

Scale 4, 8, 12, 16, 24. Page padding 8px; gap between panels 8px; panel body padding 12px; panel header strip 36px high, 12px side padding.

## Surfaces

- Every block of content is a **panel**: panel fill, 1px border, radius 8, no shadow. It opens with a 36px header strip: a 16px muted icon, the 13/600 title, optional muted meta text, and a right slot for the block's own status (dot and word) or a control that does something; a hairline under it.
- The page's first panel is its **lead**: no header strip; the page title, the answer, and the page's action and facts. Every later panel has a strip.
- Panels sit on the ground in a grid that fills the whole width. No centred column, no 48px gutters.
- Shadows only on popovers and menus: 0 8px 24px rgba(0,0,0,.35) dark, 0 8px 24px rgba(16,24,40,.12) light.
- Radii: 8 panels and tiles' container, 6 controls and round tiles, 4 badges, 12 menus.

## Tables

Header row 32px, label style (12/500 muted), no fill, hairline under. Body rows 34px minimum (a floor for one-line data, never a cap: a cell holding a title and a summary wraps and the row grows), 13px data, cell padding 0 10px, hairline between rows, no zebra, row hover fill. Numbers right-aligned tabular 600. Group rows (a parent line) 13/600 on the row-hover fill in dark and the raised fill in light; child rows indented 24px.

## Shell (his sidebar stays; only its proportions change)

- Rail 216px, ground colour, no border; brand row 44px; rows 32px, 13/500 text secondary, 16px monochrome icon muted, radius 6; active row = raised fill, text colour text, icon accent; children indented 28px; carets muted 12px.
- Top bar 44px, ground colour, hairline under: breadcrumb (13/500, muted parent, text current), segmented control, then right: search field 28px high with a ⌘K chip, two 28px icon buttons, 24px avatar.
- Segmented control: 28px, radius 6, no track border; segments 12px side padding 13/500 muted; the active one raised fill and text colour.
- Buttons: 28px, radius 6, 13/600; primary = accent fill with the preset's own on-accent text (white on godswood light, dark on gold), each pair at 4.5:1 or better; secondary = raised fill.

## Icons

Phosphor, regular weight (single stroke), monochrome currentColor, 16px in rows and strips, 18px in the rail at most. No duotone tone layer, no icon in a circle.

## Contrast (measured, WCAG ratio)

Muted on panel: dark 5.3, light 5.7. Muted on ground: dark 5.8, light 5.1. Secondary on panel: dark 8.5. On-accent text: white on #007a32 5.5; #1d2230 on #b8890f 5.0; #121721 on #d9a421 7.9, on #4fb772 7.1.

## Charts

Series colours are the accent then a neutral categorical set from the dataviz palette, never the status hues, so a series never reads as a gain or a loss. Grid lines use the hairline token.
