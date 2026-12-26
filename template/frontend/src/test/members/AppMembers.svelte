<!-- A test app's `MembersPanel` (self-test only). -->
<script lang="ts">
	import type { MembersPanelProps } from '#lib/workspaces/workspace-members.svelte';

	let { members }: MembersPanelProps = $props();
</script>

<p data-testid="app-members-panel">{members.map((member) => member.user.username).join(', ')}</p>
