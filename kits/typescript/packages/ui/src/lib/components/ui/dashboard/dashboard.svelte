<!--
	The connected dashboard surface: a person's dashboards for one page of an
	app, read and saved through the dashboards routes of app-slices. It switches
	between them, arranges one (add, remove, pin, drag, resize), resets it to a
	preset, and shows an agent's edits within two seconds.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import ArrowCounterClockwise from '#lib/icons/arrow-counter-clockwise.svelte';
	import DotsThree from '#lib/icons/dots-three.svelte';
	import Plus from '#lib/icons/plus.svelte';
	import SquaresFour from '#lib/icons/squares-four.svelte';
	import Trash from '#lib/icons/trash.svelte';
	import { cn } from '#lib/utils.js';
	import { ActionsDropdown, type MenuAction } from '../action-menu/index.js';
	import { Button } from '../button/index.js';
	import { EmptyState } from '../empty-state/index.js';
	import { LoadingState } from '../loading-state/index.js';
	import { ErrorState } from '../error-state/index.js';
	import { Segmented } from '../segmented/index.js';
	import DashboardGrid from './dashboard-grid.svelte';
	import { firstFree } from './layout.js';
	import type {
		DashboardCard,
		DashboardComponent,
		DashboardConstraints,
		DashboardDocument,
		DashboardItem,
		DashboardPreset,
		DashboardSummary
	} from './types.js';

	let {
		surface,
		components,
		phoneHeights,
		/** The request function; the app's own where its API client stamps every call. */
		fetch: send,
		endpoint = '/api/dashboards',
		/** What a 401 does: the app's own re-authentication. */
		onunauthorized,
		class: className
	}: {
		/** The app page these dashboards belong to, as the server declares it. */
		surface: string;
		/** Component key to the Svelte component that renders that card. */
		components: Record<string, DashboardCard>;
		/** Total card heights in pixels by component key on phones. Other cards fit their content. */
		phoneHeights?: Record<string, number>;
		fetch?: typeof fetch;
		endpoint?: string;
		onunauthorized?: () => void;
		class?: string;
	} = $props();

	const TIMEOUT_MS = 30_000;
	const POLL_MS = 2000;
	const COLS = 24;

	type Reply<T> = { status: number; data: T | null; failure: string };

	let catalog = $state.raw<DashboardComponent[]>([]);
	let presets = $state.raw<DashboardPreset[]>([]);
	let list = $state.raw<DashboardSummary[]>([]);
	let doc = $state.raw<DashboardDocument | null>(null);
	let items = $state.raw<DashboardItem[]>([]);
	let editing = $state(false);
	let ready = $state(false);
	let loadError = $state<string | null>(null);

	let dragging = false;
	let saving = false;
	let queued: DashboardItem[] | null = null;
	let polling = false;

	const titles = $derived(Object.fromEntries(catalog.map((c) => [c.key, c.title])));
	const constraints = $derived<DashboardConstraints>(
		Object.fromEntries(catalog.map((c) => [c.key, { min: c.min, max: c.max }]))
	);

	/** The body, or the household error body's `message` (`{"error", "message"}`). */
	async function call<T>(path: string, init: RequestInit = {}): Promise<Reply<T>> {
		let response: Response;
		try {
			response = await (send ?? fetch)(`${endpoint}${path}`, {
				...init,
				credentials: 'include',
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
		} catch {
			return { status: 0, data: null, failure: 'The server could not be reached.' };
		}
		if (response.status === 401) onunauthorized?.();
		if (response.status === 304 || response.status === 204) {
			return { status: response.status, data: null, failure: '' };
		}
		const body = await response.json().catch(() => null);
		if (response.ok && body !== null) return { status: response.status, data: body as T, failure: '' };
		return {
			status: response.status,
			data: (body as T | null) ?? null,
			failure: body?.message ?? `The server answered ${response.status}.`
		};
	}

	const json = (method: string, body: unknown): RequestInit => ({
		method,
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});

	function take(next: DashboardDocument) {
		doc = next;
		items = next.items;
	}

	async function open(id: string) {
		const r = await call<DashboardDocument>(`/${id}`);
		if (!r.data) return toast.error('Could not open the dashboard', { description: r.failure });
		take(r.data);
	}

	async function refresh(openId?: string) {
		const r = await call<DashboardSummary[]>(`?surface=${encodeURIComponent(surface)}`);
		if (!r.data) return toast.error('Could not load dashboards', { description: r.failure });
		list = [...r.data].sort((a, b) => a.position - b.position);
		const target = list.find((d) => d.id === (openId ?? doc?.id)) ?? list[0];
		if (target) await open(target.id);
		else doc = null;
	}

	onMount(() => {
		const q = `?surface=${encodeURIComponent(surface)}`;
		void (async () => {
			const [c, p] = await Promise.all([
				call<DashboardComponent[]>(`/components${q}`),
				call<DashboardPreset[]>(`/presets${q}`)
			]);
			if (!c.data) loadError = c.failure;
			else {
				catalog = c.data;
				presets = p.data ?? [];
				await refresh();
			}
			ready = true;
		})();
		const timer = setInterval(poll, POLL_MS);
		return () => clearInterval(timer);
	});

	/** An agent's edits: one conditional GET every two seconds, while visible and at rest. */
	async function poll() {
		if (!doc || polling || saving || dragging || document.visibilityState !== 'visible') return;
		polling = true;
		const id = doc.id;
		const version = doc.version;
		const r = await call<DashboardDocument>(`/${id}`, { headers: { 'if-none-match': `"${version}"` } });
		polling = false;
		if (doc?.id !== id || saving || dragging) return;
		if (r.status === 404) return void refresh();
		if (r.data && r.data.version !== version) take(r.data);
	}

	async function persist(next: DashboardItem[]) {
		items = next;
		if (saving) {
			queued = next;
			return;
		}
		saving = true;
		try {
			let cur: DashboardItem[] | null = next;
			while (cur && doc) {
				queued = null;
				const r = await call<DashboardDocument & { dashboard?: DashboardDocument }>(
					`/${doc.id}`,
					json('PUT', { items: cur, version: doc.version })
				);
				if (r.status === 409 && r.data?.dashboard) {
					take(r.data.dashboard);
					toast.info('This dashboard changed elsewhere', {
						description: 'Your last change was not saved; the newer layout is shown.'
					});
					return;
				}
				if (!r.data) {
					toast.error('Could not save the dashboard', { description: r.failure });
					await open(doc.id);
					return;
				}
				doc = r.data;
				cur = queued;
			}
		} finally {
			saving = false;
		}
	}

	const newId = () =>
		globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

	function add(c: DashboardComponent) {
		const layout = items.map((it) => ({ i: it.id, x: it.x, y: it.y, w: it.w, h: it.h }));
		const slot = firstFree(layout, c.size.w, c.size.h, COLS);
		void persist([
			...items,
			{ id: newId(), component: c.key, config: {}, ...slot, w: c.size.w, h: c.size.h, pinned: false }
		]);
	}

	const remove = (id: string) => void persist(items.filter((it) => it.id !== id));
	const pin = (id: string) =>
		void persist(items.map((it) => (it.id === id ? { ...it, pinned: !it.pinned } : it)));

	async function swap(next: DashboardDocument | null, failure: string, r: Reply<unknown>) {
		if (r.status === 409 && (r.data as { dashboard?: DashboardDocument } | null)?.dashboard) {
			take((r.data as { dashboard: DashboardDocument }).dashboard);
			toast.info('This dashboard changed elsewhere', { description: 'The newer layout is shown.' });
		} else if (next) take(next);
		else toast.error(failure, { description: r.failure });
	}

	async function reset(preset?: DashboardPreset) {
		if (!doc) return;
		const r = await call<DashboardDocument>(
			`/${doc.id}/reset`,
			json('POST', { version: doc.version, ...(preset ? { preset: preset.key } : {}) })
		);
		await swap(r.data && r.status < 300 ? r.data : null, 'Could not reset the dashboard', r);
	}

	async function create(preset?: DashboardPreset) {
		const name = preset?.title ?? `Dashboard ${list.length + 1}`;
		const r = await call<DashboardDocument>(
			'',
			json('POST', { surface, name, ...(preset ? { preset: preset.key } : {}) })
		);
		if (!r.data || r.status >= 300) return toast.error('Could not create the dashboard', { description: r.failure });
		list = [...list, r.data];
		take(r.data);
	}

	async function destroy() {
		if (!doc) return;
		const r = await call<unknown>(`/${doc.id}`, { method: 'DELETE' });
		if (r.status !== 204) return toast.error('Could not delete the dashboard', { description: r.failure });
		editing = false;
		await refresh(list.find((d) => d.id !== doc?.id)?.id);
	}

	const menu = $derived<MenuAction[]>([
		{
			id: 'new',
			label: 'New dashboard',
			icon: Plus,
			children: [
				{ id: 'new-empty', label: 'Empty', onSelect: () => void create() },
				...presets.map((p) => ({
					id: `new-${p.key}`,
					label: `From ${p.title}`,
					onSelect: () => void create(p)
				}))
			]
		},
		{
			id: 'reset',
			label: 'Reset to preset',
			icon: ArrowCounterClockwise,
			disabled: !doc || presets.length === 0,
			children: presets.map((p) => ({
				id: `reset-${p.key}`,
				label: p.title,
				destructive: {
					title: `Reset to ${p.title}?`,
					description: 'This replaces the cards on this dashboard.',
					confirmLabel: 'Reset'
				},
				onSelect: () => void reset(p)
			}))
		},
		{
			id: 'delete',
			label: 'Delete this dashboard',
			icon: Trash,
			disabled: !doc,
			separatorBefore: true,
			destructive: {
				title: 'Delete this dashboard?',
				description: 'Its cards and layout are removed.',
				confirmLabel: 'Delete'
			},
			onSelect: () => void destroy()
		}
	]);

	const options = $derived(list.map((d) => ({ value: d.id, label: d.name })));
	const active = $derived(doc?.id ?? '');
</script>

<div data-slot="dashboard" class={cn('@container flex flex-col gap-3', className)}>
	{#if loadError}
		<ErrorState message={loadError} />
	{:else if !ready}
		<LoadingState message="Loading dashboard…" class="mt-16" />
	{:else if !doc}
		<EmptyState
			icon={SquaresFour}
			title="No dashboards yet"
			description="Make one from a preset, or start empty and add cards."
		>
			{#snippet action()}
				<Button onclick={() => create()}><Plus /> New dashboard</Button>
			{/snippet}
		</EmptyState>
	{:else}
		<div class="flex flex-wrap items-center gap-2" data-slot="dashboard-toolbar">
			<Segmented
				label="Dashboard"
				{options}
				bind:value={() => active, (id) => void open(id)}
				class="max-w-full overflow-x-auto"
			/>
			<div class="ml-auto flex items-center gap-2">
				<Button
					variant={editing ? 'default' : 'outline'}
					size="sm"
					class="hidden @3xl:inline-flex"
					aria-pressed={editing}
					onclick={() => (editing = !editing)}
				>
					{editing ? 'Done' : 'Arrange'}
				</Button>
				<!-- Phones have no editing: the menu holds only editing actions, so it goes with Arrange. -->
				<div class="hidden @3xl:block [&_button_svg:not([class*='size-'])]:size-7">
					<ActionsDropdown actions={menu} label="Dashboard actions" />
				</div>
			</div>
		</div>

		{#if editing}
			<div class="hidden flex-wrap items-center gap-1.5 @3xl:flex" data-slot="dashboard-palette">
				<span class="text-muted-foreground mr-1 text-xs">Add a card</span>
				{#each catalog as c (c.key)}
					<Button variant="outline" size="xs" title={c.description} onclick={() => add(c)}>
						<Plus /> {c.title}
					</Button>
				{/each}
			</div>
		{/if}

		<DashboardGrid
			{items}
			{components}
			{phoneHeights}
			{constraints}
			{titles}
			cols={COLS}
			{editing}
			onchange={persist}
			onremove={remove}
			onpin={pin}
			ongesture={(active) => (dragging = active)}
		/>
	{/if}
</div>
