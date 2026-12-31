import { render } from '@testing-library/svelte';
import type { ComponentProps } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

import Page from './+page.svelte';

vi.mock('#lib/api/index.js', () => ({
	apiFetch: vi.fn(),
	apiRoot: () => '/v1',
	redirectToAuthentik: vi.fn()
}));
vi.mock('#lib/auth.svelte.js', () => ({ auth: { can: () => true } }));

describe("the package pages' one route", () => {
	it("mounts afresh on each path, with the app's API root", async () => {
		// A function is a component: it runs once per instance.
		const mounted = vi.fn();
		const at = (page: string) =>
			({
				params: { page },
				data: { component: mounted }
			}) as unknown as ComponentProps<typeof Page>;
		const { rerender } = render(Page, at('one'));
		await rerender(at('two'));

		expect(mounted).toHaveBeenCalledTimes(2);
		expect(mounted.mock.calls[0]?.[1].apiRoot).toBe('/v1');
	});
});
