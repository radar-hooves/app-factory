<!-- The package page this path names (+page.ts), handed what only this app knows. -->
<script lang="ts">
	import { page } from '$app/state';
	import { apiFetch, redirectToAuthentik } from '#lib/api/index.js';
	import { auth } from '#lib/auth.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<data.component
	fetch={apiFetch}
	can={auth.can}
	onunauthorized={() => redirectToAuthentik(page.url.pathname + page.url.search)}
/>
