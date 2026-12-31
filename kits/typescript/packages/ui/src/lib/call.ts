/** The one request the package's pages make to the app's backend. */

const TIMEOUT_MS = 30_000;

export type Reply<T> =
	| { data: T; status: number }
	/** `failure` is one sentence; `error` is what `extractApiError` reads (`errors.ts`). */
	| { failure: string; status: number; error: unknown };

export async function call<T>(
	send: typeof fetch | undefined,
	url: string,
	init: RequestInit = {},
	onunauthorized?: () => void
): Promise<Reply<T>> {
	let response: Response;
	let text: string;
	try {
		response = await (send ?? fetch)(url, {
			...init,
			credentials: 'include',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		text = await response.text();
	} catch (thrown) {
		const late = ['AbortError', 'TimeoutError'].includes((thrown as Error)?.name);
		return {
			status: 0,
			failure: 'The server could not be reached.',
			error: late
				? { error: 'timeout', message: 'The request timed out.' }
				: { error: 'network_error', message: 'Could not reach the API.' }
		};
	}
	const { status, ok } = response;
	if (status === 401) onunauthorized?.();
	let body: { message?: string } | null = null;
	try {
		body = JSON.parse(text);
	} catch {
		// Not JSON: a proxy's page, or nothing.
	}
	if (ok && body !== null) return { status, data: body as T };
	return {
		status,
		failure: body?.message ?? `The server answered ${status}.`,
		error: ok
			? { error: 'invalid_response', message: 'The API sent a reply that could not be read.' }
			: (body ?? text)
	};
}
