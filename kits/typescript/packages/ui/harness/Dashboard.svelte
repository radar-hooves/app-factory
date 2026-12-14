<script lang="ts">
	/**
	 * `?surface=dashboard`: Dashboard against an in-memory dashboards server,
	 * 30 cards on 24 columns. `window.__renders` / `__fetches` count the cards'
	 * effects and loads; `window.__server` edits the stored layout as an agent
	 * would. `
	 */
	import Dashboard from '../dist/components/ui/dashboard/dashboard.svelte';
	import Toaster from '../dist/components/ui/sonner/sonner.svelte';
	import Card from './Card.svelte';
	import { installServer } from './dashboard-fixture';

	const w = window as unknown as { __renders: number; __fetches: number; __server: unknown };
	w.__renders = 0;
	w.__fetches = 0;
	w.__server = installServer();
</script>

<div class="bg-background text-foreground min-h-screen p-4">
	<Dashboard surface="harness" components={{ card: Card }} />
</div>
<Toaster />
