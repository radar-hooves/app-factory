<!-- The chores page inside the shared shell (self-test only), which draws its aside. -->
<script lang="ts">
	import { AppShell } from '@poodle64/ui/app-shell';
	import ChoresPage from '../../routes/(protected)/settings/chores/+page.svelte';
</script>

<AppShell brandTitle="Self-test" currentPath="/settings/chores" pageType="tool">
	<ChoresPage />
</AppShell>
