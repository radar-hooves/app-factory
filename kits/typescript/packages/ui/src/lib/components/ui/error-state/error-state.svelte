<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import AlertCircle from '#lib/icons/warning-circle.svelte';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import Button from '../button/button.svelte';

	type Props = WithElementRef<HTMLAttributes<HTMLDivElement>> & {
		message: string;
		/** Reads again. Given, the state offers the button itself. */
		onretry?: () => unknown;
		retryLabel?: string;
		action?: Snippet;
	};

	let {
		message,
		onretry,
		retryLabel = 'Try again',
		action,
		ref = $bindable(null),
		class: className,
		...restProps
	}: Props = $props();

	let retrying = $state(false);
	async function retry() {
		retrying = true;
		try {
			await onretry?.();
		} finally {
			retrying = false;
		}
	}
</script>

<!--
	This surface only ever mounts because an async load has already failed, so it
	interrupts. role="alert" is an assertive live region on its own; aria-live is
	written out beside it so the deliberate asymmetry with the sibling
	LoadingState (role="status" + aria-live="polite", because loading is not
	urgent) is legible at both call sites rather than resting on an implicit
	mapping the reader has to know.

	It is mounted already carrying its message. MDN counsels priming an empty
	role="alert" first and injecting the text after, but the ADG matrix has the
	populated-on-insert form passing NVDA and JAWS across Firefox, Chrome and
	Edge, and priming would cost a frame of empty box. VoiceOver/Safari is
	untested by that matrix — see harness/drive.md.
-->
<div
	bind:this={ref}
	class={cn(
		'flex flex-col items-center justify-center p-8 text-center',
		className
	)}
	role="alert"
	aria-live="assertive"
	{...restProps}
>
	<div class="mb-3">
		<AlertCircle class="text-destructive size-8" aria-hidden="true" />
	</div>
	<p class="text-destructive mb-4 max-w-sm text-sm">{message}</p>
	{#if onretry}
		<div class="flex flex-wrap items-center justify-center gap-2">
			<Button variant="outline" disabled={retrying} onclick={retry}>{retryLabel}</Button>
			{@render action?.()}
		</div>
	{:else}
		{@render action?.()}
	{/if}
</div>
