/**
 * A desktop app's self-update, over `tauri-plugin-updater`: check the app's own
 * signed GitHub releases, download, install, relaunch. Toasts (svelte-sonner)
 * tell the person what is on offer; `getUpdaterState()` is what an app's
 * Settings pane reads to show the check. Every window of the app shows the same
 * state, shared over Tauri events. Tauri-only: import it from a desktop app's
 * layout, never from a web app.
 */
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { untrack } from 'svelte';
import { toast } from 'svelte-sonner';

export type UpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'up-to-date' | 'error';

export interface UpdaterState {
	state: UpdateState;
	update: Update | null;
	updateVersion: string | null;
	error: string | null;
}

const updaterState = $state<UpdaterState>({
	state: 'idle',
	update: null,
	updateVersion: null,
	error: null
});

/** How often a running app checks again: it stays up for weeks between launches. */
export const UPDATE_RECHECK_MS = 6 * 60 * 60 * 1000;

const EVENT = 'updater:state';
const self = Math.random().toString(36).slice(2);
let connected = false;
/** This window holds the download. */
let installing = false;

type Message = Omit<UpdaterState, 'update'> & { from: string };

function publish(): void {
	if (!isTauri()) return;
	// Untracked: a caller's $effect must not subscribe to the state and re-check.
	const { state, updateVersion, error } = untrack(() => ({
		state: updaterState.state,
		updateVersion: updaterState.updateVersion,
		error: updaterState.error
	}));
	emit(EVENT, { from: self, state, updateVersion, error } satisfies Message).catch((err) =>
		console.error('Updater state not shared:', err)
	);
}

/** `idle` is a new window asking. An Update handle belongs to its webview and is never sent. */
function receive({ from, state, updateVersion, error }: Message): void {
	if (from === self) return;
	if (state === 'idle') {
		if (updaterState.state !== 'idle') publish();
	} else if (installing) {
		if (state !== updaterState.state) publish();
	} else if (updaterState.state === 'available' && (state === 'checking' || state === 'error')) {
		publish();
	} else {
		Object.assign(updaterState, { state, update: null, updateVersion, error });
	}
}

function connect(): void {
	if (connected || !isTauri()) return;
	connected = true;
	listen<Message>(EVENT, ({ payload }) => receive(payload))
		.then(publish)
		.catch((err) => console.error('Updater state not shared:', err));
}

/** Replace this window's state and tell the others. */
function setState(
	state: UpdateState,
	{ update = null, updateVersion = null, error = null }: Partial<Omit<UpdaterState, 'state'>> = {}
): void {
	Object.assign(updaterState, { state, update, updateVersion, error });
	publish();
}

/** The updater's state, reactive. */
export function getUpdaterState(): UpdaterState {
	connect();
	return updaterState;
}

/** Translate a raw update error into a message a person can act on. */
function describeUpdateError(err: unknown): string {
	const raw = err instanceof Error ? err.message : String(err);
	const lower = raw.toLowerCase();
	if (lower.includes('permission') || lower.includes('privilege') || lower.includes('cancel')) {
		return 'Update requires administrator access. Try again and enter your password when prompted.';
	}
	if (lower.includes('network') || lower.includes('connect') || lower.includes('timed out') || lower.includes('fetch')) {
		return 'Download interrupted. Check your internet connection and try again.';
	}
	if (lower.includes('signature') || lower.includes('verify')) {
		return 'Update signature verification failed. The download may be corrupted. Try again.';
	}
	return `Update failed: ${raw}`;
}

/** Download and install the update on offer, then relaunch. */
export async function downloadAndInstall(): Promise<void> {
	if (installing || updaterState.state === 'downloading') return;
	if (!updaterState.update && updaterState.state !== 'available') return;
	installing = true;
	let { update, updateVersion } = updaterState;
	const toastId = toast.loading('Downloading update...');
	try {
		setState('downloading', { update, updateVersion });
		if (!update) {
			update = await check();
			if (!update) {
				setState('up-to-date');
				toast.dismiss(toastId);
				return;
			}
			updateVersion = update.version;
			setState('downloading', { update, updateVersion });
		}
		let downloaded = 0;
		let total = 0;
		await update.downloadAndInstall((event) => {
			if (event.event === 'Started') {
				total = event.data.contentLength ?? 0;
			} else if (event.event === 'Progress') {
				downloaded += event.data.chunkLength;
				if (total > 0) {
					const pct = Math.min(99, Math.round((downloaded / total) * 100));
					toast.loading(`Downloading update... ${pct}%`, { id: toastId });
				}
			} else if (event.event === 'Finished') {
				toast.success('Update installed. Restarting...', { id: toastId });
			}
		});
		await relaunch();
	} catch (err) {
		const message = describeUpdateError(err);
		setState('error', { update, updateVersion, error: message });
		toast.error('Update failed', {
			id: toastId,
			description: message,
			action: { label: 'Retry', onClick: () => void checkForUpdate() }
		});
	} finally {
		installing = false;
	}
}

/**
 * Check for an update. A found update raises a toast that stays until acted
 * on; a failure raises one unless `quiet`. The outcome is reported to the host
 * process (`tauri-plugin-telemetry`), the one thing allowed to emit telemetry.
 * A failed check keeps any offer already known on offer.
 */
export async function checkForUpdate({ quiet = false }: { quiet?: boolean } = {}): Promise<void> {
	connect();
	// Untracked: a caller's $effect must not subscribe to the state.
	const before = untrack(() => ({
		update: updaterState.update,
		updateVersion: updaterState.updateVersion
	}));
	setState('checking');
	try {
		const update = await check();
		if (update) {
			setState('available', { update, updateVersion: update.version });
			void invoke('plugin:telemetry|report_update_check', { available: true, failed: false });
			toast.info(`Update available: v${update.version}`, {
				description: `Version ${update.version} is ready to install`,
				duration: Infinity,
				action: { label: 'Update Now', onClick: () => void downloadAndInstall() },
				cancel: { label: 'Later', onClick: () => {} }
			});
		} else {
			setState('up-to-date');
			void invoke('plugin:telemetry|report_update_check', { available: false, failed: false });
		}
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Failed to check for updates';
		const { update, updateVersion } = updaterState.state === 'available' ? updaterState : before;
		if (updateVersion) setState('available', { update, updateVersion });
		else setState('error', { error: message });
		console.error('Update check failed:', err);
		void invoke('plugin:telemetry|report_update_check', { available: false, failed: true });
		if (quiet) return;
		toast.error('Failed to check for updates', { description: message });
	}
}

/**
 * Check now, then again every {@link UPDATE_RECHECK_MS} while the app runs, so a
 * release published after launch is still offered. A re-check is skipped while
 * an update is on offer or downloading, and fails quietly: an offline Mac raises
 * no error toast. Returns the function that stops the schedule.
 */
export function startUpdateChecks(): () => void {
	void checkForUpdate({ quiet: true });
	const timer = setInterval(() => {
		if (!['available', 'downloading'].includes(updaterState.state)) {
			void checkForUpdate({ quiet: true });
		}
	}, UPDATE_RECHECK_MS);
	return () => clearInterval(timer);
}
