/** An app's `MembersPanel` is drawn with the list, and again as the list changes (self-test only). */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ GET: vi.fn(), DELETE: vi.fn() }));

vi.mock('#lib/api/index.js', () => ({
	api: { GET: fake.GET, DELETE: fake.DELETE },
	describeApiError: vi.fn(),
	toastApiError: vi.fn()
}));
vi.mock('#lib/auth.svelte.js', () => ({
	auth: {
		activeWorkspace: { id: 'w', name: 'Home' },
		activeRole: 'owner',
		user: { id: 'a' },
		refreshWorkspaces: vi.fn()
	}
}));
vi.mock('#lib/settings/app.js', async () => ({
	MembersPanel: (await import('./AppMembers.svelte')).default
}));

import Shell from './Shell.svelte';

const member = (id: string, role: 'owner' | 'member') => ({
	user: { id, username: id, display_name: null },
	role,
	status: 'accepted'
});

it('gives the panel the list, and the new one after a removal', async () => {
	let members = [member('a', 'owner'), member('b', 'member')];
	fake.GET.mockImplementation(async (path: string) => ({
		data: path.endsWith('/members') ? members : []
	}));
	fake.DELETE.mockImplementation(async () => {
		members = members.slice(0, 1);
		return {};
	});
	render(Shell);
	expect(await screen.findByTestId('app-members-panel')).toHaveTextContent('a, b');

	await fireEvent.click(screen.getByTestId('workspace-remove-member'));
	await fireEvent.click(await screen.findByTestId('workspace-remove-confirm'));
	await waitFor(() => expect(screen.getByTestId('app-members-panel').textContent).toBe('a'));
});
