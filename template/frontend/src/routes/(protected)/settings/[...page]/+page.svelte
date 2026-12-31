<!-- The package page this path names (+page.ts), handed what only this app knows. -->
<script lang="ts">
	import { page } from '$app/state';
	import { apiFetch, apiRoot, redirectToAuthentik } from '#lib/api/index.js';
	import { auth } from '#lib/auth.svelte.js';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();
</script>

<!-- Keyed on the path: two paths that share a component are two pages. -->
{#key params.page}
	<data.component
		apiRoot={apiRoot()}
		fetch={apiFetch}
		can={auth.can}
		onunauthorized={() => redirectToAuthentik(page.url.pathname + page.url.search)}
	/>
{/key}
