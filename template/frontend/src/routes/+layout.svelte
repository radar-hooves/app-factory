<script lang="ts">
	import '../app.css';
	import { ModeWatcher } from 'mode-watcher';
	import { Toaster } from '@poodle64/ui/sonner';
	import { page } from '$app/state';
	import { dynamicPageTitle } from '#lib/page-title.svelte.js';
	import { shell } from '#lib/shell.js';

	// What every route needs, signed in or not. The signed-in app — the shell,
	// the session guard, the workspace — is (protected)/+layout.svelte, so a route that
	// must render without a session (a no-access page) sits outside (protected)/ and
	// still gets the styles, the mode and the toasts from here.
	let { children } = $props();

	// "Page Name — App Name" or the bare app name; app.html's is only the pre-hydration
	// one. A page titled by fetched data sets it with usePageTitle; load's title is the fallback.
	const here = $derived(dynamicPageTitle() ?? page.data.title);
	const pageTitle = $derived(here ? `${here} — ${shell.brand.title}` : shell.brand.title);
</script>

<svelte:head>
	<title>{pageTitle}</title>
</svelte:head>

<ModeWatcher />
<Toaster richColors closeButton />

{@render children()}
