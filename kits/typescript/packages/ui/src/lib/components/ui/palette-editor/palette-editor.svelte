<!--
	The app's colour palette, edited in place. The page is the preview: every
	change rewrites the one stylesheet that applies the palette
	(`<link id="ds-palette">`, served by app-slices' palette routes), so the page
	behind the editor repaints as a colour is picked, with no deploy and no
	reload. Save stores it for the whole app; the same stylesheet is then what
	every page loads first, so nothing flashes the shipped palette. Each colour is
	a settings row (the page flows them into columns on a wide screen); the live
	contrast of the pairs stands beside the page, in its aside.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { setMode } from 'mode-watcher';
	import { toast } from 'svelte-sonner';
	import { PageAside } from '../app-shell/index.js';
	import { Button } from '../button/index.js';
	import { LoadingState } from '../loading-state/index.js';
	import { PageHeader } from '../page-header/index.js';
	import { Panel } from '../panel/index.js';
	import CheckCircle from '#lib/icons/check-circle.svelte';
	import Eye from '#lib/icons/eye.svelte';
	import WarningCircle from '#lib/icons/warning-circle.svelte';
	import { Segmented } from '../segmented/index.js';
	import { SettingsRow } from '../settings-row/index.js';
	import {
		applyPalette,
		contrast,
		merge,
		paletteSheet,
		readShipped,
		type Mode,
		type Palette,
		type PaletteSpec
	} from './palette.js';

	let {
		/** This app's own colours and the pairs they are read in, listed after the kit's. */
		extra,
		/** The app's palette routes, defaulting to where the factory mounts them. */
		endpoint = '/api/palette',
		subtitle = 'Change what the app paints, for light and dark. The page behind this one shows each change as you make it.',
		/** What a 401 does: the app's own re-authentication. */
		onunauthorized,
		/** The request function; the app's own where its API client stamps every call. */
		fetch: send
	}: {
		extra?: PaletteSpec;
		endpoint?: string;
		subtitle?: string;
		onunauthorized?: () => void;
		fetch?: typeof fetch;
	} = $props();

	const HEX = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;
	const MODES = [
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;

	const spec = $derived(merge(extra));
	const groups = $derived([...new Set(spec.colours.map((c) => c.group))]);

	let sheet: CSSStyleSheet | null = null;
	let ready = $state(false);
	let failure = $state<string | null>(null);
	let saving = $state(false);
	let mode = $state<Mode>('light');
	let saved = $state<Palette>({ light: {}, dark: {} });
	let draft = $state<Palette>({ light: {}, dark: {} });
	/** What the app ships, read once for each mode the operator has looked at. */
	let shipped = $state<Partial<Record<Mode, Record<string, string>>>>({});

	const clone = (p: Palette): Palette => structuredClone($state.snapshot(p));
	const same = (a: Palette, b: Palette) =>
		['light', 'dark'].every((m) => {
			const [x, y] = [a[m as Mode], b[m as Mode]];
			const keys = Object.keys(x);
			return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k]);
		});
	const dirty = $derived(!same(draft, saved));

	function valueOf(m: Mode, name: string): string | undefined {
		return draft[m][name] ?? shipped[m]?.[name];
	}

	/** Every pair in each mode that has been looked at, with its ratio and whether Save must refuse it. */
	const checks = $derived(
		(['light', 'dark'] as const).flatMap((m) =>
			spec.pairs.flatMap((pair) => {
				const [ink, on] = [valueOf(m, pair.ink), valueOf(m, pair.on)];
				if (!ink || !on) return [];
				const min = pair.min ?? 4.5;
				const ratio = contrast(ink, on);
				const edited = pair.ink in draft[m] || pair.on in draft[m];
				return [
					{ mode: m, label: pair.label, ratio, min, failing: ratio < min, blocking: ratio < min && edited && pair.guard !== false }
				];
			})
		)
	);
	const blocking = $derived(checks.filter((c) => c.blocking));

	function apply() {
		applyPalette(sheet!, $state.snapshot(draft));
	}

	function look(m: Mode) {
		mode = m;
		if (shipped[m]) return;
		shipped[m] = readShipped(
			sheet!,
			spec.colours.map((c) => c.name),
			$state.snapshot(draft)
		);
	}

	const currentMode = (): Mode => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

	function edit(name: string, value: string) {
		if (!HEX.test(value)) return;
		const next = value.toLowerCase();
		if (next === shipped[mode]?.[name]) delete draft[mode][name];
		else draft[mode][name] = next;
		apply();
	}

	/** A colour picked on the swatch keeps the translucency the text field shows, which a swatch cannot carry. */
	function pick(name: string, hex6: string) {
		edit(name, hex6 + (valueOf(mode, name)?.slice(7) ?? ''));
	}

	function restore(name: string) {
		delete draft[mode][name];
		apply();
	}

	function resetAll() {
		draft = { light: {}, dark: {} };
		apply();
	}

	function discard() {
		draft = clone(saved);
		apply();
	}

	async function call(init: RequestInit = {}) {
		let response: Response;
		try {
			response = await (send ?? fetch)(`${endpoint}/`, {
				...init,
				credentials: 'same-origin',
				signal: AbortSignal.timeout(30_000)
			});
		} catch {
			return { failure: 'The server could not be reached.' };
		}
		if (response.status === 401) onunauthorized?.();
		const body = await response.json().catch(() => null);
		if (response.ok && body) return { data: body as Palette };
		return { failure: body?.message ?? body?.detail?.[0]?.msg ?? `The server answered ${response.status}.` };
	}

	async function save() {
		saving = true;
		const result = await call({
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify($state.snapshot(draft))
		});
		saving = false;
		if ('failure' in result) {
			toast.error('Could not save the colours', { description: result.failure });
			return;
		}
		saved = clone(result.data);
		toast.success('Colours saved');
	}

	onMount(() => {
		sheet = paletteSheet();
		if (!sheet) {
			failure = 'The palette stylesheet is not loaded on this page, so colours cannot be previewed.';
			return;
		}
		const observer = new MutationObserver(() => ready && look(currentMode()));
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
		void call().then((result) => {
			if ('failure' in result) failure = result.failure;
			else {
				saved = clone(result.data);
				draft = clone(result.data);
				ready = true;
				look(currentMode());
			}
		});
		return () => {
			observer.disconnect();
			if (ready) applyPalette(sheet!, $state.snapshot(saved));
		};
	});
</script>

<PageHeader byline={subtitle} />

{#if failure}
	<Panel title="Could not load the colours" tone="destructive">{failure}</Panel>
{:else if !ready}
	<LoadingState message="Loading…" class="mt-16" />
{:else}
	<Panel>
		<SettingsRow label="Mode" description="Which palette the colours below edit.">
			<Segmented
				label="Mode being edited"
				options={MODES}
				bind:value={() => mode, (m) => setMode(m)}
			/>
			<Button variant="outline" size="sm" onclick={resetAll}>Reset to shipped</Button>
			<Button variant="outline" size="sm" onclick={discard} disabled={!dirty}>Discard changes</Button>
			<Button size="sm" onclick={save} disabled={!dirty || saving || blocking.length > 0}>Save</Button>
		</SettingsRow>
		{#if blocking.length}
			<ul class="text-destructive mt-3 text-sm" aria-label="Colours that cannot be saved">
				{#each blocking as c (c.mode + c.label)}
					<li>
						{c.label} ({c.mode}) is {c.ratio.toFixed(1)}:1; it needs {c.min}:1 to be readable.
					</li>
				{/each}
			</ul>
		{/if}
	</Panel>

	{#each groups as group (group)}
		<Panel title={group} pad={false}>
			{#each spec.colours.filter((c) => c.group === group) as colour (colour.name)}
				{@const value = valueOf(mode, colour.name) ?? '#000000'}
				<SettingsRow label={colour.label}>
					<input
						type="color"
						aria-label="{colour.label}, pick"
						value={value.slice(0, 7)}
						oninput={(e) => pick(colour.name, e.currentTarget.value)}
						class="border-border h-8 w-10 cursor-pointer rounded-md border bg-transparent p-0.5"
					/>
					<input
						type="text"
						aria-label="{colour.label}, hex"
						{value}
						onchange={(e) => {
							edit(colour.name, e.currentTarget.value.trim());
							e.currentTarget.value = valueOf(mode, colour.name) ?? value;
						}}
						class="border-input bg-background h-8 w-24 rounded-lg border px-2 font-mono text-xs"
					/>
					{#if colour.name in draft[mode]}
						<Button variant="ghost" size="sm" onclick={() => restore(colour.name)}>Shipped</Button>
					{/if}
				</SettingsRow>
			{/each}
		</Panel>
	{/each}

	<PageAside label="Readability">
		<Panel title="Readability" icon={Eye} subtitle="{mode === 'dark' ? 'Dark' : 'Light'} mode, live">
			<ul class="grid gap-1 text-sm">
				{#each checks.filter((c) => c.mode === mode) as c (c.label)}
					<li class="flex justify-between gap-3" class:text-destructive={c.failing}>
						<span class="flex items-center gap-1.5">
							{#if c.failing}
								<WarningCircle class="size-4 shrink-0" aria-hidden="true" />
								<span class="sr-only">fails:</span>
							{:else}
								<CheckCircle class="ds-ink-success size-4 shrink-0" aria-hidden="true" />
								<span class="sr-only">passes:</span>
							{/if}
							{c.label}
						</span>
						<span class="font-mono">
							{c.ratio.toFixed(1)}:1{c.failing ? `, needs ${c.min}:1` : ''}
						</span>
					</li>
				{/each}
			</ul>
		</Panel>
	</PageAside>
{/if}
