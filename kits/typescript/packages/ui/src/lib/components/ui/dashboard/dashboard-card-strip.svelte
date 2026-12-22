<!--
	Small per-card context at the right of the card's header strip, beside the
	title: a period, a count, one action link. Render it anywhere in a card body;
	it draws nothing there and the grid shows its content in the strip, read from
	the same state as the body. It truncates before the title does, and a link or
	button inside it is clicked, never dragged by.
-->
<script lang="ts">
	import { getContext, type Snippet } from 'svelte';
	import { CARD_STRIP, type CardStrip } from './card-context.js';

	let { children }: { children: Snippet } = $props();

	const strip = getContext<CardStrip | undefined>(CARD_STRIP);

	$effect(() => {
		strip?.set(children);
		return () => strip?.set(undefined);
	});
</script>
