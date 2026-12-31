<!--
	The alerts bell (app-factory docs/design/alerts.md): each account sees its own
	alerts, its entitlements' and, holding admin, the operator's; the server
	decides which. Renders nothing while none is open, nor for an account admitted
	to a chat alone, which the server refuses.

	The factory's frame (#lib/app-frame.svelte) mounts this in AppShell's `actions`
	snippet, the alerts' place in the bar.
-->
<script lang="ts">
	import { AlertBell } from '@poodle64/ui/alerts';
	import { apiFetch, apiRoot } from '#lib/api/index.js';
	import { auth } from '#lib/auth.svelte.js';
</script>

{#if auth.entitlements.some((name) => !name.startsWith('chat-'))}
	<AlertBell endpoint={`${apiRoot()}/alerts`} fetch={apiFetch} />
{/if}
