{#snippet cell(value)}
	{#if value}
		<span class="max-w-40 truncate">{value}</span>
	{/if}
	{#snippet dropdown()}
		<div class="max-w-sm">Cell actions</div>
	{/snippet}
{/snippet}
<div class="grid gap-4">Table content</div>
