<script lang="ts">
	import SettingsGroup from '#lib/components/ui/settings-window/settings-group.svelte';
	import SettingsRow from '#lib/components/ui/settings-row/settings-row.svelte';
</script>

<SettingsGroup title="Startup" class="extra">
	<SettingsRow label="At login"><button type="button">On</button></SettingsRow>
</SettingsGroup>
<SettingsGroup>
	<p>Untitled</p>
</SettingsGroup>
<SettingsRow label="Loose"><button type="button">On</button></SettingsRow>
