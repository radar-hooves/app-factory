<script lang="ts">
	import { SettingsGroup } from '../../dist/components/ui/settings-window/index.js';
	import { SettingsRow } from '../../dist/components/ui/settings-row/index.js';
	import { Input } from '../../dist/components/ui/input/index.js';
	import { Textarea } from '../../dist/components/ui/textarea/index.js';
	import * as Select from '../../dist/components/ui/select/index.js';

	let language = $state('en-AU');
	const LANGUAGES: Record<string, string> = { 'en-AU': 'Australian English', 'en-GB': 'British English', fr: 'French' };
</script>

<SettingsGroup title="Spelling">
	<SettingsRow label="Language">
		<Select.Root type="single" bind:value={language}>
			<Select.Trigger size="sm" aria-label="Language">{LANGUAGES[language]}</Select.Trigger>
			<Select.Content>
				{#each Object.entries(LANGUAGES) as [value, label] (value)}
					<Select.Item {value} {label}>{label}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	</SettingsRow>
	<SettingsRow label="Signature" controlId="signature">
		<Input id="signature" class="w-56" value="Sent from Jotter" />
	</SettingsRow>
	<SettingsRow label="Never correct" description="One word to a line" controlId="keep">
		<Textarea id="keep" class="w-72" rows={4} value={'Jotter\nkeel\nwhipbird'} />
	</SettingsRow>
</SettingsGroup>
