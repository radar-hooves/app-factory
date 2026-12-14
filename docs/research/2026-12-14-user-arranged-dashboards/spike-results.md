# Dashboard grid spike: gridstack vs DIY Svelte 5 (throwaway, 14/12/2026)

## Configuration
- Host titan, Linux 6.18, NixOS, 16 cores, node 24, pnpm 12.16.1. Spike dir: `scratchpad/spike/` (kept).
- Versions: svelte 5.61.0, gridstack 14.1.1, vite 8.4.2, @sveltejs/vite-plugin-svelte 7.3.3, playwright 1.66.0.
- Browser: Nix-provided `chromium_headless_shell-1223` (Chromium 148.0.7778.96, from `$PLAYWRIGHT_BROWSERS_PATH`), passed to Playwright as `executablePath`. `playwright install` fails (read-only /nix/store, and Playwright 1.66 wants revision 1259, absent); no nix-shell or docker needed.
- Headless (chrome-headless-shell), no GPU (software raster/compositing), viewport 1440x900, DSF 1. Production build, `vite preview` on a checked-free port (stopped afterwards).
- Page: 30 cards, seeded sizes w 2-6 x h 2-5 (gridstack: 12 col, cellHeight 40, margin 4; DIY: row 40, gap 8), 1200px wide container. Each card: header strip (drag handle), a number, and 200-point SVG (path / area path / 200 `<rect>` bars by id%3). Data loader: once per mount keyed by id, 20 ms timeout. Counters: `__fetches` (loader calls) and `__renders` ($effect runs in Card, 2 per card after settle = 60). Baseline after settle: renders 60, fetches 30.
- CPU throttle: none (1x) and CDP `Emulation.setCPUThrottlingRate` 4x. Normal: 5 runs, median of each statistic. 4x: 3 runs (brief said once), median.

## Method
Per run: fresh context, wait for 30 fetches, 600 ms settle, then (4x only) throttle. Drag: mouse down on card c0's `.handle`, one arming move, 120 awaited `mouse.move` steps over (+424,+424) (~600 px), mouse up. Resize: grab c0's resize handle (gridstack `.ui-resizable-se`, DIY `.rz`), 120 steps over (+300,+200). In-page rAF loop (performance.now deltas) runs from the arming move to mouse-up. PerformanceObserver `longtask` and `long-animation-frame` counts over the gesture. After each gesture: 600 ms wait, then all 30 cards' bounding rects are checked for overlap (1 px tolerance) and bounds. Both c0 gestures verifiably moved/resized the card (drag to ~(520,448); resize to 5 columns x 280 px in both).

Caveat: headless rAF is vsync-locked at 60 Hz (deltas 16.7-16.8 ms), so ">16.7 ms" counts are timer jitter, not drops; ">20 ms" is the real dropped-frame count. Awaited mouse moves are one round trip each, so frame counts (~119) track the input rate; the numbers measure main-thread blocking and paint, not GPU. No GPU: compositor-only wins of `transform` over `left/top` are understated.

## Results (median over runs; frame values in ms)
| impl | CPU | gesture | frames | median | p95 | p99 | max | >16.7 | >20 | >33 | longtask/LoAF | renders / fetches before→after | counters | overlaps per run |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gridstack | 1x | drag | 120 | 16.7 | 16.7 | 16.8 | 16.8 | 55 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0,0,0 |
| gridstack | 1x | resize | 119 | 16.7 | 16.8 | 16.8 | 16.8 | 25 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0,0,0 |
| gridstack | 4x | drag | 179 | 16.7 | 33.3 | 66.6 | 66.7 | 69 | 10 | 10 | 5/5 | 60→60 / 30→30 | flat | 0,0,0 |
| gridstack | 4x | resize | 161 | 16.7 | 16.8 | 50 | 50 | 37 | 5 | 5 | 6/6 | 60→60 / 30→30 | flat | 0,0,0 |
| diy | 1x | drag | 119 | 16.7 | 16.7 | 16.8 | 16.8 | 48 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0,0,0 |
| diy | 1x | resize | 119 | 16.7 | 16.7 | 16.8 | 16.8 | 17 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0,0,0 |
| diy | 4x | drag | 129 | 16.7 | 16.8 | 16.8 | 16.8 | 44 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0 |
| diy | 4x | resize | 122 | 16.7 | 16.8 | 16.8 | 16.8 | 28 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0 |

Per-run worst case at 1x: max frame 16.8 ms in all 10 runs of both candidates (no dropped frame, zero long tasks). At 4x, gridstack p99/max per run: drag 50-67 ms, resize 33-50 ms, with 3-6 long tasks per gesture; DIY max 16.8 ms in all 3 runs, 0 long tasks. Raw data: `results.json` (this run), `results-v1-diy-remount.json`, `results-v2-pathdependent-compaction.json` (earlier DIY iterations, see observations).

Final layout validity: 0 overlaps, 0 out-of-bounds, 30 of 30 cards in every run, both candidates, both gestures, both throttles.

## Bundle (vite build, gzip, from build output)
| page | candidate chunk | + Card | + entry | + svelte runtime (index-client) | total JS gz | CSS gz |
|---|---|---|---|---|---|---|
| gridstack | 27.59 kB (97.92 kB raw) | 1.25 | 1.48 | 17.61 | 47.9 kB | 1.44 + 0.29 |
| diy | 1.57 kB (3.08 kB raw; plus layout.js folded in) | 1.25 | 1.48 | 17.61 | 21.9 kB | 0.32 + 0.29 |

Gridstack adds ~26 kB gzip over the DIY page; the Svelte runtime (17.6 kB) is shared.

## Keyboard
- gridstack 14.1.1: none out of the box. The only `keydown` handlers (dd-draggable, dd-resizable-handle) listen during an active mouse drag, to cancel or rotate. Test: focus a card, ArrowLeft/Down/Shift+Arrows: rect unchanged. Keyboard move would need custom code calling `grid.update(el, {x,y,w,h})`.
- DIY: arrow keys move, shift+arrows resize, ~10 lines in `key()` (below), on a `tabindex=0` item. Test on c5: ArrowLeft x 1127->1026, ArrowDown y 104->152, Shift+ArrowLeft w 193->93, Shift+ArrowDown h 184->232; counters stayed 60/30; no overlaps.

## Observations
- Gridstack at 1x is smooth (max 16.8 ms, 0 long tasks), with counters flat (60/30). At 4x it drops frames during drag (p99 ~67 ms, 9-10 frames >20 ms of ~170, 5 long tasks) and resize (p99 50 ms, 5-7 dropped, 3-6 long tasks). DIY holds 60 fps at 4x. The likely cause (not isolated: one variable was not moved) is that gridstack moves cards by `left/top/width/height` rather than a transform and does its own reflow per mousemove, while DIY's per-frame work is one layout resolve over 30 items and style patches on changed wrappers only.
- DIY first build FAILED the counter requirement: with `<Card id={it.id} />` in a keyed `{#each layout as it (it.id)}`, each re-resolve replaces the item objects, the prop thunk reads the each-item source, and Card's `$effect(() => load(id))` re-ran for every card: renders 60 -> 450 and fetches 30 -> 420 over one drag (`results-v1-diy-remount.json`). Fix: `{@const id = it.id}` (an equality-guarded derived) and pass `{id}`. Counters are then flat. A card's loader effect should also be insulated against this in the real kit (`untrack`, or key loads by a derived id).
- DIY first compaction recomputed from the current layout each frame, so a card swept across others stayed pushed down (path dependence; layout ended with a large blank area, `results-v2-...`). Fix: resolve from the layout captured at pointerdown (`base`). After the fix the end state is comparable with gridstack (about 51 rows tall in both after drag plus resize (DIY 2448 px at 48 px pitch, gridstack 2048 px at 40 px pitch)).
- Placeholder (DIY): dashed blue box at the target cell, follows by transform with a 0.2 s transition; dragged card follows the pointer 1:1 (no transition), others slide 0.2 s. Not examined at frame level beyond the screenshots in `shots/` (final state only; no mid-drag capture).
- Resize in DIY changes width/height per frame (layout, not compositor); still held 16.8 ms at 4x. DIY resize clamps to the right edge and min 1x1. No max/min size per card, no drag-out-of-grid, no touch long-press, no scroll-while-dragging (gridstack has auto-scroll, a floats option, nested grids, serialisation, and drag between grids; none measured).
- Svelte emitted a11y warnings for the DIY item (`div` with tabindex and handlers); would need `role` fix (role="group" is set; warning is about interactivity, a real build would use `role="application"` or a button-like pattern). Not fixed.
- Not measured: touch, real GPU, screen readers, a card count above 30, gridstack with a Svelte-driven add/remove of cards at runtime (static item list here).

## Appendix: DIY source (Svelte 5, 77 lines + 15-line layout.js)
### src/layout.js
```js
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// Move/resize item `id` to `patch`, push colliders down, compact up (react-grid-layout style).
export function resolve(layout, id, patch) {
  const m = {...layout.find((i) => i.id === id), ...patch};
  m.x = Math.max(0, Math.min(12 - m.w, m.x)); m.y = Math.max(0, m.y);
  const placed = [m];
  const rest = layout.filter((i) => i.id !== id).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const o of rest) {
    const it = {...o};
    while (placed.some((p) => hit(it, p))) it.y++;
    while (it.y > 0 && !placed.some((p) => hit({...it, y: it.y - 1}, p))) it.y--;
    placed.push(it);
  }
  return layout.map((i) => placed.find((p) => p.id === i.id));
}
```
### src/Diy.svelte
```svelte
<script>
  import Card from './Card.svelte';
  import {initialLayout} from './data.js';
  import {resolve} from './layout.js';
  const RH = 40, GAP = 8, COLS = 12;
  let width = $state(1200);
  let layout = $state(initialLayout());
  let drag = $state(null); // {id, mode, px, py, pw, ph}
  const colW = $derived((width - GAP * (COLS - 1)) / COLS);
  const cx = $derived(colW + GAP), cy = RH + GAP;
  const rows = $derived(Math.max(...layout.map((i) => i.y + i.h)));
  const px = (it) => ({x: it.x * cx, y: it.y * cy, w: it.w * colW + (it.w - 1) * GAP, h: it.h * RH + (it.h - 1) * GAP});
  const placeholder = $derived(drag && layout.find((i) => i.id === drag.id));
  let raf = 0, start, ev, base;

  function down(e, it, mode) {
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    base = layout;
    const p = px(it);
    start = {mx: e.clientX, my: e.clientY, ...p, it};
    drag = {id: it.id, mode, x: p.x, y: p.y, w: p.w, h: p.h};
  }
  function move(e) {
    if (!drag) return;
    ev = e;
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function frame() {
    raf = 0;
    if (!drag) return;
    const dx = ev.clientX - start.mx, dy = ev.clientY - start.my, it = start.it;
    let patch;
    if (drag.mode === 'move') {
      drag.x = start.x + dx; drag.y = start.y + dy;
      patch = {x: Math.round(drag.x / cx), y: Math.round(drag.y / cy)};
    } else {
      drag.w = Math.max(colW, start.w + dx); drag.h = Math.max(RH, start.h + dy);
      patch = {w: Math.max(1, Math.min(COLS - it.x, Math.round((drag.w + GAP) / cx))), h: Math.max(1, Math.round((drag.h + GAP) / cy))};
    }
    const cur = layout.find((i) => i.id === it.id);
    const next = {...cur, ...patch};
    if (next.x !== cur.x || next.y !== cur.y || next.w !== cur.w || next.h !== cur.h) layout = resolve(base, it.id, patch);
  }
  function up() { cancelAnimationFrame(raf); raf = 0; drag = null; }
  function key(e, it) {
    const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (!d) return;
    e.preventDefault();
    layout = resolve(layout, it.id, e.shiftKey
      ? {w: Math.max(1, Math.min(COLS - it.x, it.w + d[0])), h: Math.max(1, it.h + d[1])}
      : {x: it.x + d[0], y: it.y + d[1]});
  }
</script>
<div class="grid" bind:clientWidth={width} style:height="{rows * cy - GAP}px">
  {#if placeholder}{@const p = px(placeholder)}<div class="ph" style="transform:translate({p.x}px,{p.y}px);width:{p.w}px;height:{p.h}px"></div>{/if}
  {#each layout as it (it.id)}
    {@const id = it.id}
    {@const a = drag?.id === id}
    {@const p = a ? drag : px(it)}
    <div class="item" class:active={a} tabindex="0" role="group" aria-label="card {it.id}" data-id={it.id}
      style="transform:translate({p.x}px,{p.y}px);width:{p.w}px;height:{p.h}px"
      onkeydown={(e) => key(e, it)}
      onpointerdown={(e) => { if (e.target.closest('.handle')) down(e, it, 'move'); else if (e.target.closest('.rz')) down(e, it, 'resize'); }}
      onpointermove={move} onpointerup={up} onpointercancel={up}>
      <Card {id} />
      <div class="rz"></div>
    </div>
  {/each}
</div>
<style>
  .grid{position:relative}
  .item{position:absolute;left:0;top:0;transition:transform .2s ease;touch-action:none}
  .item.active{transition:none;z-index:10;opacity:.9;box-shadow:0 6px 16px #0003}
  .item:focus-visible{outline:2px solid #2563eb}
  .ph{position:absolute;left:0;top:0;background:#2563eb33;border:2px dashed #2563eb;border-radius:6px;box-sizing:border-box;transition:transform .2s ease}
  .rz{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,#6b7280 50%)}
</style>
```

## Candidate C: snapgrid (14/12/2026, same harness, host and browser)
Versions: @snapgridjs/svelte 0.13.0, @snapgridjs/core 0.13.0, @snapgridjs/dnd 0.13.0, @dnd-kit/dom 0.5.4, @dnd-kit/svelte 0.5.4 (also resolved: @dnd-kit/abstract, collision, geometry, state 0.5.4; @preact/signals-core 1.15.0; react-grid-layout 2.2.4). pnpm also auto-installed react 19.3.1 and react-dom 19.3.1 (RGL peers; not in the bundle). Spike-only extras: rollup-plugin-visualizer 7.3.0, source-map-explorer 2.5.3. Files in `spike/`: `src/Snap.svelte` (DragDropProvider, createContainerWidth), `src/SnapSurface.svelte`, `bench-snap.mjs`, `results-snapgrid.json`, `probe2.mjs`, `probe3.mjs`.

Page: Card.svelte, data.js and the measurement logic are unchanged (`bench-snap.mjs` is a copy with only the selectors, the keyboard block and the impl list changed). Rendering is snapgrid's headless factories: `createGridContainer` on a surface element, a keyed `{#each layout as it (it.i)}` with `{@const id = it.i}`, `<GridItem {id} group={container.group}><Card {id} /></GridItem>` (GridItem calls `createGridItem` and renders a default 14 px `se` resize handle), and `createGridPlaceholder`. Config: cols 12, rowHeight 40, margin [8, 8], containerPadding [0, 0], default vertical compactor, `dragConfig.handle: '.handle'` (a CSS selector, so Card needed no change), resize handle `se` (default). Layout items are `{i, x, y, w, h}`. The turnkey `<GridLayout>` keys its own each internally (an `item` snippet), so it was not used. Arming: default `threshold` 3 px for the mouse; the harness's 1 px arming move does not arm it, the first of the 120 steps does, so the arming step was not changed. Touch needs a 250 ms hold (`touchHold`); not tested.

### Results (median over runs; frame values in ms)
| impl | CPU | gesture | frames | median | p95 | p99 | max | >16.7 | >20 | >33 | longtask/LoAF | renders / fetches before→after | counters | overlaps per run |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| snapgrid | 1x | drag | 122 | 16.7 | 16.8 | 16.8 | 33.3 | 51 | 1 | 1 | 0/1 | 60→60 / 30→30 | flat | 0,0,0,0,0 |
| snapgrid | 1x | resize | 121 | 16.7 | 16.8 | 16.8 | 16.8 | 26 | 0 | 0 | 0/0 | 60→60 / 30→30 | flat | 0,0,0,0,0 |
| snapgrid | 4x | drag | 140 | 16.7 | 16.8 | 33.4 | 166.6 | 58 | 3 | 3 | 2/2 | 60→60 / 30→30 | flat | 0,0,0 |
| snapgrid | 4x | resize | 131 | 16.7 | 16.8 | 16.8 | 83.3 | 24 | 1 | 1 | 2/2 | 60→60 / 30→30 | flat | 0,0,0 |

Per run: 1x drag max is 33.2-33.4 ms in all 5 runs (exactly one dropped frame each); 1x resize max 16.8 in all 5. 4x drag max 167-183 ms (2 long tasks per run, 2-4 frames >20 ms); 4x resize max 83 ms in all 3 runs (1-2 frames >20 ms). In a separate 1x probe the largest frame was index 0 of the recorded loop, the first frame after the drag starts (dnd-kit lifting the tile into the top layer plus the first reflow); the other frames were 16.7-16.8 ms. So the cost looks like one start-of-gesture hitch (33 ms at 1x, ~170 ms at 4x), not sustained per-frame work (not isolated further). Both gestures verifiably moved/resized c0: drag to (523, 392), resize to 495x280 px (5 columns x 280 px, as the others). 30 of 30 cards, 0 overlaps, 0 out of bounds in all 8 runs. Final layout bottom 2400 px after drag plus resize (DIY 2448, gridstack 2048).

### Keyboard (1x, c5 at x 1127, y 104, 193x184; rects are x, y, w, h)
- Cards are `tabindex=0 role=button aria-roledescription=draggable`; each resize handle is also `tabindex=0 role=button` with the same dnd-kit aria attributes.
- Move: focus card, Enter, ArrowLeft, ArrowDown, ArrowDown, ArrowLeft, Enter. Start 1127,104,193,184. After Enter: unchanged (`aria-pressed` still read "false"). Left: 1026,104. Down: 1026,296 (a 2-row jump, 192 px). Down: 1026,392. Left: 925,392,194,184. Final Enter committed 925,392. 0 overlaps, counters flat (60/30). Space-pickup, Shift+ArrowRight, Escape: card returned to 925,392 (cancel works).
- Shift+Arrows on the focused card without pickup: no change. Space then Shift+ArrowRight moved the card one column (a move, not a resize).
- Keyboard resize exists on the resize handle: focus the `se` handle, Enter, ArrowDown, ArrowDown, Enter: height 184 -> 232 -> 280 (one row per press); ArrowRight/Left left the width at 193 (the card sits on the right edge). Counters flat (60/30). The y values in that probe drifted (104 -> 64 -> 24) with page scroll in client coordinates, not layout.
- Compared: gridstack none; DIY arrows and Shift+arrows in about 10 lines.

### Bundle (vite build, gzip as reported by vite)
| page | candidate chunk | + Card | + entry | + svelte runtime (index-client) | total JS gz | CSS gz |
|---|---|---|---|---|---|---|
| snapgrid | 45.23 kB (136.60 kB raw) | 1.26 | 1.51 | 20.37 | 68.4 kB | 0.11 + 0.29 |

Against gridstack 47.9 kB and DIY 21.9 kB. The shared Svelte runtime chunk is 2.76 kB larger than on the other pages (20.37 vs 17.61), apparently from the dnd-kit Svelte binding and attachments (not confirmed).

### Transform check (1x probes, mid-drag, computed style)
- Dragged card (c0): lifted into the browser top layer (`popover="manual"`, `:popover-open`), `position: fixed`, `left/top` its committed origin (120px, 8px), moved by the CSS `translate` property (`--dnd-translate: 212px 212px`; computed `transform: none`, `translate` follows the pointer), `transition` none. So the drag is a translate, not left/top.
- Reflowing sibling (c4, c1): rests on `left/top/width/height` in inline style (computed `transform: none`, `position: absolute`), not a transform. A reflow changes `top`/`left` and animates with a Web Animations API FLIP, keyframes `translate(0px, -96px)` to `translate(0px, 0px)`, 150 ms ease (up to 21 siblings animating in one frame). So reflow is a layout change plus a compositor FLIP. Untouched cards: static left/top, no animation.
- Placeholder: `transform: translate(201px, 192px)` with width/height set.
- Resize: changes width/height (tile transition `width 150ms, height 150ms`), no transform.

### Observations
- Counters flat (60/30) in all 8 runs with the keyed each and `{@const id}`. The plain `<Card id={it.i} />` form was not tried, so whether it remounts is unknown.
- At 4x: drag p99 33 ms with 3 frames >20 ms (gridstack 67 ms, 10; DIY 16.8, 0); resize 1 frame >20 ms (gridstack 5; DIY 0). Worst single frame is larger than gridstack's (167 ms drag, 83 ms resize vs 67 and 50), from the start hitch.
- dnd-kit is ~109 kB minified of the 137 kB chunk (@dnd-kit/dom alone 70 kB).
- Version 0.13.0, pre-1.0. Not measured: touch hold, real GPU, runtime add/remove of cards, cross-grid drag, nested grids, screen readers.

### Q1: does `react-grid-layout/core` import `react`? No.
`react-grid-layout/core` (v2.2.4, import condition) is `dist/core.mjs`. Import statements across its closure, read from the files:
- `dist/core.mjs`: `import './chunk-O3KX3VYW.mjs';`, `export {...} from './chunk-KDANGDDL.mjs';`, `export {...} from './chunk-76RTO6EO.mjs';`
- `dist/chunk-O3KX3VYW.mjs`: empty.
- `dist/chunk-KDANGDDL.mjs`: `import { getStatics, collides, getFirstCollision, bottom, sortLayoutItemsByRowCol, cloneLayoutItem, sortLayoutItemsByColRow, cloneLayout, correctBounds } from './chunk-76RTO6EO.mjs';`
- `dist/chunk-76RTO6EO.mjs`: no imports.
Nothing external is imported (no react, react/jsx-runtime, react-draggable, react-resizable, clsx or fast-equals). The chunks that import those are `chunk-7ZM5LVH2.mjs` and `chunk-LY5GT7Q2.mjs`, not reachable from `core.mjs` (the CJS `core.js` was not read). `@snapgridjs/core` `dist/index.mjs` imports only `react-grid-layout/core`. The built snapgrid chunk contains no React. react and react-dom are in node_modules only because RGL lists them as peers and pnpm auto-installed them.

### Q2: size of `@snapgridjs/core` + `react-grid-layout/core` in the snapgrid page
From `vite build --sourcemap` and source-map-explorer on the 136.6 kB chunk (`--gzip` attributes the chunk's gzip proportionally, so the gzip column is an estimate):
| package | minified | gzip (est.) |
|---|---|---|
| @snapgridjs/core | 3.29 kB | 1.27 kB |
| react-grid-layout (core entry, tree-shaken) | 4.60 kB | 1.97 kB |
| **sum** | **7.9 kB** | **3.2 kB** |
Others (minified / est. gzip kB): @dnd-kit/dom 69.7 / 26.6, @dnd-kit/abstract 19.6 / 6.6, @snapgridjs/dnd 9.3 / 3.5, @snapgridjs/svelte 7.2 / 4.5, @dnd-kit/geometry 5.3 / 2.4, @dnd-kit/state 4.9 / 2.2, @preact/signals-core 4.7 / 1.7, @dnd-kit/svelte 4.2 / 2.3, @dnd-kit/collision 0.9 / 0.4, unmapped 2.2 / 1.6. Grid math is about 3 kB gzip; the drag engine and bindings are about 42 kB.
