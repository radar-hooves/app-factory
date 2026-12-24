import { mount } from 'svelte';
import App from './App.svelte';
import MacMain from './MacMain.svelte';
import SettingsWindowSurface from './SettingsWindowSurface.svelte';

const surface = new URLSearchParams(location.search).get('surface');
const Root =
	location.pathname.endsWith('/settings') || surface === 'settings-window'
		? SettingsWindowSurface
		: surface === 'mac-main'
			? MacMain
			: App;

mount(Root, { target: document.getElementById('app')! });
