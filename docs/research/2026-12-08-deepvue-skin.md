# Deepvue's look on the household foundation (#171)

**Decision to make:** adopt the skin below in the factory, so every app takes it by a version bump. Each app keeps exactly one choice, its accent colour.

**What it costs:**
- One factory release, plus a kit bump in each of the ten stamped apps.
- Per app: one update and one codemod, and deleting the colour layer from its `app.css`.
- godswood pays the most: 206 custom properties, its own Avenir Next, four seasonal accents and 174 files still on Lucide.

**What it removes:** 18 pieces of styling machinery for certain, and up to 7 component families once their callers are checked (counted below). It adds no gate and no token layer, and the number of copier questions stays the same.

Status: a research finding, OPEN for the operator. Nothing shipped tonight.

## The answer

Deepvue's sharpness comes from its values, not its stack. It is a React SPA on Tailwind v4 over about 550 hand-written CSS variables. It uses no component library, its own icon set and its own canvas chart engine. That is the same shape as ours: Svelte on Tailwind v4 over tokens. So there is nothing to adopt except values.

Five values do the work:

1. **One bundled face, everywhere.** Inter, with data set at 12px weight 600 in tabular figures, and 9 sizes in all. Ours is `system-ui`, which renders differently on each machine; godswood ships Avenir Next on top of it.
2. **Depth from three surface steps, not shadows.** The ground is #121721, panels #1a1f2b, hover #293142. Every border is 1px, and the row rules are white at 10%. There are no shadows outside popovers.
3. **Every block is a panel on a darker ground.** Each panel opens with a 34px header strip. Panels sit 8px apart and fill the whole width, so the chrome is 54px wide. Our chrome is a 248px rail plus a 56px bar, then 48px gutters and a 704px reading column.
4. **Dense, even rhythm.** The spacing base is 4px, table rows are 38px and header rows 34px. Our rows are 44px and our header rows 40px. The proposed 34px row is our own choice, tighter than Deepvue's, and eight's lane tests it on real content.
5. **One accent, used only for action.** Colour comes from the data (gains, losses, heatmaps), never from the chrome. Icons are monochrome grey.

Our own apps escape the kit:
- eight overrides 69 custom properties and godswood overrides 206. Both replace the surface ladder that the rule says is shared.
- Both draw bordered 12px cards of their own.
- So no two apps look alike, and neither looks like the kit.

The fix is to make the kit carry Deepvue's values and give the apps nothing to override.

## Renders

Each pair is the same page with the same content, drawn first in today's look and then in the proposed skin. They are 1440×900 first screens.

The content is stand-in, because this repo is public and the real pages hold private figures:
- every amount is multiplied by 7;
- people's names are replaced;
- some rows and some prose in eight's rounds are invented to fill the screen.

The "current" pages are hand-built reconstructions, checked by eye against screenshots of the live pages. The sources are in `2026-12-08-deepvue-skin/` (`?mode=light` switches the mode).

| Page | Now | Proposed (dark) | Proposed (light) |
| --- | --- | --- | --- |
| godswood, Spending › Budget | ![](2026-12-08-deepvue-skin/godswood-spending-current-dark.png) | ![](2026-12-08-deepvue-skin/godswood-spending-proposed-dark.png) | ![](2026-12-08-deepvue-skin/godswood-spending-proposed-light.png) |
| eight, Rounds | ![](2026-12-08-deepvue-skin/eight-rounds-current-dark.png) | ![](2026-12-08-deepvue-skin/eight-rounds-proposed-dark.png) | ![](2026-12-08-deepvue-skin/eight-rounds-proposed-light.png) |

**Where the proposed page is weaker** (read from the renders):
- eight shows six of its eight rounds on the first screen, because the summaries wrap in full.
- godswood's right column ends early and leaves empty ground below.
- In dark, group rows use the lighter row-hover fill, so they stand apart from their children less than they do today.
- The 12px muted labels are smaller than today's 13 to 14px.

Those four are layout calls for that page, not faults of the skin. Drawing the skin in Penpot (below) found these, which are faults of the sheet or the plan:
- **Status tiles fail contrast.** A status word on its own 16% tile measures 3.5 to 3.8:1 in light for every hue, and 3.8 (info) and 4.4 (loss) in dark, against 4.5. In light, the gain (4.4) and warning (4.2) words fail on a white panel too.
- **eight's gold fails as a light link.** #b8890f on white is 3.2:1, and the sheet uses the accent for links.
- **Light's active state nearly vanishes.** Raised #f3f5fa on ground #eef1f6 is 1.04:1. The active rail row and the selected segment both sit on the ground.
- **The sheet contradicts itself on the segmented control.** The shell section gives the active segment the raised fill. The accent section gives it the accent at 14%. Both are drawn.
- **The template's pages need components the plan does not cover.** These are a switch, a select, a role badge that is not a status, the rail's group heading, a ghost button (Leave, Hide past questions), dialogs and menus, and every part of chat: the composer, the bubbles, the answer actions and the conversation list. The Penpot pages show each as a dashed gap box.
- **The 216px pane is too narrow.** The kit's side pane is the rail's width. At 216px, chat's "Past questions" strip cannot hold its title, a labelled "New question" button and the hide button.
- **The lead panel has no answer-sized status.** The template home's one fact, "Connected", sits at 13px under a 20px app name, so the five-second test read the name first.
- **The template's default accent is no preset.** Its `app.css` sets oklch(0.55 0.12 145) and oklch(0.65 0.12 145) directly, which is not the catalogue's eucalyptus. So the plan's `palette` answer has no default to name.

## In Penpot

The skin is drawn in the file "Deepvue skin", in Penpot's Household apps team, project `app-factory`. Nothing is chosen yet, so every page is a direction. The published "Household apps kit" is untouched, and the file is not connected to it, because the kit holds the values this file proposes to replace.

| Page | What it holds |
| --- | --- |
| Directions explored · Foundations | The proposed tokens imported as Penpot tokens, with themes for Dark and Light and for the accents Godswood green, Eight gold and Template default. Sheets for the neutral ladder, status and accents with measured contrast, type, and space and radii, in both modes |
| Directions explored · Components | The kit as the plan proposes it, as 16 component sets in dark and light: Panel (lead and strip, with a status in the right slot), KeyFigures, the table rows, the rail, the top bar parts, Button, Status (word and tile), Input |
| Directions explored · New app | What a fresh stamp shows, composed only from those components with the template's own words: Home at 390 dark and 1440 dark and light, chat with the template's test persona, Settings › Application and Settings › Members. A part the plan has no component for is a dashed gap box |
| Directions explored · godswood and eight | The four pages above as editable boards: today beside the proposed skin, and the proposed skin in light |

Every board is exported from Penpot at 1x in [`2026-12-08-deepvue-skin/penpot/`](2026-12-08-deepvue-skin/penpot/). Each file is named for its page and board, and `components--00-overview.png` stacks the 16 component sets.

The five-second test (GPT, `gpt/sol`, 09/12/2026) on the New app pages:

| Page | What it said |
| --- | --- |
| Home | "Factory Selftest is connected, and this screen says it's a test version that was never deployed." It read the name first and "Connected" second |
| Chat | "This is where I can ask Outrider a question, and I have no past questions yet." |
| Settings › Application | "This is where I can change application settings, including how many items appear per page and how long agent conversations are kept." |
| Settings › Members | "I'm on the Members settings page, and Sam Rivers is the only member and the owner." |

The sheet left these values open. Each was drawn from the nearest value it does give, and each is a question for the sheet:
- **Inputs:** the fill (drawn as the panel colour), the height (28), the inner padding (8) and the help text's step (label).
- **Top bar:** the icon button's fill (none) and the search field's width (160). The ⌘K chip (drawn as a badge on the raised fill).
- **Avatar fill:** drawn as the raised fill. Today the kit fills it with the accent, which the sheet's list of accent uses leaves out.
- **Rail:** the brand title's style (13/600).
- **Panels:** the strip's meta text step (data, muted).
- **Sizes:** the badge and tile size (20 high, 6 side padding), the button's side padding (12) and the layout of KeyFigures (16 apart).
- **Phone shell:** the whole shell below 768px. The drawing follows the kit's current drawer.
- **Template default accent:** its on-accent text colour, taken from the template's `app.css`.

## Theirs, ours, the change

Deepvue was measured from computed styles in the logged-in app (dark) and from its CSS. Ours was measured from the kit source (ui 2026.12.3, design-tokens 2026.12.1) and from godswood `/spending` and eight `/rounds` and `/road`, rendered from their dev servers against the live backends.

| Attribute | Deepvue | Ours today | Change |
| --- | --- | --- | --- |
| Face | Inter everywhere, Google Fonts | `system-ui` for display and body; godswood bundles Avenir Next | Inter bundled in the kit, one face; mono kept for IDs |
| Sizes | 9, 10, 11, **12**, 13, 14, 16, 18, 24 | 11 named steps plus Tailwind's (11–28) | Seven steps: 11 caption, 12 label, 13 data, 14 prose, 16 figure, 20 title, 24 answer |
| Weights | 600 for data, 700 for heads | 400 body, 500 labels, 600 heads | Figures 600, labels 500, prose 400 |
| Numerals | `tabular-nums` on every figure | `.ds-tabular` opt-in | Tabular on by default for figures |
| Spacing | 4px base, gaps 4 and 8 | 4/8/16/24/32/48; page gutters 48, block 28 | 4/8/12/16/24; page padding 8, panel gap 8 |
| Density | One, dense | Two modes (comfortable and compact) | One |
| Surfaces | Ground, panel and hover steps; no shadow | Open sections; `Card` a tonal fill; apps draw their own bordered cards | Every block is a panel: fill, 1px border, radius 8, 36px header strip; the first panel is the lead, with no strip |
| Borders | 1px; row rules white at 10% | 1px hairlines | Same, plus a hairline token for rows |
| Radii | 6, 8, 12 | 3, 6, 8, 12 | 4 badge, 6 control, 8 panel, 12 menu |
| Shadows | Popovers only | One small shadow, plus drawer | Popovers only |
| Table | Head 34px, rows 38px, 12/600, no zebra, numbers right | Head 40px, rows 44px, 14/400 | Head 32px; rows a 34px floor that grows with wrapped text; 13px with figures at 600 |
| Shell | 42px icon rail, no top bar, search in the tab strip | 248px rail, 56px bar | **Rail kept** (his "sidebar is fine"; godswood has 13 modules with children); 216px rail, 32px rows, 44px bar |
| Tabs | Filled segments | Underlined | Filled segments: one control for both |
| Icons | Own set, monochrome grey, 24/18/12 | Phosphor duotone; the rail tone layer in accent | Phosphor regular, monochrome; accent only on the active rail icon |
| Ground and text, dark | #121721, #1a1f2b, #293142; text #fff, #b5b4c9 | Kit #13171e and #232932, overridden in both apps | Deepvue's ladder, kit-owned, never overridden |
| Ground and text, light | Read from CSS only (the app is dark-locked): #fff panel, #4e4e4e text | Kit #e1dfdc ground, warm | #eef1f6 ground, #fff panel, #1d2230 text (our extrapolation) |
| Accent | One blue (#4a85f8), used for action | Per app: 3 tokens per mode plus 8 sidebar and 5 chart tokens | Per app: one preset name, which carries the accent pair only |
| Status | Gain #00b875, loss #ff382e; screener pink and blue | 5 hues, word plus dot | gain, loss, warning, info, neutral; word plus dot; 16% fill on tiles |
| Charts | Own canvas; candles #089981/#f23645; grid white-grey at 50% | `chart-1..5` set per app | Kit-owned series: the accent, then a neutral categorical set, never the status hues; grid uses the hairline token |

Exact values for the proposed skin, with their contrast ratios: [`proposed-tokens.md`](2026-12-08-deepvue-skin/proposed-tokens.md).

## Against the prior skin and his eye

The 21/11 skin (`2026-11-21-household-skin.md`) and `design-core/references/his-eye.md`:

| Earlier call | Deepvue says |
| --- | --- |
| The page's answer is its largest type | **Confirms.** Deepvue's 24px figure is its largest in-app type |
| Sentence-case labels, no small caps | **Confirms** |
| Status as a dot and a word | **Confirms**; Deepvue also colours the figure itself |
| Plain ground, tighter corners | **Confirms** |
| "Use the whole width" (his eye) | **Confirms**, strongly: 54px of chrome, panels edge to edge |
| "Colour and icons give the eye places to land" | **Confirms**, with a refinement: the colour comes from the data, not the chrome |
| Sections are open: a heading over a hairline, never a card | **Overturns.** Every block is a tonal panel with a header strip. Our open sections are why both apps drew their own cards |
| Tabs underlined | **Overturns.** Filled segments |
| Duotone icons, accent in the rail | **Overturns.** Monochrome, single weight |
| "The faces stay; the face was not the tell" | **Overturns.** One bundled face with tabular figures is half of Deepvue's tidiness. `system-ui` is a different face on each machine |
| "His apps' sidebar is fine" (his eye) | **Kept.** Deepvue's icon-only rail is not adopted |

## The plan

Steps 1 to 7 are one factory lane and one release; steps 8 and 9 follow it. Every step deletes more than it adds.

1. **Tokens.**
   - Replace the neutral ladder with the one in `proposed-tokens.md`, in dark and light, owned by the kit.
   - Each preset is an accent pair plus its on-accent text colour, each at 4.5:1 or better.
   - Cut each of the 20 palette presets to its accent pair, dropping their chroma scales.
   - Bundle Inter (OFL) as the one face.
   - Make the type scale the seven steps above and the spacing scale 4/8/12/16/24.
2. **One density.** Make the dense ramp the only one: 28 and 32px controls, 34px rows. Delete the compact mode, `data-ds-density` and the `density` copier question.
3. **One surface.**
   - First, give every block-shaped component the same frame (fill, border, radius, strip) and every figure the same type.
   - `Panel` is the block, with a lead form (no strip) and a strip form whose right slot holds the block's status.
   - Then fold each of `Card`, `DetailPanel` and `PageSection` into `Panel`, and each of `StatCard`, `StatList`, `FactGrid` and `Scorecard` into `KeyFigures`, but only where its callers in the ten apps use it the same way.
   - A component with its own meaning (a definition list, a disclosure, a score table) stays as a small component on the shared frame; it never becomes a switch on `Panel`.
   - Each fold ships a codemod.
   - Reading pages keep plain headings over prose; panels are for tools and data.
   - Table metrics as in the table above.
4. **Shell.**
   - 216px rail, 32px rows and a 44px bar.
   - Tool pages get 8px padding and 8px gaps, so panels fill the width. Reading pages keep their measure for prose.
   - Delete the texture system: `texture.ts`, the `texture` prop, its CSS and its 5 knobs.
   - Delete the `--ds-shell-chrome` knobs.
5. **Icons.**
   - The generator emits Phosphor's regular weight as one monochrome path.
   - Delete the tone layer, `.ds-icon-accent` and the icon-tone knobs.
6. **The template's `app.css`.**
   - It shrinks to the kit's imports and leaves `_skip_if_exists`. As a stamped file, the existing template-parity gate refuses an edit to it. That is what stops another ladder override, and it needs no new gate.
   - Every style lives in the versioned kit. The per-app colour block goes: 32 declarations.
   - A `palette` copier answer, naming a preset, replaces `density`.
   - App-specific CSS lives in its component's `<style>` block.
7. **Release.**
   - Bump each kit package that changed.
   - The publisher tags the release once main's self-test is green.
   - The CHANGELOG's "Consumer must change" list:
     - take the update;
     - run the component codemod;
     - delete the colour layer, fonts and seasons from `app.css`;
     - answer `palette`.
   - Run the template-parity gate in every stamped app before and after the change.
8. **Apps converge.**
   - eight first: it is off Lucide, and its 69 overrides map to gain and loss.
   - Then godswood: the Lucide codemod, then shedding 206 properties, Avenir Next and the seasons.
   - The other eight apps take the bump.
   - Each app is its own lane, judged by `pnpm layout-gate` and shown to him on his screen.
9. **A sitting.** The two clauses below.

## Machinery removed, counted

| What goes | Count |
| --- | --- |
| Component families folded where their callers agree (`Card`, `DetailPanel`, `PageSection`, `StatCard`, `StatList`, `FactGrid`, `Scorecard`) | up to 7 (693 lines of `.svelte`) |
| Per-app styling knobs: texture 5, shell chrome 3, display transform and tracking 2, icon tone 2, primary ink 1 | 13 |
| Density mode, its attribute and its copier question | 1 system |
| Texture system (file, prop, CSS) | 1 system |
| Duotone tone layer | 1 system |
| Display/body font split | 1 |
| The app-owned colour layer in `app.css` (32 declarations in each of 10 apps; 206 in godswood, 69 in eight) | 1 layer |
| **Total named pieces** | **18 certain, plus up to 7** |

Also gone are the per-preset chroma scales (20), godswood's Avenir Next (4 `@font-face`) and its four seasonal accents, which are the app's own deletions.

The gates are unchanged: none is added and none is retired. The parity gate's reach grows by one file, and that file is the override hole both apps used.

## For the sitting

The operator rules; these are proposals, and no rule was edited.

- **`platform/canonical-app-shape.md`, line 30.**
  - Now: "the palette is the one per-app difference."
  - Proposed: "the palette, one preset named in the app's copier answers, is the one per-app difference; an app declares no colour, font or surface token."
- **`stacks/sveltekit-frontend.md`, §Configuration, the CSS bullet.**
  - Now: "Define `chart-1` to `chart-5` and the `sidebar-*` tokens in both `:root` and `.dark` … full `app.css` in the scaffolding guide."
  - Proposed: "`app.css` is the template's, stamped; an app defines no `chart-*`, `sidebar-*` or other colour token."
  - The scaffolding guide's full `app.css` goes with it.

The icon clause the brief expected in `stacks/sveltekit-frontend.md` is already gone: Sitting 15 cut it.

## Not measured

- Logged-in Deepvue screenshots: browser-driver refuses a screenshot once a credential has been injected, so the app was read from the DOM and CSS. The public product shot stood in for the eye.
- Deepvue's light mode was never rendered. The app is dark-locked, and the values were read from its CSS.
- Chart pixels and the rail's active state.
- The phone width, and which godswood and eight pages he uses most. The page choice came from nginx referrer volume and is his to correct.

## Second read (GPT, `gpt/sol`, 08/12/2026)

GPT read the plan, the token values and the renders. Its verdict: "Adopt the visual direction, then revise the component and CSS plan and fix contrast, hierarchy and truncation before the ten-app rollout."

What it caught, and what changed as a result:
- **Light-mode contrast.** Muted text was 3.9:1 on white, and dark text on godswood's light accent was 2.9:1. Muted is now #5f6678 (5.7:1), and each preset carries its own text colour for the accent (white on godswood's green, 5.5:1). The renders were redone.
- **Lost section status.** godswood's Bills and Lifestyle headers had lost their at-a-glance status. The strip now has a right slot for it.
- **Clipped summaries.** eight's history summaries were clamped. They now wrap in full.
- **Folding seven components.** Folding seven components through switches could cost more than it saves. Step 3 now shares the frame first and folds a component only where its callers agree, so the count is "up to 7".
- **A stamped stylesheet.** Stamping a full stylesheet would open a second update path. In step 6, `app.css` is now a thin import, with the styles in the kit.
- **Chart series.** Chart series must not reuse the status hues. That is fixed in the chart row above.
- **The 34px row.** It is our choice, not Deepvue's measured 38px, and it is now labelled as such.

What I did not take:
- **One free accent setting instead of the presets.** A preset is a named accent pair already checked for contrast in both modes. A free hue would need contrast computed at build time, which is more machinery, not less. This disagreement stays recorded here.
