<script lang="ts" generics="R extends LedgerRow">
	/**
	 * The household ledger: one component for every money list, read the same
	 * way in every module. The consumer brings its rows and the columns it
	 * offers; the ledger owns the look (PocketSmith's: a head card, one card per
	 * period, the group's label on the page ground), the grouping and the
	 * viewer's toggles, which it emits for the consumer to keep.
	 *
	 * It fills its parent's height and scrolls its own rows, so the head card
	 * stays at the top: give it a bounded parent (`flex-1 min-h-0` in a
	 * full-height page). Width picks the layout: a phone's list below 480px, the
	 * wide column widths from 1200px.
	 */
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import type { Attachment } from 'svelte/attachments';
	import { SvelteSet } from 'svelte/reactivity';
	import { DEV } from 'esm-env';
	import ChevronDown from '#lib/icons/caret-down.svelte';
	import ChevronRight from '#lib/icons/caret-right.svelte';
	import Paperclip from '#lib/icons/paperclip.svelte';
	import X from '#lib/icons/x.svelte';
	import Button from '../button/button.svelte';
	import { Checkbox } from '../checkbox/index.js';
	import EmptyState from '../empty-state/empty-state.svelte';
	import StatusBadge from '../status-badge/status-badge.svelte';
	import ListToolbar from '../list-toolbar/list-toolbar.svelte';
	import type { ListAction, ListIconAction } from '../list-toolbar/types.js';
	import HeadCell from './head-cell.svelte';
	import LedgerColumns from './ledger-columns.svelte';
	import {
		CARD,
		CELL,
		END,
		GROUP,
		GROUP_LABEL,
		HEAD,
		HEAD_GROUND,
		RING,
		RING_INSET,
		ROW_HEIGHT,
		ROW_TEXT,
		RULE,
		TAP,
		THROUGH,
		groupSpacing,
		gutterInset,
		listLayout
	} from './look.js';
	import { AU_LOCALE } from '#lib/format.js';
	import { cn } from '#lib/utils.js';
	import {
		LEDGER_PERIODS,
		blocksOf,
		cents,
		fySpan,
		groupRows,
		ledgerDate,
		ledgerItems,
		ledgerMoney,
		periodLabel,
		sortRows,
		windowOf
	} from './ledger.js';
	import type { LedgerDateFormat } from './ledger.js';
	import type {
		LedgerColumn,
		LedgerOpenContext,
		LedgerPeriod,
		LedgerPreferences,
		LedgerRow
	} from './types.js';

	type Id = R['id'];

	let {
		rows,
		columns = [],
		preferences = $bindable(),
		onPreferencesChange,
		preferencesNote,
		fyStart = 7,
		dateFormat = 'short',
		groupTotals = true,
		currency = 'AUD',
		locale = AU_LOCALE,
		noun = ['transaction', 'transactions'],
		title,
		meta,
		actions,
		tools = [],
		action,
		selected = $bindable([]),
		bulkActions,
		open = $bindable(null),
		onOpenChange,
		editor,
		originActions,
		lead,
		leadHead,
		onAttachment,
		empty,
		footer,
		layout = 'auto',
		class: className,
		...restProps
	}: Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
		rows: readonly R[];
		/** The module's columns, in order after the amount. See `LedgerColumn`. */
		columns?: LedgerColumn<R>[];
		/** The viewer's columns and period. Missing fields take the module's defaults. */
		preferences?: Partial<LedgerPreferences>;
		onPreferencesChange?: (next: LedgerPreferences) => void;
		/** The Columns menu's footnote: where the choice is kept. */
		preferencesNote?: string;
		/** The month a financial year starts, 1–12. July by default. */
		fyStart?: number;
		/** How dates read: "30 Jun 2026" (`short`), or the household's "30/06/2026" (`numeric`). */
		dateFormat?: LedgerDateFormat;
		/**
		 * Show each group's net, and in and out. Turn off for rows that are all
		 * `conversion`, whose group totals would read $0.00.
		 */
		groupTotals?: boolean;
		currency?: string;
		/** BCP 47 locale for every figure: amounts, nets and counts. */
		locale?: string;
		/** What a row is called, one and many: a printed layer's "line". */
		noun?: [string, string];
		title?: string;
		/** Beside the title. Defaults to the row count. */
		meta?: string;
		/** The toolbar's own controls, after the Columns menu and before `tools`. */
		actions?: Snippet;
		/** The toolbar's icon actions, each named by its tooltip: export, print. */
		tools?: ListIconAction[];
		/** The toolbar's one labelled action, last: add. */
		action?: ListAction;
		/** The ticked rows' ids. Ticking needs `bulkActions`. */
		selected?: Id[];
		/** What the ticked rows allow, in the bar that replaces the toolbar. */
		bulkActions?: Snippet<[R[]]>;
		/** The row opened in place. Opening needs `editor`. */
		open?: Id | null;
		onOpenChange?: (id: Id | null) => void;
		/** The opened row's content. */
		editor?: Snippet<[R, LedgerOpenContext]>;
		/**
		 * A narrow column of per-row status icons left of the first text column
		 * (a transfer mark, a flag): the module draws each row's icons, each with
		 * its own accessible name. Fixed width, always shown, absent from the
		 * Columns menu, and reported by `LedgerOpenContext.column('lead')`. Not
		 * drawn on a phone.
		 */
		lead?: Snippet<[R]>;
		/** The lead column's head: blank unless given. */
		leadHead?: string;
		/** Under a synthetic row's statement lines: split, join, undo. */
		originActions?: Snippet<[R]>;
		/** Makes the paperclip a button. */
		onAttachment?: (row: R) => void;
		empty?: Snippet;
		/** After the last group, inside the scroll: "Show more". */
		footer?: Snippet;
		layout?: 'auto' | 'phone' | 'narrow' | 'wide';
		class?: string;
	} = $props();

	const BUILT_IN: Record<string, Omit<LedgerColumn<R>, 'key'>> = {
		lead: { label: 'Status', width: '2.5rem' },
		date: { label: 'Date', width: { narrow: '4.25rem', wide: '7rem' }, sort: (r) => r.date.slice(0, 10) },
		title: {
			label: 'Description',
			sort: (r) => r.title,
			width: { narrow: 'minmax(0, 1fr)', wide: 'minmax(16rem, 1.5fr)' }
		},
		amount: {
			label: 'Amount',
			width: { narrow: '7.25rem', wide: '9.5rem' },
			align: 'end',
			sort: (r) => cents(r.amount)
		},
		balance: {
			label: 'Running balance',
			head: 'Balance',
			width: { narrow: '7.5rem', wide: '10rem' },
			align: 'end',
			on: false
		}
	};
	/** Ticking adds a checkbox to the gutter, so it widens to hold the chevron beside it. */
	const GUTTER = '2.5rem';
	const GUTTER_TICKS = '3.5rem';
	/** A gutter with nothing to hold is the card's inset alone: with a cell's own padding, a Card's 1rem. */
	const INSET = '0.5rem';

	// ── Columns: the ledger's own three, the module's, the balance last ──
	const resolved = $derived.by(() => {
		const own = (key: string) => columns.find((c) => c.key === key);
		const fixed = [...(lead && !PHONE ? ['lead'] : []), 'date', 'title', 'amount'].map((key) => ({
			...BUILT_IN[key],
			...own(key),
			key,
			locked: true
		}));
		const module = columns
			.filter((c) => !(c.key in BUILT_IN))
			.map((c) => ({ ...c, locked: false }));
		const balance = own('balance')
			? [{ ...BUILT_IN.balance, ...own('balance'), key: 'balance', locked: false }]
			: [];
		return [...fixed, ...module, ...balance].map((c) => ({
			...c,
			on: c.on ?? true,
			track:
				typeof c.width === 'string'
					? { narrow: c.width, wide: c.width }
					: (c.width ?? { narrow: '6rem', wide: 'minmax(8rem, 1fr)' })
		}));
	});

	const defaults = $derived<LedgerPreferences>({
		columns: resolved
			.filter((c) => !c.locked && (c.on === true || (c.on === 'wide' && WIDE)))
			.map((c) => c.key),
		period: 'month'
	});
	/** What the consumer kept, read field by field: a stale or foreign key falls back. */
	const prefs = $derived.by<LedgerPreferences>(() => {
		const period = preferences?.period;
		const widths = Object.fromEntries(
			Object.entries(preferences?.widths ?? {}).filter(
				([key, px]) => resolved.some((c) => c.key === key) && Number.isFinite(px) && px >= 48
			)
		);
		return {
			columns: preferences?.columns ?? defaults.columns,
			period: period && LEDGER_PERIODS.some((p) => p.value === period) ? period : defaults.period,
			...(Object.keys(widths).length ? { widths } : {})
		};
	});
	/** A column mid-drag: the width follows the pointer here, and is emitted once on release. */
	let drag = $state<{ key: string; px: number } | null>(null);
	function resize(key: string, px: number | null, commit: boolean) {
		if (!commit) {
			drag = px === null ? null : { key, px };
			return;
		}
		drag = null;
		const { [key]: _, ...rest } = prefs.widths ?? {};
		const widths = px === null ? rest : { ...rest, [key]: px };
		const { widths: __, ...base } = prefs;
		setPreferences(Object.keys(widths).length ? { ...base, widths } : base);
	}
	const trackOf = (c: { key: string; track: { narrow: string; wide: string } }) => {
		const px = drag?.key === c.key ? drag.px : prefs.widths?.[c.key];
		return px ? `${px}px` : WIDE ? c.track.wide : c.track.narrow;
	};

	function setPreferences(next: LedgerPreferences) {
		preferences = next;
		onPreferencesChange?.(next);
	}
	const PERIOD_HINT: Record<LedgerPeriod, string> = {
		fy: 'Each financial year sits under its own header, which opens and closes.',
		cy: 'Each calendar year sits under its own header, which opens and closes.',
		month: 'Each month sits under its own header, which opens and closes.',
		week: 'Each week sits under its own header, which opens and closes.',
		day: 'The date heads each day’s rows, so the Date column goes.',
		none: 'One list, newest first, under the column head.'
	};

	// ── Layout ──
	let width = $state(0);
	let listOuter = $state(0);
	let listInner = $state(0);
	const mode = $derived(
		layout !== 'auto' ? layout : listLayout(width)
	);
	const WIDE = $derived(mode === 'wide');
	const PHONE = $derived(mode === 'phone');

	const selectable = $derived(!!bulkActions && !PHONE);
	// ── Sorting: the viewer's own, kept here until a head is clicked again ──
	let sort = $state<{ key: string; dir: 1 | -1 } | null>(null);
	/** What a column sorts by; the running balance depends on the order, so never it. */
	const sorter = (c: { key: string; sort?: LedgerColumn<R>['sort']; text?: LedgerColumn<R>['text'] }) =>
		c.key === 'balance' ? undefined : (c.sort ?? c.text);
	/** Click a head to sort by it, largest or newest first; again to reverse; a third time back to the default order. */
	function sortBy(key: string) {
		sort = sort?.key !== key ? { key, dir: -1 } : sort.dir === -1 ? { key, dir: 1 } : null;
	}
	/** The sort in force: a column the viewer has since unticked no longer sorts. */
	const activeSort = $derived.by(() => {
		const col = sort && resolved.find((c) => c.key === sort!.key);
		return sort && col && sorter(col) && (col.locked || prefs.columns.includes(col.key))
			? sort
			: null;
	});
	/** A sort orders rows inside their period's groups; only `none` is the flat list. */
	const grouped = $derived(prefs.period !== 'none');
	const BY_DAY = $derived(grouped && prefs.period === 'day');

	const shown = $derived(
		resolved.filter(
			(c) => (c.locked || prefs.columns.includes(c.key)) && !(c.key === 'date' && BY_DAY)
		)
	);
	const template = $derived(
		`${selectable ? GUTTER_TICKS : grouped && !BY_DAY ? GUTTER : INSET} ${shown.map(trackOf).join(' ')}`
	);
	/** A column's grid line, the gutter being 1; 0 when it is not shown. */
	const column = (key: string) => {
		const i = shown.findIndex((c) => c.key === key);
		return i < 0 ? 0 : i + 2;
	};
	const cAmount = $derived(column('amount'));
	const afterAmount = $derived(shown.length + 1 - cAmount);
	const balanceColumn = $derived(resolved.find((c) => c.key === 'balance'));
	const balanceOn = $derived(!!balanceColumn && prefs.columns.includes('balance'));

	// ── Groups, newest first ──
	const validStart = $derived(Number.isInteger(fyStart) && fyStart >= 1 && fyStart <= 12);
	const fy = $derived(validStart ? fyStart : 7);
	$effect(() => {
		if (DEV && !validStart)
			console.error(`Ledger: fyStart is a month from 1 to 12, not ${fyStart}; grouping from July.`);
	});
	const groups = $derived.by(() => {
		const by = activeSort && sorter(resolved.find((c) => c.key === activeSort.key)!);
		const base = groupRows(rows, prefs.period, fy);
		if (!activeSort || !by) return base;
		return base.map((g) => ({ key: g.key, rows: sortRows(g.rows, by, activeSort.dir) }));
	});
	/** Closed groups, keyed with their period so a new period starts open. */
	const closed = new SvelteSet<string>();
	const groupId = (key: string) => `${prefs.period}:${key}`;
	/** Synthetic rows opened to their statement lines. */
	const expanded = new SvelteSet<Id>();

	function toggle<T>(set: SvelteSet<T>, value: T) {
		if (set.has(value)) set.delete(value);
		else set.add(value);
	}

	const allOpen = $derived(groups.every((g) => !closed.has(groupId(g.key))));
	/** One control for every group: open them all, or close them all. */
	function toggleAll() {
		const closing = allOpen;
		if (closing && open !== null) setOpen(null);
		for (const g of groups) {
			if (closing) closed.add(groupId(g.key));
			else closed.delete(groupId(g.key));
		}
	}

	/** Closing a group closes the row open in it, and says so. */
	function toggleGroup(g: { key: string; rows: readonly R[] }) {
		const id = groupId(g.key);
		if (!closed.has(id) && open !== null && g.rows.some((r) => r.id === open)) setOpen(null);
		toggle(closed, id);
	}

	// ── Selection and the opened row ──
	const openable = $derived(!!editor);
	const ticked = $derived(new Set<Id>(selected));
	const tickedRows = $derived(groups.flatMap((g) => g.rows).filter((r) => ticked.has(r.id)));
	const inView = $derived(groups.filter((g) => !closed.has(groupId(g.key))).flatMap((g) => g.rows));
	const allTicked = $derived(inView.length > 0 && inView.every((r) => ticked.has(r.id)));
	const someTicked = $derived(!allTicked && inView.some((r) => ticked.has(r.id)));

	// Reassigned rather than mutated: these are the consumer's bound values.
	function tick(ids: Id[], on: boolean) {
		const these = new Set(ids);
		selected = on
			? [...selected, ...ids.filter((id) => !ticked.has(id))]
			: selected.filter((id) => !these.has(id));
		if (on) setOpen(null);
	}

	function setOpen(id: Id | null) {
		if (open === id) return;
		open = id;
		if (id !== null) selected = [];
		onOpenChange?.(id);
	}

	const context: LedgerOpenContext = {
		close: () => setOpen(null),
		get template() {
			return template;
		},
		column
	};

	// ── Windowing: only the rows near the view mount ──
	// Each item's height is measured once it renders and estimated until then;
	// the rows above and below the window stand in as padding, so the scroll
	// bar, the cards and the head keep their true geometry.
	const items = $derived(
		ledgerItems(groups, {
			heads: grouped,
			closed: (key) => closed.has(groupId(key)),
			open: openable ? open : null
		})
	);
	const REM =
		typeof document === 'undefined'
			? 16
			: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	const sizes = new Map<string, number>();
	/** Bumped whenever a measurement lands, so the offsets recompute. */
	let measured = $state(0);
	let rowEstimate = $state(REM * 3.5);
	let headEstimate = $state(REM * 3.125);
	const sizeKey = (key: string) => `${mode}|${grouped ? prefs.period : 'flat'}|${key}`;

	const starts = $derived.by(() => {
		void measured;
		const out = new Float64Array(items.length + 1);
		items.forEach((it, i) => {
			let h = sizes.get(sizeKey(it.key));
			if (it.kind === 'row') h = (h ?? rowEstimate) + (it.first ? 1 : 0) + (it.last ? 1 : 0);
			else if (it.kind === 'head') h ??= it.group === 0 ? REM * 2 : headEstimate;
			else h ??= REM * 6;
			out[i + 1] = out[i]! + h;
		});
		return out;
	});

	let scrollTop = $state(0);
	let viewHeight = $state(0);
	let headHeight = $state(0);
	let rowsEl = $state<HTMLElement>();
	// What scrolls the rows: this box; or, where the page lets a phone's list grow
	// to its rows (styles.css, `overflow: visible`), the page's own scroller. Read
	// at every scroll and resize, never once: the box can mount before its styles.
	$effect(() => {
		const el = rowsEl;
		if (!el) return;
		const phone = PHONE;
		const read = () => {
			let host: HTMLElement | null = el;
			const grown = phone && getComputedStyle(el).overflowY === 'visible';
			if (grown) {
				host = el.parentElement;
				while (host && !/auto|scroll/.test(getComputedStyle(host).overflowY)) host = host.parentElement;
			}
			if (!host) return;
			scrollTop = grown
				? Math.max(0, host.getBoundingClientRect().top - el.getBoundingClientRect().top)
				: host.scrollTop;
			viewHeight = host.clientHeight;
		};
		const onScroll = (e: Event) => {
			const t = e.target;
			if (t instanceof Node && t.contains(el)) read();
		};
		read();
		document.addEventListener('scroll', onScroll, { capture: true, passive: true });
		const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
		watch?.observe(el);
		if (el.parentElement) watch?.observe(el.parentElement);
		return () => {
			document.removeEventListener('scroll', onScroll, { capture: true });
			watch?.disconnect();
		};
	});
	const range = $derived.by(() => {
		const view = viewHeight || (typeof window === 'undefined' ? 800 : window.innerHeight);
		const over = Math.max(400, view / 2);
		const top = scrollTop - (PHONE ? 0 : headHeight) - over;
		return windowOf(starts, top, top + view + 2 * over);
	});
	const first = $derived(range[0]);
	const last = $derived(range[1]);
	const blocks = $derived(blocksOf(items, first, last));
	const padTop = $derived(starts[first] ?? 0);
	const padBottom = $derived(
		Math.max(0, (starts[items.length] ?? 0) - (starts[Math.max(first, last + 1)] ?? 0))
	);

	const observer =
		typeof ResizeObserver === 'undefined'
			? null
			: new ResizeObserver((entries) => {
					let changed = false;
					for (const e of entries) {
						const el = e.target as HTMLElement;
						const key = el.dataset.ledgerSize;
						const h = e.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight;
						if (!key || !h || Math.abs((sizes.get(key) ?? -1) - h) < 0.5) continue;
						sizes.set(key, h);
						changed = true;
						// A plain row (hairline, no lines opened) and a spaced head set the estimates.
						if (el.dataset.estimate === 'row') rowEstimate = h;
						if (el.dataset.estimate === 'head') headEstimate = h;
					}
					if (changed) measured++;
				});
	$effect(() => () => observer?.disconnect());

	/** Measures an item as it renders, under the key its size is kept by. */
	const measure =
		(key: string, estimate?: 'row' | 'head'): Attachment<HTMLElement> =>
		(node) => {
			node.dataset.ledgerSize = sizeKey(key);
			if (estimate) node.dataset.estimate = estimate;
			observer?.observe(node);
			return () => observer?.unobserve(node);
		};

	function totals(rs: R[]) {
		let inn = 0;
		let out = 0;
		for (const r of rs) {
			if (r.conversion) continue;
			const c = cents(r.amount);
			if (c > 0) inn += c;
			else out += c;
		}
		return { net: (inn + out) / 100, inn: inn / 100, out: out / 100 };
	}

	const date = (iso: string, withYear = true) => ledgerDate(iso, withYear, dateFormat);
	const money = (value: number | string) => ledgerMoney(value, currency, locale);
	const number = (n: number) => n.toLocaleString(locale);
	const titleColumn = $derived(resolved.find((c) => c.key === 'title'));
	const count = (n: number) => `${number(n)} ${n === 1 ? noun[0] : noun[1]}`;
	const income = (value: number | string | null | undefined) => cents(value) > 0;
	/** Green for money in; a conversion is neither in nor out, so plain. */
	const isIncome = (r: R) => !r.conversion && income(r.amount);
	const reviewOf = (r: R) => (r.review === true ? 'warning' : r.review || null);
	const balanceText = (r: R) =>
		balanceColumn?.text ? balanceColumn.text(r) : r.balance == null ? '' : money(r.balance);
</script>

{#snippet clip(r: R)}
	{#if onAttachment}
		<button
			type="button"
			class={cn(
				// Positioned, or the row's own button paints over it and takes the tap.
				'text-muted-foreground hover:text-foreground pointer-events-auto relative -m-0.5 ml-1 inline-grid size-5 flex-none place-items-center rounded-sm align-middle',
				'pointer-coarse:after:absolute pointer-coarse:after:-inset-3',
				RING
			)}
			title={r.attachment}
			aria-label="Open {r.attachment}"
			onclick={() => onAttachment(r)}
			data-slot="ledger-attachment"
		>
			<Paperclip class="size-3.5" />
		</button>
	{:else}
		<span
			class="text-muted-foreground pointer-events-auto ml-1.5 inline-grid flex-none place-items-center align-middle"
			title={r.attachment}
			role="img"
			aria-label="Attached: {r.attachment}"
			data-slot="ledger-attachment"
		>
			<Paperclip class="size-3.5" />
		</span>
	{/if}
{/snippet}

{#snippet badge(r: R)}
	{@const on = expanded.has(r.id)}
	<button
		type="button"
		class={cn(
			'text-2xs pointer-events-auto relative inline-flex h-4.5 flex-none items-center gap-1 rounded-sm border pr-1 pl-1.5 font-medium whitespace-nowrap',
			'pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-1.5',
			RING,
			on
				? 'border-border-strong bg-surface-3 text-foreground'
				: 'border-border bg-surface-1 text-muted-foreground'
		)}
		aria-expanded={on}
		title={on ? 'Hide the statement lines it is made of' : 'Show the statement lines it is made of'}
		onclick={() => toggle(expanded, r.id)}
		data-slot="ledger-not-printed"
	>
		Not as printed<ChevronDown class={cn('size-2.5 transition-transform', on && 'rotate-180')} />
	</button>
{/snippet}

{#snippet chip(r: R)}
	{@const status = reviewOf(r)}
	{#if status}
		<span class="flex-none" data-slot="ledger-review">
			<StatusBadge {status} label={r.reviewLabel ?? 'Review'} />
		</span>
	{/if}
{/snippet}

{#snippet cells(r: R)}
	{#each shown as c, i (c.key)}
		{@const style = `grid-column: ${i + 2}; grid-row: 1;`}
		{@const through = openable && THROUGH}
		{#if c.key === 'lead'}
			<span
				class={cn(through, 'flex items-center justify-center gap-1 self-center')}
				{style}
				data-slot="ledger-lead"
			>
				{@render lead?.(r)}
			</span>
		{:else if c.key === 'date'}
			<span class={cn(CELL, through, 'text-muted-foreground self-center tabular-nums')} {style}>
				{date(r.date, WIDE)}
				{#if c.actions}<span class="pointer-events-auto flex flex-none items-center gap-1" data-slot="ledger-actions">{@render c.actions(r)}</span>{/if}
			</span>
		{:else if c.key === 'title'}
			<span
				class={cn(
					through,
					'flex min-w-0 flex-col justify-center gap-0.5 self-center px-2 font-medium'
				)}
				{style}
				data-slot="ledger-title"
			>
				<span class="flex min-w-0 items-center gap-1.5">
					<span class={cn('min-w-0 break-words', !r.attachment && 'line-clamp-2')}>{#if r.attachment}{@const cut = r.title.lastIndexOf(' ') + 1}{r.title.slice(0, cut)}<span class="whitespace-nowrap">{r.title.slice(cut)}{@render clip(r)}</span>{:else}{r.title}{/if}</span>
					{@render chip(r)}
					{#if c.actions}<span class="pointer-events-auto flex flex-none items-center gap-1" data-slot="ledger-actions">{@render c.actions(r)}</span>{/if}
				</span>
				{#if r.note || r.origins}
					<span class="text-muted-foreground flex min-w-0 items-center gap-2 text-xs font-normal">
						{#if r.origins}{@render badge(r)}{/if}
						{#if r.note}<span class="min-w-0 truncate">{r.note}</span>{/if}
					</span>
				{/if}
			</span>
		{:else if c.key === 'amount'}
			<span
				class={cn(
					CELL,
					END,
					through,
					'self-center tabular-nums',
					isIncome(r) && 'text-status-success'
				)}
				{style}
				data-slot="ledger-amount"
			>
				{money(r.amount)}
				{#if c.actions}<span class="pointer-events-auto flex flex-none items-center gap-1" data-slot="ledger-actions">{@render c.actions(r)}</span>{/if}
			</span>
		{:else if c.key === 'balance'}
			<span class={cn(CELL, END, through, 'self-center tabular-nums')} {style}
				>{balanceText(r)}
				{#if c.actions}<span class="pointer-events-auto flex flex-none items-center gap-1" data-slot="ledger-actions">{@render c.actions(r)}</span>{/if}</span
			>
		{:else if c.cell}
			<span class={cn(CELL, through, 'flex items-center self-center')} {style}
				>{@render c.cell(r, c)}
				{#if c.actions}<span class="pointer-events-auto flex flex-none items-center gap-1" data-slot="ledger-actions">{@render c.actions(r)}</span>{/if}</span
			>
		{:else}
			<span class={cn(CELL, through, 'self-center', c.align === 'end' && END)} {style}>
				{c.text?.(r) ?? ''}
				{#if c.actions}<span class="pointer-events-auto flex flex-none items-center gap-1" data-slot="ledger-actions">{@render c.actions(r)}</span>{/if}
			</span>
		{/if}
	{/each}
{/snippet}

{#snippet origins(r: R)}
	{@const og = r.origins}
	{#if og && expanded.has(r.id)}
		<div
			class="bg-surface-1/60 border-border/60 flex flex-col border-t pb-2"
			role="list"
			aria-label="The statement lines it is made of"
			data-slot="ledger-origins"
		>
			{#each og.lines as l, i (i)}
				{#if PHONE}
					<div role="listitem" class="flex items-center gap-3 px-3 py-1.5 text-xs">
						<span class="text-muted-foreground tabular-nums">{date(l.date, false)}</span>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="truncate">{l.description}</span>
							{#if l.source}<span class="text-muted-foreground text-2xs truncate">{l.source}</span
								>{/if}
						</span>
						<span
							class={cn(
								'tabular-nums',
								income(l.amount) ? 'text-status-success' : 'text-muted-foreground'
							)}
						>
							{money(l.amount)}
						</span>
					</div>
				{:else}
					<div role="listitem" class="grid min-h-10 text-xs" style:grid-template-columns={template}>
						{#if column('date')}
							<span
								class={cn(CELL, 'text-muted-foreground self-center tabular-nums')}
								style="grid-column: {column('date')};"
							>
								{date(l.date, WIDE)}
							</span>
						{/if}
						<span
							class="border-border-strong ml-4.5 flex min-w-0 flex-col justify-center gap-px border-l-2 py-1.5 pr-2 pl-2.5"
							style="grid-column: {column('title')} / {cAmount};"
						>
							<span class="truncate" title={l.description}>{l.description}</span>
							{#if l.source}<span class="text-muted-foreground text-2xs truncate">{l.source}</span
								>{/if}
						</span>
						<span
							class={cn(
								CELL,
								END,
								'self-center tabular-nums',
								income(l.amount) ? 'text-status-success' : 'text-muted-foreground'
							)}
							style="grid-column: {cAmount};"
						>
							{money(l.amount)}
						</span>
					</div>
				{/if}
			{/each}
			{#if og.summary || originActions}
				<!-- Under the lines' own text: the indent, the rule and its padding. -->
				<div class="grid pt-1.5" style:grid-template-columns={PHONE ? '1fr' : template}>
					<div
						class={cn(
							'flex min-w-0 items-center gap-2 pr-3',
							PHONE ? 'pl-3' : 'pl-[calc(1.75rem+2px)]'
						)}
						style:grid-column={PHONE ? undefined : `${column('title')} / -1`}
					>
						<span class="text-muted-foreground min-w-0 flex-1 truncate text-xs"
							>{og.summary ?? ''}</span
						>
						{#if originActions}{@render originActions(r)}{/if}
					</div>
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet row(r: R, first: boolean)}
	{@const on = ticked.has(r.id)}
	{@const label = `${r.title}, ${date(r.date)}, ${money(r.amount)}`}
	{#if PHONE}
		{@const two = [BY_DAY ? '' : date(r.date, false), r.note ?? '']
			.filter(Boolean)
			.join(' · ')}
		<div
			class={cn(
				'relative grid items-center gap-x-3 px-3 py-2 text-sm',
				titleColumn?.actions ? 'grid-cols-[minmax(0,1fr)_auto_auto]' : 'grid-cols-[minmax(0,1fr)_auto]',
				!first && RULE,
				openable && 'hover:bg-accent/40'
			)}
			style={ROW_HEIGHT}
			data-slot="ledger-row"
		>
			{#if openable}
				<button
					type="button"
					class={cn('absolute inset-0 cursor-pointer', RING_INSET)}
					aria-label="Open {label}"
					onclick={() => setOpen(r.id)}
				></button>
			{/if}
			<span class="pointer-events-none flex min-w-0 flex-col justify-center gap-0.5">
				<span class="flex min-w-0 items-center gap-1.5">
					<span class={cn('min-w-0 font-medium break-words', !r.attachment && 'line-clamp-2')}>{#if r.attachment}{@const cut = r.title.lastIndexOf(' ') + 1}{r.title.slice(0, cut)}<span class="whitespace-nowrap">{r.title.slice(cut)}{@render clip(r)}</span>{:else}{r.title}{/if}</span>
					{@render chip(r)}
				</span>
				{#if two || r.origins}
					<span class="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
						{#if r.origins}{@render badge(r)}{/if}
						<span class="min-w-0 truncate">{two}</span>
					</span>
				{/if}
			</span>
			{#if titleColumn?.actions}
				<!-- Positioned, or the row's own button paints over it and takes the tap. -->
				<span class={cn('relative flex items-center gap-1', TAP)} data-slot="ledger-actions">{@render titleColumn.actions(r)}</span>
			{/if}
			<span class="pointer-events-none flex flex-col items-end justify-center gap-0.5 tabular-nums">
				<span class={cn(isIncome(r) && 'text-status-success')} data-slot="ledger-amount"
					>{money(r.amount)}</span
				>
				{#if balanceOn && balanceText(r)}<span class="text-muted-foreground text-xs"
						>{balanceText(r)}</span
					>{/if}
			</span>
		</div>
	{:else}
		<div
			class={cn(
				'relative grid items-stretch',
				ROW_TEXT,
				!first && RULE,
				on && 'bg-primary/9',
				openable && !on && 'hover:bg-accent/40'
			)}
			style="grid-template-columns: {template}; {ROW_HEIGHT}"
			data-slot="ledger-row"
		>
			<span class="relative flex items-center justify-center" style="grid-column: 1; grid-row: 1;">
				{#if selectable}
					<Checkbox
						checked={on}
						aria-label="Select {label}"
						onCheckedChange={(v) => tick([r.id], v === true)}
					/>
				{/if}
			</span>
			{#if openable}
				<button
					type="button"
					class={cn('cursor-pointer', RING_INSET)}
					style="grid-column: 2 / -1; grid-row: 1;"
					aria-label="Open {label}"
					onclick={() => setOpen(r.id)}
				></button>
			{/if}
			{@render cells(r)}
		</div>
	{/if}
	{@render origins(r)}
{/snippet}

{#snippet groupHead(g: { key: string; rows: R[] }, gi: number)}
	{@const key = g.key}
	{@const rs = g.rows}
	{@const isOpen = !closed.has(groupId(key))}
	{@const t = totals(rs)}
	{@const single = BY_DAY && rs.length === 1}
	{@const label = periodLabel(
		key,
		prefs.period,
		fy,
		!(mode === 'narrow' && (BY_DAY || prefs.period === 'week')),
		dateFormat
	)}
	{@const span = WIDE && prefs.period === 'fy' ? `${fySpan(key, fy)} · ` : ''}
	{@const metaText = single ? '' : PHONE ? number(rs.length) : span + count(rs.length)}
	{@const net = single || !groupTotals ? '' : money(t.net)}
	{@const netTone = t.net > 0 ? 'text-status-success' : 'text-muted-foreground'}
	{@const klass = cn(
		GROUP,
		'w-full text-left',
		PHONE ? 'flex items-center gap-2 px-0.5' : 'grid items-center px-px'
	)}
	<!-- The spacing is padding, not margin, so the measured height is the height it takes. -->
	<div
		class={groupSpacing(gi)}
		{@attach measure(`h:${key}`, gi > 0 ? 'head' : undefined)}
	>
		<!-- A day heads its rows and does not close; any other period's label opens and closes it. -->
		{#if BY_DAY}
			<div
				class={klass}
				style:grid-template-columns={PHONE ? undefined : template}
				data-slot="ledger-group"
			>
				{@render groupInner(label, metaText, net, netTone, t, isOpen)}
			</div>
		{:else}
			<button
				type="button"
				class={cn(klass, 'cursor-pointer rounded-md', RING)}
				aria-expanded={isOpen}
				onclick={() => toggleGroup(g)}
				style:grid-template-columns={PHONE ? undefined : template}
				data-slot="ledger-group"
			>
				{@render groupInner(label, metaText, net, netTone, t, isOpen)}
			</button>
		{/if}
	</div>
{/snippet}

{#snippet groupInner(
	label: string,
	metaText: string,
	net: string,
	netTone: string,
	t: { inn: number; out: number },
	isOpen: boolean
)}
	{#if PHONE}
		{#if !BY_DAY}<ChevronRight
				class={cn('size-3.5 flex-none transition-transform', isOpen && 'rotate-90')}
			/>{/if}
		<span class={cn(GROUP_LABEL, 'whitespace-nowrap')}>{label}</span>
		<span class="min-w-0 flex-1 truncate">{metaText}</span>
		<span class={cn('tabular-nums', netTone)}>{net}</span>
	{:else}
		<span
			class={cn('grid place-items-center', selectable && 'justify-items-start pl-[5px]')}
			style="grid-column: 1;"
		>
			{#if !BY_DAY}<ChevronRight
					class={cn('size-3.5 transition-transform', isOpen && 'rotate-90')}
				/>{/if}
		</span>
		<span
			class="flex min-w-0 items-baseline gap-3 overflow-hidden px-2 whitespace-nowrap"
			style="grid-column: 2 / {cAmount};"
		>
			<span class={GROUP_LABEL}>{label}</span>
			<span class="min-w-0 truncate">{metaText}</span>
		</span>
		<span class={cn(CELL, END, 'tabular-nums', netTone)} style="grid-column: {cAmount};">{net}</span
		>
		{#if WIDE && afterAmount > 0 && !BY_DAY && groupTotals}
			<span class={CELL} style="grid-column: {cAmount + 1} / -1;">
				In {money(t.inn)} · out {money(t.out)}
			</span>
		{/if}
	{/if}
{/snippet}

<div
	bind:clientWidth={width}
	class={cn('relative flex min-h-0 flex-1 flex-col', className)}
	data-slot="ledger"
	data-layout={mode}
	{...restProps}
>
	{#if selectable && tickedRows.length}
		<div
			role="toolbar"
			aria-label="Act on the ticked rows"
			class="bg-card border-border-strong mx-2 mb-2.5 flex h-11 flex-none items-center gap-2 rounded-lg border pr-3 pl-1"
			style="background: color-mix(in oklch, var(--color-primary) 9%, var(--color-card));"
			data-slot="ledger-bulk"
		>
			<span class="grid size-8 place-items-center">
				<Checkbox checked aria-label="Clear the ticks" onCheckedChange={() => (selected = [])} />
			</span>
			<span class="text-sm font-semibold whitespace-nowrap">{number(tickedRows.length)} ticked</span
			>
			<span class="text-muted-foreground mr-2 text-xs whitespace-nowrap tabular-nums">
				net {money(tickedRows.reduce((s, r) => s + (r.conversion ? 0 : cents(r.amount)), 0) / 100)}
			</span>
			{@render bulkActions?.(tickedRows)}
			<span class="flex-1"></span>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Clear the ticks"
				onclick={() => (selected = [])}
			>
				<X />
			</Button>
		</div>
	{:else}
		<ListToolbar
			{title}
			meta={meta ?? count(rows.length)}
			{tools}
			{action}
			label="This ledger"
			data-slot="ledger-toolbar"
		>
			<LedgerColumns
				offered={resolved.filter((c) => c.key !== 'lead').map((c) => ({ key: c.key, label: c.label, locked: c.locked }))}
				columns={prefs.columns}
				grouping={{
					options: LEDGER_PERIODS,
					value: prefs.period,
					hint: PERIOD_HINT[prefs.period],
					onchange: (period) => setPreferences({ ...prefs, period })
				}}
				name="Columns, balance and grouping"
				note={preferencesNote}
				oncolumns={(columns) => setPreferences({ ...prefs, columns })}
				onreset={() => setPreferences(defaults)}
			/>
			{@render actions?.()}
		</ListToolbar>
	{/if}

	<div
		bind:offsetWidth={listOuter}
		bind:clientWidth={listInner}
		bind:this={rowsEl}
		class="ds-foot-fade relative min-h-0 flex-1 overflow-auto px-2 pb-3 [scrollbar-width:thin]"
		style="scrollbar-gutter: stable; {gutterInset(listOuter, listInner)}"
		data-slot="ledger-rows"
	>
		{#if !PHONE}
			<div class={HEAD_GROUND} bind:offsetHeight={headHeight}>
				<div
					class={HEAD}
					style:grid-template-columns={template}
					data-slot="ledger-head"
				>
					<span class="relative grid place-items-center">
						{#if grouped && !BY_DAY && groups.length}
							<button
								type="button"
								class={cn(
									'text-muted-foreground hover:text-foreground absolute top-1/2 z-10 grid size-4 -translate-y-1/2 cursor-pointer place-items-center rounded-md',
									selectable ? 'left-1' : 'left-1/2 -translate-x-1/2',
									RING
								)}
								aria-label={allOpen ? 'Collapse every group' : 'Expand every group'}
								aria-expanded={allOpen}
								onclick={toggleAll}
								data-slot="ledger-all-groups"
							>
								<ChevronRight class={cn('size-3.5 transition-transform', allOpen && 'rotate-90')} />
							</button>
						{/if}
						{#if selectable}
							<Checkbox
								checked={allTicked}
								indeterminate={someTicked}
								aria-label="Select every {noun[0]} shown"
								onCheckedChange={(v) =>
									tick(
										inView.map((r) => r.id),
										v === true
									)}
							/>
						{/if}
					</span>
					{#each shown as c (c.key)}
						{@const mine = activeSort?.key === c.key ? activeSort : null}
						<HeadCell
							label={c.key === 'lead' ? (leadHead ?? '') : (c.head ?? c.label)}
							name={c.label}
							align={c.align}
							sortable={!!sorter(c)}
							sort={mine ? (mine.dir === -1 ? 'desc' : 'asc') : null}
							onsort={() => sortBy(c.key)}
							owner="ledger"
							onresize={c.key === 'lead' ? undefined : (px, commit) => resize(c.key, px, commit)}
						/>
					{/each}
				</div>
			</div>
		{/if}

		{#if rows.length === 0}
			{#if empty}{@render empty()}{:else}<EmptyState title="No {noun[1]}" />{/if}
		{:else}
			<div
				style:padding-top="{padTop}px"
				style:padding-bottom="{padBottom}px"
				data-slot="ledger-body"
			>
				{#each blocks as block (block.key)}
					{#if block.kind === 'head'}
						{@render groupHead(groups[block.group]!, block.group)}
					{:else if block.kind === 'open'}
						<!-- Room either side says which rows it sits between; the accent edge, that it is being edited. -->
						<div class="py-4" {@attach measure(block.key)}>
							<div
								class="bg-popover border-primary rounded-lg border shadow-md"
								data-slot="ledger-open"
							>
								{@render editor?.(block.row, context)}
							</div>
						</div>
					{:else}
						<!-- A card the window cuts keeps no edge at the cut, which is out of view. -->
						<div
							class={cn(
								CARD,
								block.cutTop && 'rounded-t-none border-t-0',
								block.cutBottom && 'rounded-b-none border-b-0'
							)}
							data-slot="ledger-card"
						>
							{#each block.rows as it (it.key)}
								<div
									{@attach measure(it.key, it.first || expanded.has(it.row.id) ? undefined : 'row')}
								>
									{@render row(it.row, it.first)}
								</div>
							{/each}
						</div>
					{/if}
				{/each}
			</div>
		{/if}
		{@render footer?.()}
	</div>
</div>
