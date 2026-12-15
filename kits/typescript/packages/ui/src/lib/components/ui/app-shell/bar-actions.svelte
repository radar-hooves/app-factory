<script lang="ts">
	/** The primary action stays labelled on a phone; secondary actions fold into More. */
	import Ellipsis from '#lib/icons/dots-three.svelte';
	import { Button } from '../button/index.js';
	import * as DropdownMenu from '../dropdown-menu/index.js';
	import type { BarActionsSlot } from './controls.js';

	let { bar }: { bar: BarActionsSlot } = $props();
	const secondary = $derived(bar.actions.filter((action) => !action.primary));
</script>

<div class="flex items-center gap-2" data-testid="ds-shell-page-actions">
	{#if bar.status}
		<span class="text-muted-foreground hidden text-sm tabular-nums sm:inline">{bar.status}</span>
	{/if}
	<div class="flex flex-wrap items-center gap-2">
		{#each bar.actions as action (action.label)}
			<Button
				size="sm"
				variant={action.primary ? 'default' : 'outline'}
				href={action.href}
				download={action.download ? '' : undefined}
				onclick={action.onclick}
				disabled={action.disabled}
				title={action.detail}
				class={action.primary ? 'pointer-coarse:h-11' : 'hidden pointer-coarse:h-11 sm:inline-flex'}
			>
				<action.icon class="size-4" />
				{action.label}
			</Button>
		{/each}
	</div>
	{#if secondary.length > 0}
		<div class="sm:hidden">
			<DropdownMenu.Root>
				<DropdownMenu.Trigger
					class="border-border text-shell-muted-foreground hover:text-shell-foreground grid size-9 flex-none place-items-center rounded-md border transition-colors pointer-coarse:size-11"
					aria-label="More actions"
					data-testid="ds-shell-more"
				>
					<Ellipsis class="size-4" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-48">
					{#each secondary as action (action.label)}
						{#if action.href}
							<DropdownMenu.Item class="pointer-coarse:min-h-11 pointer-coarse:text-base">
								{#snippet child({ props })}
									<a
										{...props}
										href={action.href}
										download={action.download ? '' : undefined}
										title={action.detail}
									>
										<action.icon class="size-4" />
										{action.label}
									</a>
								{/snippet}
							</DropdownMenu.Item>
						{:else}
							<DropdownMenu.Item
								disabled={action.disabled}
								onSelect={() => action.onclick?.()}
								class="pointer-coarse:min-h-11 pointer-coarse:text-base"
							>
								<action.icon class="size-4" />
								{action.label}
							</DropdownMenu.Item>
						{/if}
					{/each}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	{/if}
</div>
