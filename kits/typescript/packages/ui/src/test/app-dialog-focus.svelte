<script lang="ts">
	// Fixture for app-dialog.test.ts: an opener and a dialogue whose body is one of
	// the shapes the opening focus has to choose within.
	import AppDialog from '#lib/components/ui/app-dialog/app-dialog.svelte';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Select from '#lib/components/ui/select/index.js';

	let {
		body,
		info
	}: { body: 'text' | 'none' | 'select' | 'checkbox' | 'marked'; info?: string } = $props();
	let open = $state(false);
</script>

<button type="button" onclick={() => (open = true)}>Open</button>
<AppDialog bind:open title="Focus dialogue" {info}>
	{#if body === 'text'}
		<a href="/help">Help</a>
		<input type="hidden" name="id" />
		<input aria-label="Disabled" disabled />
		<input aria-label="First" />
		<input aria-label="Second" />
	{:else if body === 'none'}
		<p>Are you sure?</p>
		<a href="/help">Help</a>
	{:else if body === 'select'}
		<Select.Root type="single">
			<Select.Trigger aria-label="Choice">Pick one</Select.Trigger>
			<Select.Content><Select.Item value="a">A</Select.Item></Select.Content>
		</Select.Root>
		<input aria-label="Second" />
	{:else if body === 'checkbox'}
		<Checkbox aria-label="Agree" />
		<input aria-label="Second" />
	{:else}
		<input aria-label="First" />
		<!-- svelte-ignore a11y_autofocus -->
		<input aria-label="Marked" autofocus />
	{/if}
	{#snippet footer()}
		<button type="button">Save</button>
	{/snippet}
</AppDialog>
