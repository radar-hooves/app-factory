import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The test reads the webServer list only; the real Playwright loads cold on each import.
vi.mock('@playwright/test', () => ({
	defineConfig: (config: unknown) => config,
	devices: { 'Desktop Chrome': {} }
}));

const environment = { ...process.env };

// The config publishes into process.env, so each import starts from the runner's own.
function restore(): void {
	for (const name of Object.keys(process.env)) {
		if (name.endsWith('_DEV_BACKEND_TARGET') || name.endsWith('_E2E_BACKEND'))
			delete process.env[name];
	}
}

async function load() {
	vi.resetModules();
	const { default: config } = await import('../playwright.config');
	return [config.webServer ?? []].flat();
}

describe('Playwright web servers', () => {
	beforeEach(restore);
	afterEach(() => {
		restore();
		Object.assign(process.env, environment);
		vi.doUnmock('../tests/e2e/additional-web-servers');
	});

	it('starts the backend, then the frontend, then the app servers', async () => {
		const [backend, frontend, ...rest] = await load();
		expect(rest).toEqual([]);
		expect(backend?.command).toMatch(
			/vite build --config vite\.elements\.config\.ts\) && exec uv run .*e2e_server --port \d+ --uid 'e2e-uid'$/
		);
		expect(backend).toMatchObject({ cwd: '../backend', reuseExistingServer: false });
		expect(frontend).toMatchObject({ port: 5228, reuseExistingServer: false, timeout: 60_000 });
		// The frontend proxies to the port the backend is told to take.
		const port = backend?.command.match(/--port (\d+)/)?.[1];
		expect(Object.values(frontend?.env ?? {})).toContain(`http://127.0.0.1:${port}`);
		// A second load of the config keeps the same backend.
		expect((await load())[0]?.command).toBe(backend?.command);

		vi.doMock('../tests/e2e/additional-web-servers', () => ({
			additionalWebServers: [{ command: 'fake-upstream', port: 9999 }]
		}));
		expect((await load()).at(-1)).toEqual({ command: 'fake-upstream', port: 9999 });
	});

	it('starts no backend where one is named, and uses it', async () => {
		const name = Object.keys((await load())[1]?.env ?? {}).find((key) =>
			key.endsWith('_DEV_BACKEND_TARGET')
		)!;
		restore();
		process.env[name] = 'http://127.0.0.1:9';
		const servers = await load();
		expect(servers).toHaveLength(1);
		expect(Object.values(servers[0]?.env ?? {})).toContain('http://127.0.0.1:9');
	});
});
