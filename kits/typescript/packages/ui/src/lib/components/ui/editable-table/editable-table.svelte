<script lang="ts" generics="T extends Record<string, any>">
	/**
	 * A table of the household's own records, edited in place like a sheet.
	 *
	 * One instance per table: the keys, the clicks, the focus and the right-click
	 * menu are each one delegated handler on the table, never one per row or cell.
	 * A cell is read as text until it is clicked or typed into; then its whole row
	 * becomes editors and saves once, as one call.
	 */
	import { tick } from 'svelte';
	import { ContextActions, type MenuAction } from '#lib/components/ui/action-menu/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { RING_INSET } from '#lib/components/ui/ledger/look.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import CheckIcon from '#lib/icons/check.svelte';
	import DotsThreeIcon from '#lib/icons/dots-three.svelte';
	import { formatCurrency, formatCurrencyFromCents, formatDate, formatNumber } from '#lib/format.js';
	import { cn } from '#lib/utils.js';
	import type { EditableColumn } from './types.js';

	let {
		columns,
		rows,
		rowKey,
		onUpdate,
		onCreate,
		onDelete,
		noun = 'record',
		'data-testid': testId = 'editable-table'
	}: {
		columns: EditableColumn<T>[];
		rows: T[];
		rowKey: (row: T) => string | number;
		/** Saves an edited row: every editable column's value, typed. Reject to return an error to the row. */
		onUpdate?: (row: T, values: Partial<T>) => void | Promise<void>;
		/** Saves the blank row at the foot, and Duplicate. Omit it and the table has neither. */
		onCreate?: (values: Partial<T>) => void | Promise<void>;
		/** Delete, after a confirmation. Omit it and the menu has none. */
		onDelete?: (row: T) => void | Promise<void>;
		/** Singular, for the add row's label and the delete question. */
		noun?: string;
		'data-testid'?: string;
	} = $props();

	const NEW = '\u0000new';
	const idOf = (row: T) => String(rowKey(row));
	const editorClass =
		'dark:bg-input/30 border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-7 w-full min-w-0 rounded-md border px-2 text-sm outline-none focus-visible:ring-2';

	let active = $state<{ r: number; id: string } | null>(null);
	let draft = $state<Record<string, any>>({});
	let pos = $state({ r: 0, c: 0 });
	let errors = $state<Record<string, string>>({});
	let overlay = $state<Record<string, Partial<T>>>({});
	let gone = $state<Record<string, true>>({});
	let adding = $state<{ n: number; values: Partial<T> }[]>([]);
	let menuId = $state<string | null>(null);
	let tableEl = $state<HTMLTableElement | null>(null);
	let seq = 0;

	const visible = $derived(rows.filter((r) => !gone[idOf(r)]));
	const draftR = $derived(visible.length);
	const lastR = $derived(onCreate ? visible.length : visible.length - 1);
	const firstEditable = $derived(columns.findIndex((c) => !c.readonly));
	const canEdit = (r: number) => (r === draftR ? !!onCreate : !!onUpdate);
	const rowAt = (r: number): T | null => (r === draftR ? null : (visible[r] ?? null));
	const merged = (row: T): T => (overlay[idOf(row)] ? { ...row, ...overlay[idOf(row)] } : row);

	// ---- values: display, draft text, parsed back -------------------------------

	function show(col: EditableColumn<T>, row: T): string {
		if (col.display) return col.display(row);
		const v = row[col.key];
		if (v === null || v === undefined || v === '') return '';
		switch (col.type) {
			case 'money':
				return col.cents ? formatCurrencyFromCents(v) : formatCurrency(v);
			case 'number':
				return formatNumber(v, { maxDecimals: 6, fallback: '' });
			case 'date':
				return formatDate(v, { format: 'numeric', fallback: '' });
			case 'select':
				return col.options?.find((o) => String(o.value) === String(v))?.label ?? String(v);
			default:
				return String(v);
		}
	}

	function toDraft(col: EditableColumn<T>, v: unknown): unknown {
		if (col.type === 'checkbox') return !!v;
		if (v === null || v === undefined) return '';
		if (col.type === 'money' && col.cents) return ((v as number) / 100).toFixed(2);
		if (col.type === 'date') return String(v).slice(0, 10);
		return String(v);
	}

	function fromDraft(col: EditableColumn<T>, raw: unknown): { value: unknown } | { error: string } {
		const type = col.type ?? 'text';
		if (type === 'checkbox') return { value: !!raw };
		const s = String(raw ?? '');
		if (type === 'text') return { value: s.trim() };
		if (s.trim() === '') return { value: null };
		if (type === 'date') return { value: s };
		if (type === 'select') return { value: col.options?.find((o) => String(o.value) === s)?.value ?? s };
		const n = Number(s.replace(/[$,\s]/g, ''));
		if (Number.isNaN(n)) return { error: `${col.header} must be a number` };
		return { value: type === 'money' && col.cents ? Math.round(n * 100) : n };
	}

	function collect(): { values: Partial<T>; error: string | null } {
		const values: Record<string, unknown> = {};
		for (const col of columns) {
			if (col.readonly) continue;
			const parsed = fromDraft(col, draft[col.key]);
			if ('error' in parsed) return { values: {}, error: parsed.error };
			if (col.required && (parsed.value === null || parsed.value === '')) {
				return { values: {}, error: `${col.header} is required` };
			}
			values[col.key] = parsed.value;
		}
		return { values: values as Partial<T>, error: null };
	}

	const norm = (x: unknown) => (x === undefined || x === '' ? null : x);
	const changed = (row: T, values: Partial<T>) =>
		Object.keys(values).some((k) => norm(row[k]) !== norm(values[k]));
	const blank = (values: Partial<T>) =>
		Object.values(values).every((v) => v === null || v === '' || v === false || v === undefined);

	// ---- the one editing session ------------------------------------------------

	function focusCell(r: number, c: number) {
		const rowSel = r === draftR ? '[data-draft]' : `[data-r="${r}"]`;
		tableEl?.querySelector<HTMLElement>(`${rowSel}[data-c="${c}"]`)?.focus();
	}

	async function focusEditor(c: number, caretAtEnd = false) {
		await tick();
		const el = tableEl?.querySelector<HTMLElement>(`[data-editor="${c}"]`);
		el?.focus();
		if (el instanceof HTMLInputElement && el.type === 'text') {
			if (caretAtEnd) el.setSelectionRange(el.value.length, el.value.length);
			else el.select();
		}
	}

	/** Opens row `r` for editing with the cursor in column `c`; `seed` is the first key typed (a checkbox: toggle). */
	async function startEdit(r: number, c: number, seed?: string) {
		const col = columns[c];
		if (!col || col.readonly || !canEdit(r)) return;
		const row = rowAt(r);
		const id = row ? idOf(row) : NEW;
		if (active?.id !== id) {
			commit();
			if (active) return;
			active = { r, id };
			draft = Object.fromEntries(
				columns.filter((x) => !x.readonly).map((x) => [x.key, toDraft(x, row ? merged(row)[x.key] : null)])
			);
			delete errors[id];
			if (seed !== undefined) {
				if (col.type === 'checkbox') draft[col.key] = !draft[col.key];
				else if (!col.type || col.type === 'text' || col.type === 'number' || col.type === 'money')
					draft[col.key] = seed;
			}
		}
		pos = { r, c };
		await focusEditor(c, seed !== undefined);
	}

	/** For a page's own Add button (`bind:this`): opens the foot row on its first editable column, focused and in view. A no-op without `onCreate`. */
	export async function startAdd() {
		if (!onCreate || firstEditable < 0) return;
		await startEdit(draftR, firstEditable);
		tableEl?.querySelector('[data-testid="row-draft"]')?.scrollIntoView?.({ block: 'nearest' });
	}

	/** Saves the open row, or drops it when nothing changed. A refused value keeps the row open with its error. */
	function commit() {
		const a = active;
		if (!a) return;
		const row = rowAt(a.r);
		const { values, error } = collect();
		if (error) {
			errors[a.id] = error;
			return;
		}
		const raw = { ...draft };
		delete errors[a.id];
		active = null;
		if (row ? !changed(row, values) : blank(values)) return;
		void save(a.id, row, values, raw);
	}

	function cancel() {
		if (active) delete errors[active.id];
		active = null;
	}

	const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Could not save');

	// Optimistic: the row shows the new values at once; a refusal brings the
	// editors back with what was typed and the reason beneath the row.
	async function save(id: string, row: T | null, values: Partial<T>, raw: Record<string, unknown>) {
		const n = ++seq;
		if (row) overlay[id] = values;
		else adding.push({ n, values });
		try {
			if (row) await onUpdate!(row, values);
			else await onCreate!(values);
		} catch (e) {
			errors[id] = messageOf(e);
			const r = row ? visible.findIndex((x) => idOf(x) === id) : draftR;
			if (!active && r >= 0) {
				active = { r, id };
				draft = raw;
				void focusEditor(firstEditable);
			}
		} finally {
			if (row) delete overlay[id];
			else adding = adding.filter((x) => x.n !== n);
		}
	}

	async function remove(row: T) {
		const id = idOf(row);
		gone[id] = true;
		delete errors[id];
		try {
			await onDelete!(row);
		} catch (e) {
			errors[id] = messageOf(e);
		} finally {
			delete gone[id];
		}
	}

	function valuesOf(row: T): Partial<T> {
		return Object.fromEntries(columns.filter((c) => !c.readonly).map((c) => [c.key, row[c.key]])) as Partial<T>;
	}

	async function duplicate(row: T) {
		const n = ++seq;
		const values = valuesOf(row);
		adding.push({ n, values });
		try {
			await onCreate!(values);
		} catch (e) {
			errors[idOf(row)] = messageOf(e);
		} finally {
			adding = adding.filter((x) => x.n !== n);
		}
	}

	// ---- the right-click menu: one instance, its list read from the row it opened on

	const actions = $derived.by((): MenuAction[] => {
		const r = menuId === null ? -1 : visible.findIndex((x) => idOf(x) === menuId);
		const row = visible[r];
		if (!row) return [];
		return [
			...(onUpdate ? [{ id: 'edit', label: 'Edit', onSelect: () => setTimeout(() => startEdit(r, firstEditable)) }] : []),
			...(onCreate ? [{ id: 'duplicate', label: 'Duplicate', onSelect: () => void duplicate(row) }] : []),
			...(onDelete
				? [
						{
							id: 'delete',
							label: 'Delete',
							separatorBefore: onUpdate || onCreate ? true : undefined,
							destructive: { title: `Delete this ${noun}?`, confirmLabel: 'Delete' },
							onSelect: () => void remove(row)
						}
					]
				: [])
		];
	});

	function markRow(e: Event) {
		menuId = (e.target as Element).closest<HTMLElement>('tr[data-id]')?.dataset.id ?? null;
	}

	function openRowMenu(e: MouseEvent) {
		const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
		e.currentTarget!.dispatchEvent(
			new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left, clientY: b.bottom })
		);
	}

	// ---- keys, clicks, focus: one handler each, on the table ----------------------

	const cellsPerRow = $derived(columns.length);

	/** The cell `dir` steps from (r, c), reading left to right then down; null off either end. */
	function step(r: number, c: number, dir: 1 | -1): [number, number] | null {
		const i = r * cellsPerRow + c + dir;
		const nr = Math.floor(i / cellsPerRow);
		return i < 0 || nr > lastR ? null : [nr, i - nr * cellsPerRow];
	}

	function move(r: number, c: number) {
		focusCell(Math.min(Math.max(r, 0), lastR), Math.min(Math.max(c, 0), cellsPerRow - 1));
	}

	function onKey(e: KeyboardEvent) {
		if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
		const target = e.target as HTMLElement;
		const cell = target.closest<HTMLElement>('[data-cell]');
		if (!cell) return;
		const r = cell.dataset.draft !== undefined ? draftR : Number(cell.dataset.r);
		const c = Number(cell.dataset.c);
		if (target.hasAttribute('data-editor')) editorKey(e, r, c);
		else cellKey(e, r, c);
	}

	function cellKey(e: KeyboardEvent, r: number, c: number) {
		const arrows: Record<string, [number, number]> = {
			ArrowUp: [-1, 0],
			ArrowDown: [1, 0],
			ArrowLeft: [0, -1],
			ArrowRight: [0, 1]
		};
		if (arrows[e.key]) {
			e.preventDefault();
			move(r + arrows[e.key]![0], c + arrows[e.key]![1]);
		} else if (e.key === 'Tab') {
			const next = step(r, c, e.shiftKey ? -1 : 1);
			if (!next) return;
			e.preventDefault();
			focusCell(next[0], next[1]);
		} else if (e.key === 'Enter' || e.key === 'F2') {
			e.preventDefault();
			void startEdit(r, c);
		} else if (e.key === ' ' && columns[c]?.type === 'checkbox') {
			e.preventDefault();
			void startEdit(r, c, '');
		} else if (e.key.length === 1) {
			e.preventDefault();
			void startEdit(r, c, e.key);
		}
	}

	function editorKey(e: KeyboardEvent, r: number, c: number) {
		if (e.key === 'Escape') {
			e.preventDefault();
			focusCell(r, c);
			cancel();
		} else if (e.key === 'Enter') {
			e.preventDefault();
			commit();
			if (!active) focusCell(r, c);
		} else if (e.key === 'Tab') {
			e.preventDefault();
			const dir = e.shiftKey ? -1 : 1;
			let next = c + dir;
			while (columns[next]?.readonly) next += dir;
			if (columns[next]) {
				pos = { r, c: next };
				void focusEditor(next);
				return;
			}
			const to = step(r, c, dir);
			commit();
			if (!active) {
				if (to) focusCell(to[0], to[1]);
				else if (dir === 1) focusCell(r, 0);
				else focusCell(r, c);
			}
		} else if (
			(e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
			['text', 'number', 'money', undefined].includes(columns[c]?.type)
		) {
			e.preventDefault();
			commit();
			if (!active) move(r + (e.key === 'ArrowUp' ? -1 : 1), c);
		}
	}

	function onClick(e: MouseEvent) {
		const target = e.target as HTMLElement;
		const cell = target.closest<HTMLElement>('[data-cell]');
		if (!cell || target.closest('[data-editor]')) return;
		const r = cell.dataset.draft !== undefined ? draftR : Number(cell.dataset.r);
		const c = Number(cell.dataset.c);
		void startEdit(r, c, columns[c]?.type === 'checkbox' ? '' : undefined);
	}

	function onFocusIn(e: FocusEvent) {
		const cell = (e.target as Element).closest<HTMLElement>('[data-cell]');
		if (cell) pos = { r: cell.dataset.draft !== undefined ? draftR : Number(cell.dataset.r), c: Number(cell.dataset.c) };
	}

	// Focus leaving the open row for another element saves it; clicking bare page keeps it open.
	function onFocusOut(e: FocusEvent) {
		const next = e.relatedTarget as Element | null;
		if (!active || !next) return;
		if ((e.target as Element).closest('tr')?.contains(next)) return;
		commit();
	}

	const tabbable = (r: number, c: number) => {
		const at = { r: Math.min(pos.r, lastR), c: pos.c };
		return at.r === r && at.c === c ? 0 : -1;
	};
</script>

{#snippet value(col: EditableColumn<T>, row: T)}
	{#if col.type === 'checkbox'}
		{#if row[col.key]}
			<CheckIcon class="size-4" /><span class="sr-only">Yes</span>
		{:else}
			<span class="sr-only">No</span>
		{/if}
	{:else}
		{show(col, row)}
	{/if}
{/snippet}

{#snippet editor(col: EditableColumn<T>, c: number, id: string)}
	{#if col.type === 'checkbox'}
		<input
			type="checkbox"
			class="accent-primary size-4"
			data-editor={c}
			aria-label={col.header}
			bind:checked={draft[col.key]}
		/>
	{:else if col.type === 'select'}
		<select
			class={editorClass}
			data-editor={c}
			aria-label={col.header}
			aria-invalid={errors[id] ? true : undefined}
			bind:value={draft[col.key]}
		>
			{#if !col.required}<option value=""></option>{/if}
			{#each col.options ?? [] as o (o.value)}
				<option value={String(o.value)}>{o.label}</option>
			{/each}
		</select>
	{:else}
		<input
			type={col.type === 'date' ? 'date' : 'text'}
			inputmode={col.type === 'number' || col.type === 'money' ? 'decimal' : undefined}
			class={cn(editorClass, (col.type === 'number' || col.type === 'money') && 'text-right')}
			data-editor={c}
			aria-label={col.header}
			aria-required={col.required || undefined}
			aria-invalid={errors[id] ? true : undefined}
			placeholder={col.placeholder}
			autocomplete="off"
			bind:value={draft[col.key]}
		/>
	{/if}
{/snippet}

{#snippet cells(row: T | null, r: number, id: string)}
	{#each columns as col, c (col.key)}
		{@const editing = active?.id === id && !col.readonly}
		<Table.Cell
			role="gridcell"
			data-cell
			data-r={row ? r : undefined}
			data-draft={row ? undefined : ''}
			data-c={c}
			tabindex={editing ? -1 : tabbable(r, c)}
			class={cn(
				RING_INSET,
				col.type === 'number' || col.type === 'money' ? 'text-right tabular-nums' : '',
				!col.readonly && canEdit(r) ? 'cursor-text' : '',
				col.class
			)}
		>
			{#if editing}
				{@render editor(col, c, id)}
			{:else if row}
				{@render value(col, merged(row))}
			{:else if c === firstEditable}
				<span class="text-muted-foreground">Add {noun}</span>
			{/if}
		</Table.Cell>
	{/each}
{/snippet}

<ContextActions {actions} disabled={menuId === null}>
	{#snippet child({ props })}
		<div {...props} class="bg-card overflow-hidden rounded-lg border" data-testid={testId}>
			<Table.Root
				bind:ref={tableEl}
				role="grid"
				aria-label={`${noun} table`}
				oncontextmenucapture={markRow}
				onpointerdowncapture={markRow}
				onkeydown={onKey}
				onclick={onClick}
				onfocusin={onFocusIn}
				onfocusout={onFocusOut}
			>
				<Table.Header>
					<Table.Row>
						{#each columns as col (col.key)}
							<Table.Head
								class={cn(col.type === 'number' || col.type === 'money' ? 'text-right' : '', col.class)}
							>
								{col.header}
							</Table.Head>
						{/each}
						{#if onUpdate || onCreate || onDelete}
							<Table.Head class="w-10"><span class="sr-only">Actions</span></Table.Head>
						{/if}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each visible as row, r (idOf(row))}
						{@const id = idOf(row)}
						<Table.Row
							data-id={id}
							data-testid="editable-row"
							aria-busy={overlay[id] ? true : undefined}
							aria-invalid={errors[id] ? true : undefined}
							class={overlay[id] ? 'opacity-60' : ''}
						>
							{@render cells(row, r, id)}
							{#if onUpdate || onCreate || onDelete}
								<Table.Cell class="w-10 p-1 text-right">
									<Button
										variant="ghost"
										size="icon"
										tabindex={-1}
										aria-haspopup="menu"
										aria-label={`${noun} actions`}
										onclick={openRowMenu}
									>
										<DotsThreeIcon />
									</Button>
								</Table.Cell>
							{/if}
						</Table.Row>
						{#if errors[id]}
							<Table.Row class="hover:bg-transparent" data-testid="row-error">
								<Table.Cell colspan={columns.length + 1} class="text-destructive py-1 text-xs" role="alert">
									{errors[id]}
								</Table.Cell>
							</Table.Row>
						{/if}
					{/each}
					{#each adding as a (a.n)}
						<Table.Row class="opacity-60" aria-busy="true" data-testid="row-adding">
							{#each columns as col (col.key)}
								<Table.Cell class={cn(col.type === 'number' || col.type === 'money' ? 'text-right tabular-nums' : '', col.class)}>
									{@render value(col, a.values as T)}
								</Table.Cell>
							{/each}
							<Table.Cell></Table.Cell>
						</Table.Row>
					{/each}
					{#if onCreate}
						<Table.Row class="bg-muted/30" data-testid="row-draft" data-id={undefined}>
							{@render cells(null, draftR, NEW)}
							<Table.Cell></Table.Cell>
						</Table.Row>
						{#if errors[NEW]}
							<Table.Row class="hover:bg-transparent" data-testid="row-error">
								<Table.Cell colspan={columns.length + 1} class="text-destructive py-1 text-xs" role="alert">
									{errors[NEW]}
								</Table.Cell>
							</Table.Row>
						{/if}
					{/if}
				</Table.Body>
			</Table.Root>
		</div>
	{/snippet}
</ContextActions>
