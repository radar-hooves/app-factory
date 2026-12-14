<script lang="ts">
	/**
	 * A dashboard card body at the weight of a real one: it loads its data once
	 * per mount, keyed by its config, and draws a 200-point SVG. `__renders`
	 * counts its effect runs (2 after settling) and `__fetches` its loads, so a
	 * gesture that re-renders or refetches any card shows up as a number.
	 */
	let { config }: { config: { n: number } } = $props();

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

	const path = $derived(series.map((v, i) => `${i ? 'L' : 'M'}${(i * 300) / 199},${100 - v}`).join(''));
</script>

<div class="flex h-full flex-col justify-between">
	<span class="text-2xl font-semibold tabular-nums">{config.n * 137 + 400}</span>
	<svg viewBox="0 0 300 100" preserveAspectRatio="none" class="text-primary h-full min-h-4 w-full">
		<path d={path} fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
	</svg>
</div>
