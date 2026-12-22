<script lang="ts">
	import DashboardCardStrip from '../dist/components/ui/dashboard/dashboard-card-strip.svelte';
	/**
	 * A dashboard card body at the weight of a real one: it loads its data once
	 * per mount, keyed by its config, and draws a 200-point SVG. `__renders`
	 * counts its effect runs (2 after settling) and `__fetches` its loads, so a
	 * gesture that re-renders or refetches any card shows up as a number.
	 */
	let { config }: { config: { n: number; mode?: 'text' | 'chart' } } = $props();

	const w = window as unknown as { __renders: number; __fetches: number };
	let series = $state<number[]>([]);

	$effect(() => {
		const n = config.n;
		w.__fetches++;
		const timer = setTimeout(() => {
			series = Array.from({ length: 200 }, (_, i) => 50 + 40 * Math.sin((i + n * 7) / 9) + ((i * n) % 7));
		}, 20);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		void config;
		void series;
		w.__renders++;
	});

	/** The body's height: a short card shows the number alone, at a size that fits. */
	let height = $state(0);
	const short = $derived(height > 0 && height < 56);

	const path = $derived(series.map((v, i) => `${i ? 'L' : 'M'}${(i * 300) / 199},${100 - v}`).join(''));
</script>

<DashboardCardStrip><span data-strip-period>{config.n} to 21 December</span> · <a href="#review" data-strip-link>Review</a></DashboardCardStrip>

{#if config.mode === 'text'}
	<p data-phone-text class="text-sm">A short note.</p>
{:else}
	<div class="flex h-full min-h-0 flex-col gap-1" bind:clientHeight={height}>
		{#if config.mode !== 'chart'}
			<span class={['leading-none font-semibold tabular-nums', short ? 'text-base' : 'text-2xl']}>{config.n * 137 + 400}</span>
		{/if}
		{#if !short || config.mode === 'chart'}
			<svg viewBox="0 0 300 100" preserveAspectRatio="none" class="text-primary min-h-0 w-full flex-1">
				<path d={path} fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
			</svg>
		{/if}
	</div>
{/if}
