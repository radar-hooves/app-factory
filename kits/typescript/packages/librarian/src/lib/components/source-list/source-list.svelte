<!--
  What an answer cited, as a list a reader can open.

  One component rather than the same twenty lines in the transcript and again
  in the artefact pane: the trust mark, the number chip and the disabled state
  of a citation with no document behind it are one decision, and two copies of
  it is two places for them to drift apart.
-->
<script lang="ts">
	import { trustMark, type Citation } from '../../citations';
	import type { ChatCopy } from '../../copy';
	import { usePreviews } from '../citation-preview/previews.svelte';

	interface Props {
		sources: Citation[];
		words: ChatCopy;
		/** Opens the document. Omit and the rows list but do not open. */
		oncite?: (citation: Citation) => void;
		/** `h2` in a transcript turn, `h3` under the artefact's own title. */
		level?: 2 | 3;
		/** The heading, where it is not "Sources". */
		heading?: string;
	}

	let { sources, words, oncite, level = 2, heading = words.sources }: Props = $props();

	const peek = usePreviews()?.on('[data-source]', (row) =>
		sources.find((c) => c.n === Number(row.dataset.source))
	);
</script>

<section class="ds-lib-sources" {@attach peek}>
	{#if level === 2}
		<h2 class="ds-lib-sources-heading">{heading}</h2>
	{:else}
		<h3 class="ds-lib-sources-heading">{heading}</h3>
	{/if}
	<ol class="ds-lib-sources-list">
		{#each sources as source (source.n)}
			{@const mark = trustMark(source, words)}
			<li data-source={source.n}>
				<button
					type="button"
					class="ds-lib-source"
					onclick={() => oncite?.(source)}
					disabled={!source.document_id || !oncite}
				>
					<span class="ds-lib-source-n">{source.n}</span>
					<span class="ds-lib-source-text">
						<span class="ds-lib-source-title">{source.title}</span>
						{#if source.section}<span class="ds-lib-source-section"> · {source.section}</span>{/if}
						<!-- Same muted register as the section, deliberately. An
						     unverified source is not an error and must not be dressed
						     as one; the words carry the difference, and a red one
						     would have a colleague discount a document that is
						     simply new. -->
						{#if mark}<span class="ds-lib-source-mark"> · {mark}</span>{/if}
					</span>
				</button>
			</li>
		{/each}
	</ol>
</section>

<style>
	.ds-lib-sources-heading {
		margin: 0 0 0.375rem;
		color: var(--ds-color-muted-foreground);
		font-family: inherit;
		font-size: var(--ds-text-2xs);
		font-weight: 500;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	/* Rows under one hairline, not a box each: a source list is read down,
	   and a stack of outlines is the noise the chat was asked to lose. */
	.ds-lib-sources-list {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		margin: 0;
		border-top: 1px solid var(--ds-color-border);
		padding: 0.375rem 0 0;
		list-style: none;
	}

	.ds-lib-source {
		/* A long press previews the source rather than selecting its words. */
		-webkit-touch-callout: none;
		user-select: none;
		display: flex;
		width: 100%;
		align-items: baseline;
		gap: 0.5rem;
		border: 0;
		border-radius: var(--ds-radius-md);
		background: none;
		padding: 0.375rem 0.625rem;
		color: inherit;
		font: inherit;
		font-size: 0.875rem;
		text-align: start;
		cursor: pointer;
		transition: background-color 150ms ease;
	}

	.ds-lib-source:hover:not(:disabled) {
		background: var(--ds-color-surface-2);
	}

	.ds-lib-source:focus-visible {
		outline: 2px solid var(--ds-color-ring);
		outline-offset: 2px;
	}

	.ds-lib-source:disabled {
		cursor: default;
	}

	.ds-lib-source-n {
		flex: none;
		border-radius: var(--ds-radius-sm);
		background: color-mix(in oklab, var(--ds-color-primary) 15%, transparent);
		padding-inline: 0.375rem;
		color: var(--ds-color-foreground);
		font-family: var(--ds-font-code);
		font-size: var(--ds-text-2xs);
		font-variant-numeric: tabular-nums;
	}

	.ds-lib-source-text {
		min-width: 0;
	}

	.ds-lib-source-title {
		color: var(--ds-color-foreground);
		font-weight: 500;
	}

	.ds-lib-source-section {
		color: var(--ds-color-muted-foreground);
	}

	.ds-lib-source-mark {
		color: color-mix(in oklab, var(--ds-color-muted-foreground) 80%, transparent);
	}
</style>
