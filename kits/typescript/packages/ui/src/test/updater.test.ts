/**
 * The updater's contract with the Tauri plugin mocked: what a check reports to
 * the host process, that a launch check is quiet when it fails, that the
 * schedule does not re-check while an update is on offer, and that every window
 * shows the same state. A window is a fresh copy of the module on a shared bus.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { check, invoke, isTauri, emit, listen, toast } = vi.hoisted(() => ({
	check: vi.fn(),
	invoke: vi.fn(() => Promise.resolve()),
	isTauri: vi.fn(() => false),
	emit: vi.fn(),
	listen: vi.fn(),
	toast: Object.assign(vi.fn(), {
		info: vi.fn(),
		error: vi.fn(),
		loading: vi.fn(),
		success: vi.fn(),
		dismiss: vi.fn()
	})
}));
vi.mock('@tauri-apps/plugin-updater', () => ({ check }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri }));
vi.mock('@tauri-apps/api/event', () => ({ emit, listen }));
vi.mock('svelte-sonner', () => ({ toast }));

import { checkForUpdate, getUpdaterState, startUpdateChecks, UPDATE_RECHECK_MS } from '../lib/updater.svelte';

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe('checkForUpdate', () => {
	it('offers an update and reports it to the host process', async () => {
		check.mockResolvedValue({ version: '2026.11.9' });
		await checkForUpdate();
		expect(getUpdaterState().state).toBe('available');
		expect(invoke).toHaveBeenCalledWith('plugin:telemetry|report_update_check', {
			available: true,
			failed: false
		});
		expect(toast.info).toHaveBeenCalledOnce();
	});

	it('reports up to date', async () => {
		check.mockResolvedValue(null);
		await checkForUpdate();
		expect(getUpdaterState().state).toBe('up-to-date');
		expect(toast.info).not.toHaveBeenCalled();
	});

	it('reports a failure without its text, and raises no toast when quiet', async () => {
		check.mockRejectedValue(new Error('offline'));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await checkForUpdate({ quiet: true });
		expect(getUpdaterState().state).toBe('error');
		expect(invoke).toHaveBeenCalledWith('plugin:telemetry|report_update_check', {
			available: false,
			failed: true
		});
		expect(toast.error).not.toHaveBeenCalled();
	});
});

describe('startUpdateChecks', () => {
	it('checks at launch, again each interval, and not while an update is on offer', async () => {
		vi.useFakeTimers();
		check.mockResolvedValue(null);
		const stop = startUpdateChecks();
		expect(check).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(UPDATE_RECHECK_MS);
		expect(check).toHaveBeenCalledTimes(2);
		check.mockResolvedValue({ version: '2026.11.9' });
		await vi.advanceTimersByTimeAsync(UPDATE_RECHECK_MS);
		expect(check).toHaveBeenCalledTimes(3);
		await vi.advanceTimersByTimeAsync(UPDATE_RECHECK_MS);
		expect(check).toHaveBeenCalledTimes(3);
		stop();
	});
});

describe('across windows', () => {
	type Handler = (event: { payload: unknown }) => void;
	const listeners: Handler[] = [];
	let inFlight = 0;
	/** Resolves once every message, and every reply to it, is delivered. */
	async function settle() {
		do await new Promise((resolve) => setTimeout(resolve));
		while (inFlight > 0);
	}

	/** An Update as the plugin returns it. */
	const offer = (downloadAndInstall = vi.fn(() => Promise.resolve())) => ({
		version: '2026.11.9',
		downloadAndInstall
	});

	async function openWindow() {
		vi.resetModules();
		return await import('../lib/updater.svelte');
	}

	/** A main window that has checked, then a Settings window opened after it. */
	async function twoWindows() {
		const main = await openWindow();
		await main.checkForUpdate({ quiet: true });
		await settle();
		const settings = await openWindow();
		settings.getUpdaterState();
		await settle();
		return { main, settings };
	}

	beforeEach(() => {
		listeners.length = 0;
		inFlight = 0;
		check.mockReset();
		isTauri.mockReturnValue(true);
		listen.mockImplementation(async (_name: string, handler: Handler) => {
			listeners.push(handler);
			return () => {};
		});
		// Delivered later, to every window including the sender; capped so a
		// message storm fails instead of hanging.
		emit.mockImplementation(async (_name: string, payload: unknown) => {
			if (emit.mock.calls.length > 50) throw new Error('message storm');
			for (const handler of listeners) {
				inFlight++;
				setTimeout(() => {
					inFlight--;
					handler({ payload: structuredClone(payload) });
				});
			}
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		isTauri.mockReturnValue(false);
		vi.restoreAllMocks();
	});

	it('tells a window opened after the check what is on offer, without another check', async () => {
		check.mockResolvedValue(offer());
		const { main, settings } = await twoWindows();
		expect(settings.getUpdaterState()).toMatchObject({
			state: 'available',
			updateVersion: '2026.11.9',
			update: null
		});
		expect(check).toHaveBeenCalledOnce();
		expect(main.getUpdaterState().update).not.toBeNull();
		expect(listen).toHaveBeenCalledTimes(2);
		expect(emit.mock.calls.length).toBeLessThanOrEqual(5);
	});

	it('keeps the offer in both windows when a check in one fails', async () => {
		check.mockResolvedValue(offer());
		const { main, settings } = await twoWindows();
		check.mockRejectedValue(new Error('offline'));
		await settings.checkForUpdate({ quiet: true });
		await settle();
		for (const window of [main, settings]) {
			expect(window.getUpdaterState()).toMatchObject({
				state: 'available',
				updateVersion: '2026.11.9'
			});
		}
		expect(emit.mock.calls.length).toBeLessThanOrEqual(10);
	});

	it('installs from a window with no handle after one check, and shows it downloading', async () => {
		const held = offer();
		check.mockResolvedValue(held);
		const { main, settings } = await twoWindows();
		let finish = () => {};
		const fetched = offer(vi.fn(() => new Promise<void>((resolve) => (finish = resolve))));
		check.mockClear().mockResolvedValue(fetched);
		const install = settings.downloadAndInstall();
		await settle();
		expect(main.getUpdaterState().state).toBe('downloading');
		await main.downloadAndInstall();
		await settings.downloadAndInstall();
		finish();
		await install;
		expect(check).toHaveBeenCalledOnce();
		expect(fetched.downloadAndInstall).toHaveBeenCalledOnce();
		expect(held.downloadAndInstall).not.toHaveBeenCalled();
		expect(emit.mock.calls.length).toBeLessThanOrEqual(10);
	});

	it('holds its download against a check in another window', async () => {
		let finish = () => {};
		check.mockResolvedValue(offer(vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))));
		const { main, settings } = await twoWindows();
		const install = main.downloadAndInstall();
		await settle();
		check.mockResolvedValue(offer());
		await settings.checkForUpdate({ quiet: true });
		await settle();
		expect(main.getUpdaterState().state).toBe('downloading');
		expect(settings.getUpdaterState().state).toBe('downloading');
		expect(emit.mock.calls.length).toBeLessThanOrEqual(15);
		finish();
		await install;
	});

	it('tells the other window when the install finds nothing', async () => {
		check.mockResolvedValue(offer());
		const { main, settings } = await twoWindows();
		check.mockResolvedValue(null);
		await settings.downloadAndInstall();
		await settle();
		expect(main.getUpdaterState()).toMatchObject({
			state: 'up-to-date',
			updateVersion: null,
			update: null
		});
		expect(settings.getUpdaterState().state).toBe('up-to-date');
		expect(toast.dismiss).toHaveBeenCalledOnce();
	});

	it('tells the other window when the install fails', async () => {
		check.mockResolvedValue(offer(vi.fn(() => Promise.reject(new Error('signature')))));
		const { main, settings } = await twoWindows();
		await main.downloadAndInstall();
		await settle();
		expect(settings.getUpdaterState().state).toBe('error');
		expect(settings.getUpdaterState().error).toContain('signature');
	});

	it('drops an adopted offer when its own pending check finds nothing', async () => {
		check.mockResolvedValue(offer());
		const main = await openWindow();
		await main.checkForUpdate();
		let answer = (_: null) => {};
		check.mockReturnValue(new Promise<null>((resolve) => (answer = resolve)));
		const settings = await openWindow();
		const pending = settings.checkForUpdate();
		await settle();
		expect(settings.getUpdaterState().state).toBe('available');
		answer(null);
		await pending;
		await settle();
		for (const window of [main, settings]) {
			expect(window.getUpdaterState()).toMatchObject({ state: 'up-to-date', updateVersion: null });
		}
	});

	it('keeps an offer adopted while its own check was failing', async () => {
		check.mockResolvedValue(offer());
		const main = await openWindow();
		await main.checkForUpdate();
		let fail = (_: Error) => {};
		check.mockReturnValue(new Promise((_, reject) => (fail = reject)));
		const settings = await openWindow();
		const pending = settings.checkForUpdate({ quiet: true });
		await settle();
		expect(settings.getUpdaterState().state).toBe('available');
		fail(new Error('offline'));
		await pending;
		// Before the other window can answer.
		expect(settings.getUpdaterState()).toMatchObject({
			state: 'available',
			updateVersion: '2026.11.9'
		});
	});

	it('does not make a caller effect depend on the state', async () => {
		check.mockResolvedValue(null);
		const only = await openWindow();
		const { toStore } = await import('svelte/store');
		const stops: (() => void)[] = [];
		// toStore runs its getter inside an effect.
		const unsubscribe = toStore(() => {
			if (stops.length < 10) stops.push(only.startUpdateChecks());
			return stops.length;
		}).subscribe(() => {});
		await settle();
		unsubscribe();
		stops.forEach((stop) => stop());
		// The store itself runs the getter a few times; a tracked read runs it for ever.
		expect(stops.length).toBeLessThan(10);
	});

	it('keeps the offer and its handle when a later check fails', async () => {
		const held = offer();
		check.mockResolvedValue(held);
		const only = await openWindow();
		await only.checkForUpdate();
		const handle = only.getUpdaterState().update;
		check.mockRejectedValue(new Error('offline'));
		await only.checkForUpdate();
		expect(only.getUpdaterState()).toMatchObject({
			state: 'available',
			updateVersion: '2026.11.9',
			error: null
		});
		expect(only.getUpdaterState().update).toBe(handle);
		expect(invoke).toHaveBeenLastCalledWith('plugin:telemetry|report_update_check', {
			available: false,
			failed: true
		});
		expect(toast.error).toHaveBeenCalledOnce();
		expect(toast.info).toHaveBeenCalledOnce();
		await only.downloadAndInstall();
		expect(held.downloadAndInstall).toHaveBeenCalledOnce();
		expect(check).toHaveBeenCalledTimes(2);
	});

	it('offers a failed install again when the next check fails', async () => {
		check.mockResolvedValue(offer(vi.fn(() => Promise.reject(new Error('signature')))));
		const only = await openWindow();
		await only.checkForUpdate();
		await only.downloadAndInstall();
		check.mockRejectedValue(new Error('offline'));
		await only.checkForUpdate({ quiet: true });
		expect(only.getUpdaterState()).toMatchObject({
			state: 'available',
			updateVersion: '2026.11.9',
			error: null
		});
		expect(only.getUpdaterState().update).not.toBeNull();
	});

	it('works on its own when events are refused', async () => {
		listen.mockRejectedValue(new Error('not allowed'));
		emit.mockRejectedValue(new Error('not allowed'));
		check.mockResolvedValue(offer());
		const only = await openWindow();
		await only.checkForUpdate();
		await settle();
		expect(only.getUpdaterState().state).toBe('available');
		expect(console.error).toHaveBeenCalled();
	});

	it('neither listens nor emits outside Tauri', async () => {
		isTauri.mockReturnValue(false);
		check.mockResolvedValue(offer());
		const only = await openWindow();
		only.getUpdaterState();
		await only.checkForUpdate();
		await only.downloadAndInstall();
		expect(listen).not.toHaveBeenCalled();
		expect(emit).not.toHaveBeenCalled();
	});
});
