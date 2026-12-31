<!-- The chores page inside the shared shell, which draws its aside. -->
<script lang="ts">
	import AppShell from '#lib/components/ui/app-shell/app-shell.svelte';
	import ChoresPage from '#lib/components/chores/chores-page.svelte';
	import type { PageProps } from '#lib/components/pages/index.js';

	let props: PageProps = $props();
</script>

<AppShell brandTitle="Self-test" currentPath="/settings/chores" pageType="tool">
	<ChoresPage {...props} />
</AppShell>
