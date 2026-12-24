<script lang="ts">
	import { SettingsGroup } from '../../dist/components/ui/settings-window/index.js';
	import { SettingsRow } from '../../dist/components/ui/settings-row/index.js';
	import { Button } from '../../dist/components/ui/button/index.js';
</script>

<SettingsGroup title="Anywhere">
	{#each [['New note', '⌘ ⇧ N'], ['Search notes', '⌘ ⇧ F'], ['Paste last note', '⌘ ⇧ V']] as [name, keys] (name)}
		<SettingsRow label={name!}>
			<Button variant="outline" size="sm">{keys}</Button>
		</SettingsRow>
	{/each}
</SettingsGroup>
