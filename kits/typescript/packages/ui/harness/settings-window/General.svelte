<script lang="ts" module>
	// In Tauri the choice is the app's theme, which outlives a remount of the tab.
	let theme = $state<'system' | 'light' | 'dark'>('system');
</script>

<script lang="ts">
	import { setTheme } from '@tauri-apps/api/app';
	import { isTauri } from '@tauri-apps/api/core';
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

	// The native window has to follow too, or its dimmed buttons stay in the system's colours:
	// the app's theme drives prefers-color-scheme in every window, so mode-watcher stays on system.
	async function choose(next: typeof theme) {
		if (!isTauri()) return next === 'system' ? resetMode() : setMode(next);
		resetMode();
		try {
			await setTheme(next === 'system' ? null : next);
			theme = next;
		} catch (error) {
			console.error('Appearance not set', error);
		}
	}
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
				() => (isTauri() ? theme : userPrefersMode.current),
				(next) => void choose(next)
			}
		/>
	</SettingsRow>
</SettingsGroup>
<SettingsGroup title="Notes folder">
	<SettingsRow label="Location" description="Plain files, one per note">
		<span class="text-muted-foreground text-xs">~/Documents/Jotter</span>
	</SettingsRow>
</SettingsGroup>
