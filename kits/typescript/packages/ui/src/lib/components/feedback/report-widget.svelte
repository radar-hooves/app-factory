<script lang="ts" module>
	// In the module script so the instance script's typed state can reference
	// it: svelte2tsx emits a component's instance-script type declarations
	// below its `let`s, so a type both declared and referenced there turns
	// into "used before its declaration".
	type WidgetState = 'idle' | 'submitting' | 'done' | 'error';

	/** What the widget gathers: the factory's body, which `toBody` may reshape. */
	export type FeedbackReport = {
		message: string;
		route: string;
		user_agent: string;
		viewport: { width: number; height: number };
		session_id: string | null;
		screenshot: string | null;
	};
</script>

<script lang="ts">
	import {
		defaults,
		superForm,
		setError,
		type SuperValidated,
		type Infer
	} from 'sveltekit-superforms';
	import { zod4 } from 'sveltekit-superforms/adapters';
	import * as Form from '../ui/form/index.js';
	import { feedbackSchema } from '#lib/schemas/feedback.js';
	import { toPng } from 'html-to-image';
	import Check from '#lib/icons/check.svelte';
	import CircleAlert from '#lib/icons/warning-circle.svelte';
	import LoaderCircle from '#lib/icons/circle-notch.svelte';
	import AppDialog from '../ui/app-dialog/app-dialog.svelte';
	import { Button } from '../ui/button/index.js';
	import { Checkbox } from '../ui/checkbox/index.js';
	import Textarea from '../ui/textarea/textarea.svelte';
	import { shellReport } from '../ui/app-shell/report.svelte.js';
	import { getSessionId } from '#lib/telemetry.js';

	// The feedback widget every household app mounts: the one report dialogue.
	// It draws no trigger of its own. While mounted it registers `open` with the
	// shell, which puts the trigger in the top bar (md and up) and in the phone's
	// drawer, so nothing floats over a page. It is deliberately NOT under
	// components/ui — it is app machinery the layout mounts once (alongside
	// initBrowserTelemetry), not page chrome a route composes from, so it does
	// not sit in the situation→component registry either.

	let {
		/** Where the report POSTs. The app's own route, defaulting to the one every household app serves. */
		endpoint = '/api/feedback',
		/** Who reads a report, as "the <team> team". The app's own name, never an internal one. */
		team = 'support',
		/** Fired with the id the endpoint returned, once, on the success leg. */
		onSubmitted,
		/** Reshapes the report into the body an app's own intake route takes. Default: the report as is. */
		toBody = (report: FeedbackReport): unknown => report,
		/** Reads the reference to show from the route's JSON reply. Default: its `id`. */
		toId = (reply: unknown): string => (reply as { id: string }).id,
		/** The request function; the app's own where its API client stamps every call (View as colleague, workspace). */
		fetch: send
	}: {
		endpoint?: string;
		fetch?: typeof fetch;
		toBody?: (report: FeedbackReport) => unknown;
		toId?: (reply: unknown) => string;
		team?: string;
		onSubmitted?: (id: string) => void;
	} = $props();

	let open = $state(false);
	const reportForm = superForm(defaults(zod4(feedbackSchema)), {
		SPA: true,
		applyAction: false,
		invalidateAll: false,
		validators: zod4(feedbackSchema),
		resetForm: false,
		onUpdate: async ({ form }) => {
			if (form.valid && phase !== 'submitting') await submit(form);
		}
	});
	const { form: reportData, enhance } = reportForm;
	let phase: WidgetState = $state('idle');
	let submittedId: string | null = $state(null);

	const uid = Math.random().toString(36).slice(2, 10);
	const formId = `feedback-form-${uid}`;

	$effect(() => {
		const opener = () => (open = true);
		shellReport.open = opener;
		return () => {
			if (shellReport.open === opener) shellReport.open = null;
		};
	});

	async function submit(form: SuperValidated<Infer<typeof feedbackSchema>>) {
		phase = 'submitting';

		// A screenshot the page cannot produce (canvas-tainted content, a
		// browser without the API) is tolerated silently: the report still
		// sends, with a null image rather than no report at all.
		let screenshot: string | null = null;
		if (form.data.includeScreenshot) {
			screenshot = await toPng(document.body).catch(() => null);
		}

		try {
			const response = await (send ?? fetch)(endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(
					toBody({
						message: form.data.message,
						route: location.pathname,
						user_agent: navigator.userAgent,
						viewport: { width: window.innerWidth, height: window.innerHeight },
						session_id: getSessionId(),
						screenshot
					})
				)
			});

			if (response.status === 422) {
				const body: unknown = await response.json();
				let mapped = false;
				if (
					typeof body === 'object' &&
					body !== null &&
					'detail' in body &&
					Array.isArray(body.detail)
				) {
					for (const issue of body.detail as unknown[]) {
						if (
							typeof issue !== 'object' ||
							issue === null ||
							!('loc' in issue) ||
							!Array.isArray(issue.loc) ||
							!('msg' in issue) ||
							typeof issue.msg !== 'string'
						)
							continue;
						const field = issue.loc.at(-1);
						if (field === 'message') {
							setError(form, 'message', issue.msg);
							mapped = true;
						} else if (field === 'screenshot') {
							setError(form, 'includeScreenshot', issue.msg);
							mapped = true;
						}
					}
				}
				if (mapped) {
					phase = 'idle';
					return;
				}
			}

			if (!response.ok) throw new Error(`the feedback endpoint answered ${response.status}`);

			const id = toId(await response.json());
			submittedId = id;
			phase = 'done';
			onSubmitted?.(id);
		} catch {
			// The draft survives the failure — the message the user typed is
			// the hard half to reproduce, and losing it on a flaky connection
			// would make the retry cost more than the first attempt.
			phase = 'error';
		}
	}

	function reset() {
		// A sent report clears the dialogue for the next one; an abandoned
		// draft is kept, so an accidental close is not lost work.
		if (phase === 'done') {
			$reportData.message = '';
			submittedId = null;
		}
		phase = 'idle';
	}
</script>

<AppDialog
	bind:open
	title="Report a problem"
	subtitle="Describe what happened and the {team} team will take a look."
	size="sm"
	onOpenChange={(next) => !next && reset()}
>
	{#if phase === 'done'}
		<div class="flex flex-col items-start gap-3" data-testid="feedback-done">
			<span class="bg-primary/15 text-primary grid size-8 place-items-center rounded-md">
				<Check class="size-4" />
			</span>
			<p class="font-medium">Thank you — your report was received.</p>
			<p class="text-muted-foreground text-sm">
				Its reference is <span class="text-foreground font-medium" data-testid="feedback-id">
					{submittedId}
				</span>. Quote it if you follow it up.
			</p>
		</div>
	{:else}
		<form id={formId} use:enhance>
			<Form.Field form={reportForm} name="message">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>What happened?</Form.Label>
						<Textarea
							{...props}
							bind:value={$reportData.message}
							placeholder="What did you see, and what did you expect?"
						/>
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>
			<Form.Field form={reportForm} name="includeScreenshot" class="mt-4">
				<Form.Control>
					{#snippet children({ props })}
						<div class="flex items-center gap-2">
							<Checkbox {...props} bind:checked={$reportData.includeScreenshot} />
							<Form.Label>Include a screenshot of this page</Form.Label>
						</div>
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>
			{#if phase === 'error'}
				<p
					class="text-destructive mt-4 flex items-center gap-2 text-sm"
					role="alert"
					data-testid="feedback-error"
				>
					<CircleAlert class="size-4 flex-none" />
					Your report could not be sent. Check your connection and try again.
				</p>
			{/if}
		</form>
	{/if}

	{#snippet footer()}
		{#if phase === 'done'}
			<Button variant="outline" onclick={() => (open = false)}>Close</Button>
		{:else if phase === 'error'}
			<Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
			<Button type="submit" form={formId}>Retry</Button>
		{:else}
			<Button variant="outline" disabled={phase === 'submitting'} onclick={() => (open = false)}>
				Cancel
			</Button>
			<Button type="submit" form={formId} disabled={phase === 'submitting'}>
				{#if phase === 'submitting'}
					<LoaderCircle class="size-4 animate-spin" />
				{/if}
				{phase === 'submitting' ? 'Sending…' : 'Send report'}
			</Button>
		{/if}
	{/snippet}
</AppDialog>
