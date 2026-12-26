<!--
  Rendered markdown for a streaming agent message.

  Prose styling lives here rather than in a global stylesheet because the
  content is untrusted HTML with no classes on it — every rule targets a bare
  tag, and letting those rules escape this component would restyle the whole
  consuming app.
-->
<script lang="ts">
	import { resolveCopy, type ChatCopy } from '../../copy';
	import type { Visual } from '../../visuals';
	import VisualBlock from '../visual-block/visual-block.svelte';
	import {
		highlight,
		markCitations,
		markCollections,
		markWebLinks,
		render,
		splitVisuals
	} from './markdown';

	interface Props {
		content: string;
		streaming?: boolean;
		/** Collection names to chip in backticks; omit if the caller has none. */
		collectionNames?: Set<string>;
		/** `[n]` markers to turn into chips; omit and the markers stay as text. */
		citationNumbers?: Set<number>;
		/** Web pages by `webKey`, numbered after the library's: a link to one
		 *  renders as its chip. */
		webNumbers?: Map<string, number>;
		oncite?: (n: number) => void;
		/** A step down, for prose that is reference material beside an answer
		 *  rather than the answer itself — the source pane's sections. */
		dense?: boolean;
		/** Renderers by a fence's language: a block of one is drawn by its
		 *  component in place of the code. Absent, every fence is code. */
		visuals?: Record<string, Visual>;
		/** The same document's earlier version, as Markdown: what differs here
		 *  is marked with a bar. */
		previous?: string;
		copy?: Partial<ChatCopy>;
	}

	let {
		content,
		streaming = false,
		collectionNames = new Set(),
		citationNumbers = new Set(),
		webNumbers = new Map(),
		oncite,
		dense = false,
		visuals,
		previous,
		copy
	}: Props = $props();
	let host = $state<HTMLElement | null>(null);

	const words = $derived(resolveCopy(copy));

	// A visual is its own component between chunks of prose, so a token that
	// grows the last chunk leaves the charts above it standing.
	const parts = $derived(
		visuals
			? splitVisuals(content, (lang) => Object.hasOwn(visuals, lang))
			: [{ kind: 'md' as const, text: content }]
	);
	const chunked = $derived(parts.some((part) => part.kind === 'visual'));
	const lastPart = $derived(parts.length - 1);

	const prose = (text: string, last: boolean): string => render(text, { streaming: streaming && last, previous });

	// Highlight only once the text has settled. Re-running per token would
	// re-parse grammars for a block that changes again milliseconds later.
	$effect(() => {
		void parts;
		if (!host) return;
		// Chips are cheap and wanted DURING streaming; highlighting is not.
		markCollections(host, collectionNames);
		markCitations(host, citationNumbers);
		markWebLinks(host, webNumbers);
		if (streaming) return;
		void highlight(host);
	});

	// Delegated, because the chips are created by the sanitiser's output rather
	// than by this template — there is no element here to put a handler on.
	function chipOf(target: EventTarget | null): HTMLElement | null {
		return ((target as HTMLElement | null)?.closest?.('[data-cite]') as HTMLElement | null) ?? null;
	}

	function press(chip: HTMLElement) {
		if (chip.dataset.web) {
			window.open(chip.dataset.web, '_blank', 'noopener,noreferrer');
			return;
		}
		const n = Number(chip.dataset.cite);
		if (Number.isFinite(n) && n > 0) oncite?.(n);
	}

	function click(event: MouseEvent) {
		const chip = chipOf(event.target);
		if (chip) press(chip);
	}

	function keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		const chip = chipOf(event.target);
		if (!chip) return;
		event.preventDefault();
		press(chip);
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -- the interactive
     elements are the sanitiser-created chips, which carry role and tabindex;
     this element only delegates their events. -->
<div
	bind:this={host}
	onclick={click}
	onkeydown={keydown}
	class="agent-prose"
	class:is-dense={dense}
	class:is-streaming={streaming}
	class:is-chunked={chunked}
>
	{#if !chunked}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitised in render() -->
		{@html prose(content, true)}
	{:else}
		{#each parts as part, i (i)}
			{#if part.kind === 'md'}
				<div class="ds-lib-chunk">
					<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitised in render() -->
					{@html prose(part.text, i === lastPart)}
				</div>
			{:else if visuals}
				<VisualBlock
					lang={part.lang}
					visual={visuals[part.lang]}
					source={part.source}
					closed={part.closed}
					{streaming}
					{words}
				/>
			{/if}
		{/each}
	{/if}
</div>

<style>
	.agent-prose {
		color: var(--ds-color-foreground);
		font-size: 1rem;
		line-height: 1.75rem;
	}

	.agent-prose.is-dense {
		font-size: 0.875rem;
		line-height: 1.5rem;
	}

	/* The streaming caret. A pseudo-element on whatever block the text has
	   reached, rather than an element appended after the prose: injected into
	   the sanitiser's output it would fight every re-render, and placed after
	   the container it would sit on its own line under the paragraph being
	   written, which reads as a bullet rather than a cursor. */
	.agent-prose.is-streaming :global(> *:last-child::after) {
		content: '';
		display: inline-block;
		width: 0.45em;
		height: 1.05em;
		margin-inline-start: 0.12em;
		border-radius: 1px;
		background: var(--ds-color-primary);
		vertical-align: -0.15em;
		animation: ds-lib-caret 1.1s steps(1, end) infinite;
	}

	/* Chunked, the caret rides the last prose chunk's last block, not the chunk. */
	.agent-prose.is-chunked.is-streaming :global(> .ds-lib-chunk:last-child::after) {
		content: none;
	}

	.agent-prose.is-chunked.is-streaming :global(> .ds-lib-chunk:last-child > *:last-child::after) {
		content: '';
		display: inline-block;
		width: 0.45em;
		height: 1.05em;
		margin-inline-start: 0.12em;
		border-radius: 1px;
		background: var(--ds-color-primary);
		vertical-align: -0.15em;
		animation: ds-lib-caret 1.1s steps(1, end) infinite;
	}

	.agent-prose :global(.ds-lib-chunk > *:first-child) {
		margin-top: 0;
	}

	.agent-prose :global(.ds-lib-chunk > *:last-child) {
		margin-bottom: 0;
	}

	@keyframes ds-lib-caret {
		50% {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.agent-prose.is-streaming :global(> *:last-child::after),
		.agent-prose.is-chunked.is-streaming :global(> .ds-lib-chunk:last-child > *:last-child::after) {
			animation: none;
		}
	}

	.agent-prose :global(> *:first-child) {
		margin-top: 0;
	}

	.agent-prose :global(> *:last-child) {
		margin-bottom: 0;
	}

	.agent-prose :global(p),
	.agent-prose :global(ul),
	.agent-prose :global(ol),
	.agent-prose :global(blockquote),
	.agent-prose :global(pre),
	.agent-prose :global(table) {
		margin-block: 0.75em;
	}

	.agent-prose :global(h1),
	.agent-prose :global(h2),
	.agent-prose :global(h3),
	.agent-prose :global(h4) {
		font-family: var(--ds-font-display);
		text-transform: var(--ds-font-display-transform, inherit);
		letter-spacing: var(--ds-font-display-tracking, inherit);
		font-weight: 600;
		line-height: 1.3;
		margin-block: 1.6em 0.6em;
	}

	/* A hairline above each section. The palette's surfaces sit within ~1.2:1
	   of the page (measured, both themes), so weight and rule do the work that
	   a background tint cannot. */
	.agent-prose :global(h2) {
		border-top: 1px solid var(--ds-color-border);
		padding-top: 0.8em;
	}

	.agent-prose :global(h2:first-child) {
		border-top: 0;
		padding-top: 0;
	}

	.agent-prose :global(h1) {
		font-size: 1.35em;
	}

	.agent-prose :global(h2) {
		font-size: 1.2em;
	}

	.agent-prose :global(h3) {
		font-size: 1.05em;
	}

	.agent-prose :global(h4) {
		font-size: 1em;
	}

	.agent-prose :global(ul),
	.agent-prose :global(ol) {
		padding-inline-start: 1.4em;
	}

	.agent-prose :global(ul) {
		list-style: disc;
	}

	.agent-prose :global(ol) {
		list-style: decimal;
	}

	.agent-prose :global(li) {
		margin-block: 0.3em;
	}

	.agent-prose :global(li > ul),
	.agent-prose :global(li > ol) {
		margin-block: 0.3em;
	}

	/* Lead paragraph: the answer someone could act on without reading on. */
	.agent-prose :global(> p:first-child) {
		font-size: 1.0625em;
		line-height: 1.65;
	}

	.agent-prose :global(strong) {
		font-weight: 600;
		color: var(--ds-color-foreground);
	}

	/* The accent as text: an app whose accent fails as text sets the ink. */
	.agent-prose :global(a) {
		color: var(--ds-color-primary-ink, var(--ds-color-primary));
		text-underline-offset: 0.2em;
		text-decoration-line: underline;
	}

	.agent-prose :global(blockquote) {
		border-inline-start: 2px solid var(--ds-color-primary);
		padding-inline: 1em 0;
		color: var(--ds-color-muted-foreground);
		font-style: italic;
	}

	/* Inline code only — the fenced case is the `pre >` rule below. */

	/* Inline code carries IDENTIFIERS here — document titles, collection names,
	   requirement numbers — so it is the main way a reader picks a reference
	   out of a paragraph. Bordered rather than merely tinted, because a tint
	   alone is invisible against this palette's flat surfaces. */
	/* Inline, in running text: wraps at word boundaries like the prose around it
	   rather than scrolling in its own box — that pattern is reserved for wide
	   BLOCK content (a table, a fenced code block) that a reader scrolls past;
	   an inline identifier a reader is reading stays in flow. A long citation
	   title is exactly the case: nowrap clipped it at the container edge on a
	   phone with no way to read the rest. */
	.agent-prose :global(code) {
		font-family: var(--ds-font-code);
		font-size: 0.8125em;
		background: var(--ds-color-surface-1);
		border: 1px solid var(--ds-color-border);
		border-radius: 0.35em;
		padding: 0.1em 0.35em;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.agent-prose :global(pre) {
		background: var(--ds-color-surface-1);
		border: 1px solid var(--ds-color-border);
		border-radius: var(--ds-radius-lg);
		padding: 0.85em 1em;
		overflow-x: auto;
		/* A fenced block is the one thing here allowed to be wider than the
		   measure, so it must scroll INSIDE itself: without this a 90-column
		   line makes the whole transcript scroll sideways at 390px. */
		max-width: 100%;
	}

	.agent-prose :global(pre code) {
		background: none;
		padding: 0;
		font-size: 0.8125em;
		line-height: 1.6;
	}

	/* Shiki's dual-theme output: one DOM, both colour schemes, switched by the
	   app's own theme rather than by re-highlighting. */
	.agent-prose :global(pre.shiki),
	.agent-prose :global(pre.shiki span) {
		color: var(--shiki-light);
	}

	:global(.dark) .agent-prose :global(pre.shiki),
	:global(.dark) .agent-prose :global(pre.shiki span) {
		color: var(--shiki-dark);
	}

	/* `display: block` is what makes the overflow scroll: a real `table` box
	   ignores overflow-x and widens its container instead. */
	.agent-prose :global(table) {
		width: 100%;
		max-width: 100%;
		border-collapse: collapse;
		font-size: 0.9em;
		display: block;
		overflow-x: auto;
	}

	.agent-prose :global(th),
	.agent-prose :global(td) {
		border: 1px solid var(--ds-color-border);
		padding: 0.4em 0.6em;
		text-align: start;
		/* A cell must not be squeezed to one character per line by a narrow
		   viewport; the table scrolls instead. */
		white-space: nowrap;
	}

	.agent-prose :global(th) {
		background: var(--ds-color-surface-1);
		font-weight: 600;
	}

	/* Zebra striping. A dense table of rates or dates is read across the row,
	   and at this palette's contrast a hairline grid alone is not enough to
	   keep an eye on one. */
	.agent-prose :global(tbody tr:nth-child(even) td) {
		background: color-mix(in oklab, var(--ds-color-surface-1) 45%, transparent);
	}

	/* A collection reads as an entity rather than another monospace token when
	   the caller passes `collectionNames`. Accent-tinted rather than the flat
	   muted surface every other identifier sits on. */
	.agent-prose :global(code[data-collection]) {
		background: color-mix(in oklab, var(--ds-color-primary) 16%, transparent);
		border-color: color-mix(in oklab, var(--ds-color-primary) 45%, transparent);
		color: var(--ds-color-foreground);
		font-weight: 500;
	}

	/* The citation chip. A superscript number a reader can press: small enough
	   to sit inside a sentence without breaking its rhythm, big enough that a
	   thumb finds it — the padding, not the glyph, carries the target size. */
	.agent-prose :global(sup.ds-cite) {
		display: inline-block;
		min-width: 1.35em;
		margin-inline: 0.15em;
		padding: 0.1em 0.3em;
		border-radius: 0.4em;
		background: color-mix(in oklab, var(--ds-color-primary) 16%, transparent);
		color: var(--ds-color-foreground);
		font-family: var(--ds-font-code);
		font-size: 0.7em;
		font-weight: 600;
		line-height: 1.4;
		text-align: center;
		vertical-align: 0.35em;
		cursor: pointer;
		-webkit-touch-callout: none;
		user-select: none;
	}

	.agent-prose :global(sup.ds-cite:hover) {
		background: color-mix(in oklab, var(--ds-color-primary) 30%, transparent);
	}

	.agent-prose :global(sup.ds-cite:focus-visible) {
		outline: 2px solid var(--ds-color-ring);
		outline-offset: 2px;
	}

	/* What this version changed: a bar in the margin beside the block. */
	.agent-prose :global([data-changed]) {
		position: relative;
	}

	.agent-prose :global([data-changed]::before) {
		content: '';
		position: absolute;
		inset-block: 0;
		inset-inline-start: -0.75rem;
		width: 2px;
		background: var(--ds-color-foreground);
	}

	.agent-prose :global(tr[data-changed]::before) {
		content: none;
	}

	.agent-prose :global(tr[data-changed] > td:first-child) {
		box-shadow: inset 2px 0 0 var(--ds-color-foreground);
	}

	.agent-prose :global(hr) {
		border: 0;
		border-top: 1px solid var(--ds-color-border);
		margin-block: 1.5em;
	}
</style>
