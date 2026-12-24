<script lang="ts">
	import { SettingsGroup } from '../../dist/components/ui/settings-window/index.js';
	import { SettingsRow } from '../../dist/components/ui/settings-row/index.js';
	import { Button } from '../../dist/components/ui/button/index.js';
	import { Switch } from '../../dist/components/ui/switch/index.js';

	const SERVICES = ['Local HTTP API', 'MCP server', 'Command line tool', 'Check for updates', 'Send crash reports', 'Word list sync'];
	const FILES = ['Attachments', 'Backups', 'Search index', 'Thumbnails', 'Logs'];
</script>

<SettingsGroup title="Services">
	{#each SERVICES as name, index (name)}
		<SettingsRow label={name} controlId="service-{index}">
			<Switch id="service-{index}" checked={index % 2 === 0} />
		</SettingsRow>
	{/each}
</SettingsGroup>
<SettingsGroup title="Storage">
	{#each FILES as name (name)}
		<SettingsRow label={name}>
			<Button variant="outline" size="sm">Show in Finder</Button>
		</SettingsRow>
	{/each}
</SettingsGroup>
<SettingsGroup title="Reset">
	<SettingsRow label="Reset Jotter" description="Removes every setting. Notes stay where they are.">
		<Button variant="outline" size="sm" class="border-destructive dark:border-destructive text-destructive">Reset…</Button>
	</SettingsRow>
</SettingsGroup>
