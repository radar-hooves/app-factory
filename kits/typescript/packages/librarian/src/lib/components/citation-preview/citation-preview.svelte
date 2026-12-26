<!--
  The cited passage with the text around it, beside the mark or source row the
  reader is on. One for the whole conversation; it never takes focus.
-->
<script lang="ts">
	import * as Popover from '@poodle64/ui/popover';
	import type { LoadedDocument } from '../../citations';
	import { fill, type ChatCopy } from '../../copy';
	import { pageOf, passageOf } from './passage';
	import type { CitationPreviews } from './previews.svelte';

	let { previews, words }: { previews: CitationPreviews; words: ChatCopy } = $props();

	const shown = $derived(previews.shown);
	const page = $derived(pageOf(shown?.citation.anchor));
	let read = $state.raw<{ id: string; document: LoadedDocument } | null>(null);
	const passage = $derived(
		shown && passageOf(shown.citation, read?.id === shown.citation.document_id ? read.document : null)
	);

	$effect(() => {
		if (!shown) return;
		const id = shown.citation.document_id;
		void previews.read(shown.citation).then((document) => {
			if (document) read = { id, document };
		});
	});

	// Captured on the window, so Escape closes the preview and not also the pane
	// under it.
	function keydown(event: KeyboardEvent) {
		previews.tabbed = event.key === 'Tab';
		if (event.key !== 'Escape' || !previews.shown) return;
		event.preventDefault();
		event.stopPropagation();
		previews.hide();
	}
</script>

<svelte:window onkeydowncapture={keydown} onpointerdowncapture={() => (previews.tabbed = false)} />

{#if shown && passage}
	<Popover.Root open onOpenChange={(open) => !open && previews.hide()}>
		<Popover.Content
			customAnchor={shown.anchor}
			side="top"
			collisionPadding={8}
			trapFocus={false}
			onOpenAutoFocus={(event) => event.preventDefault()}
			onCloseAutoFocus={(event) => event.preventDefault()}
			onpointerenter={previews.stay}
			onpointerleave={previews.leave}
			aria-label={shown.citation.title}
			data-citation-preview
			style="width: min(24rem, calc(100vw - 1rem))"
		>
			<p class="ds-lib-peek-title">{shown.citation.title}</p>
			<p class="ds-lib-peek-where">
				{[shown.citation.section, page && fill(words.sourcePage, { n: page })].filter(Boolean).join(' · ')}
			</p>
			{#if passage.cited || passage.after}
				<!-- One line: the paragraph keeps the whitespace it is given. -->
				<p class="ds-lib-peek-passage">{passage.before}{#if passage.cited}<mark>{passage.cited}</mark>{/if}{#if passage.apart}<span class="ds-lib-peek-apart">{passage.after}</span>{:else}{passage.after}{/if}</p>
			{/if}
		</Popover.Content>
	</Popover.Root>
{/if}

<style>
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.ds-lib-peek-title {
		font-size: 0.875rem;
		font-weight: 600;
	}

	.ds-lib-peek-where {
		color: var(--ds-color-muted-foreground);
		font-size: var(--ds-text-2xs);
	}

	.ds-lib-peek-passage {
		margin-top: 0.5rem;
		white-space: pre-line;
		color: var(--ds-color-muted-foreground);
		font-size: 0.8125rem;
		line-height: 1.25rem;
	}

	.ds-lib-peek-apart {
		display: block;
		margin-top: 0.5rem;
	}

	mark {
		background: color-mix(in oklab, var(--ds-color-primary) 18%, transparent);
		color: var(--ds-color-foreground);
	}
</style>
