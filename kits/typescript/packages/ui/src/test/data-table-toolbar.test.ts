import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import DataTableToolbar from '#lib/components/ui/data-table-toolbar/data-table-toolbar.svelte';

describe('DataTableToolbar', () => {
	it('keeps every offered filter selectable', async () => {
		const onSelect = vi.fn();
		render(DataTableToolbar, { props: {
			searchValue: '', onSearch: vi.fn(), chipGroups: [{
				columnId: 'type', activeValue: '0', onSelect,
				chips: Array.from({ length: 20 }, (_, i) => ({
					value: String(i), label: `Manual Account ${i + 1}`, status: 'neutral' as const
				}))
			}]
		} });
		await fireEvent.click(screen.getByRole('button', { name: 'Manual Account 20' }));
		expect(onSelect).toHaveBeenCalledWith('19');
		expect(screen.getByRole('button', { name: 'Manual Account 1' })).toHaveAttribute('aria-pressed', 'true');
	});
});
