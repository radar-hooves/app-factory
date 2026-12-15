/** SvelteKit's browser boundary for SPA form tests. Network actions are not supported. */
export const applyAction = async () => {};
export const deserialize = (text: string) => JSON.parse(text);
export function enhance(
	form: HTMLFormElement,
	submit: (input: {
		formElement: HTMLFormElement;
		formData: FormData;
		action: URL;
		controller: AbortController;
		submitter: HTMLElement | null;
		cancel: () => void;
	}) => Promise<unknown>
) {
	const listener = async (event: SubmitEvent) => {
		event.preventDefault();
		let cancelled = false;
		await submit({
			formElement: form,
			formData: new FormData(form),
			action: new URL(form.action || location.href),
			controller: new AbortController(),
			submitter: event.submitter,
			cancel: () => {
				cancelled = true;
			}
		});
		if (!cancelled) throw new Error('This form test requires a real SvelteKit server.');
	};
	form.addEventListener('submit', listener);
	return { destroy: () => form.removeEventListener('submit', listener) };
}
