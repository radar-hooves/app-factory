/** PageLead: a title (an h2; the shell owns the h1) and a byline, and optional parts stay out when absent. */
import { describe, it, expect } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render, screen } from '@testing-library/svelte';
import PageLead from '#lib/components/ui/page-lead/page-lead.svelte';

describe('PageLead', () => {
	it('renders the title as an h2 and the byline under it', () => {
		render(PageLead, { title: 'Members', byline: 'Who uses this workspace, and since when.' });
		expect(screen.getByRole('heading', { level: 2, name: 'Members' })).toBeInTheDocument();
		expect(screen.getByText('Who uses this workspace, and since when.').tagName).toBe('P');
		expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
	});

	it('draws only the title when nothing else is given', () => {
		const { container } = render(PageLead, { title: 'Members' });
		expect(container.querySelector('[data-slot="page-lead"]')!.children).toHaveLength(1);
	});

	it('draws the icon beside the title, and no slot without one', () => {
		const icon = createRawSnippet(() => ({ render: () => '<svg data-testid="mark"></svg>' }));
		const { container } = render(PageLead, { title: 'Acme Ltd', icon });
		expect(screen.getByTestId('mark').closest('[data-slot="page-lead-icon"]')).not.toBeNull();
		expect(container.querySelector('[data-slot="page-lead-icon"]')!.nextElementSibling!.tagName).toBe('H2');
		render(PageLead, { title: 'Plain' });
		expect(container.querySelectorAll('[data-slot="page-lead-icon"]')).toHaveLength(1);
	});
});
