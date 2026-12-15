<script lang="ts">
	import { Toaster as Sonner, type ToasterProps as SonnerProps } from 'svelte-sonner';
	import { mode } from 'mode-watcher';
	import Loader2Icon from '#lib/icons/spinner-gap.svelte';
	import CircleCheckIcon from '#lib/icons/check-circle.svelte';
	import OctagonXIcon from '#lib/icons/warning-octagon.svelte';
	import InfoIcon from '#lib/icons/info.svelte';
	import TriangleAlertIcon from '#lib/icons/warning.svelte';

	let { toastOptions = {}, ...restProps }: SonnerProps = $props();
	const options = $derived({
		...toastOptions,
		style: 'font-family: var(--ds-font-body, inherit); font-size: var(--ds-text-sm, 0.875rem); ' + (toastOptions.style ?? ''),
		classes: {
			icon: 'size-4!',
			content: 'min-w-0 max-h-[calc(100dvh-6rem)] overflow-y-auto',
			title: 'whitespace-pre-wrap [overflow-wrap:anywhere]',
			description: 'whitespace-pre-wrap [overflow-wrap:anywhere] text-inherit!',
			...toastOptions.classes
		}
	});
</script>

<Sonner
	theme={mode.current}
	position="bottom-right"
	closeButton
	richColors={false}
	toastOptions={options}
	class="toaster group"
	style="--normal-bg: var(--popover, var(--ds-color-surface-3)); --normal-text: var(--popover-foreground, var(--ds-color-foreground)); --normal-border: var(--border);"
	{...restProps}
>
	{#snippet loadingIcon()}
		<Loader2Icon class="size-4 animate-spin" />
	{/snippet}
	{#snippet successIcon()}
		<CircleCheckIcon class="size-4" />
	{/snippet}
	{#snippet errorIcon()}
		<OctagonXIcon class="size-4" />
	{/snippet}
	{#snippet infoIcon()}
		<InfoIcon class="size-4" />
	{/snippet}
	{#snippet warningIcon()}
		<TriangleAlertIcon class="size-4" />
	{/snippet}
</Sonner>
