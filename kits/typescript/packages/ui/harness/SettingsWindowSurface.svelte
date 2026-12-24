<script lang="ts">
	// The Settings window of an invented notes app; also the Tauri example's front end.
	import { ModeWatcher } from 'mode-watcher';
	import { SettingsWindow, type SettingsTab } from '../dist/components/ui/settings-window/index.js';
	import { Button } from '../dist/components/ui/button/index.js';
	import Gear from '../dist/icons/gear-six.svelte';
	import Keyboard from '../dist/icons/keyboard.svelte';
	import BookOpen from '../dist/icons/book-open.svelte';
	import Sliders from '../dist/icons/sliders-horizontal.svelte';
	import Cloud from '../dist/icons/cloud.svelte';
	import Bell from '../dist/icons/bell.svelte';
	import Info from '../dist/icons/info.svelte';
	import General from './settings-window/General.svelte';
	import Shortcuts from './settings-window/Shortcuts.svelte';
	import Words from './settings-window/Words.svelte';
	import Advanced from './settings-window/Advanced.svelte';

	const tabs: SettingsTab[] = [
		{ id: 'general', label: 'General', icon: Gear, content: General },
		{ id: 'shortcuts', label: 'Shortcuts', icon: Keyboard, content: Shortcuts },
		{ id: 'words', label: 'Words', icon: BookOpen, content: Words },
		{ id: 'advanced', label: 'Advanced', icon: Sliders, content: Advanced }
	];
	// `?tabs=6` is the widest header the window is drawn for.
	if (new URLSearchParams(location.search).get('tabs') === '6') {
		tabs.push(
			{ id: 'sync', label: 'Sync', icon: Cloud, content: Shortcuts },
			{ id: 'notifications', label: 'Notifications', icon: Bell, content: General }
		);
	}
</script>

<ModeWatcher defaultMode="system" />

<SettingsWindow {tabs}>
	{#snippet actions()}
		<Button variant="ghost" size="icon-sm" aria-label="About Jotter"><Info class="size-4" /></Button>
	{/snippet}
</SettingsWindow>
