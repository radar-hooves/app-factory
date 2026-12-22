<!--
	One card body inside its card: gives the body's `DashboardCardStrip` the
	card's header strip. The body itself still gets `config` and nothing else.
-->
<script lang="ts">
	import { setContext, type Snippet } from 'svelte';
	import { CARD_STRIP } from './card-context.js';
	import type { DashboardCard } from './types.js';

	let {
		body: Body,
		config,
		setStrip
	}: {
		body: DashboardCard;
		config: Record<string, unknown>;
		setStrip: (content: Snippet | undefined) => void;
	} = $props();

	setContext(CARD_STRIP, { set: (content: Snippet | undefined) => setStrip(content) });
</script>

<Body {config} />
