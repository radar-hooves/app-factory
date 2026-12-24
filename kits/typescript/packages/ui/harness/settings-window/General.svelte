<script lang="ts">
	import { resetMode, setMode, userPrefersMode } from 'mode-watcher';
	import { SettingsGroup } from '../../dist/components/ui/settings-window/index.js';
	import { SettingsRow } from '../../dist/components/ui/settings-row/index.js';
	import { Segmented } from '../../dist/components/ui/segmented/index.js';
	import { Switch } from '../../dist/components/ui/switch/index.js';

	const APPEARANCES = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;

	let atLogin = $state(true);
</script>

<SettingsGroup title="General">
	<SettingsRow label="Launch at login" controlId="at-login">
		<Switch id="at-login" bind:checked={atLogin} />
	</SettingsRow>
	<SettingsRow label="Appearance">
		<Segmented
			size="sm"
			label="Appearance"
			options={APPEARANCES}
			bind:value={
				() => userPrefersMode.current,
				(next) => (next === 'system' ? resetMode() : setMode(next))
			}
		/>
	</SettingsRow>
</SettingsGroup>
<SettingsGroup title="Notes folder">
	<SettingsRow label="Location" description="Plain files, one per note">
		<span class="text-muted-foreground text-xs">~/Documents/Jotter</span>
	</SettingsRow>
</SettingsGroup>
