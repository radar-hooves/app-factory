<!-- The members list inside the shared shell (self-test only), which draws its aside. -->
<script lang="ts">
	import { AppShell } from '@poodle64/ui/app-shell';
	import WorkspaceMembers from '#lib/workspaces/workspace-members.svelte';
</script>

<AppShell brandTitle="Self-test" currentPath="/settings/members" pageType="tool">
	<WorkspaceMembers />
</AppShell>
