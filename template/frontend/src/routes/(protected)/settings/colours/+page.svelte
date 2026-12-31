<!--
	The app's colour palette, edited in place: the kit's PaletteEditor over this app's
	own colours (#lib/settings/palette.ts). The palette is the app's, for everyone, so the
	page is the deployment's, under the same admin gate as Application.
-->
<script lang="ts">
	import { page } from '$app/state';
	import PaletteEditor from '@poodle64/ui/palette-editor';
	import { apiFetch, apiRoot, redirectToAuthentik } from '#lib/api/index.js';
	import { appPalette } from '#lib/settings/palette.js';
</script>

<PaletteEditor
	extra={appPalette}
	endpoint={`${apiRoot()}/palette`}
	fetch={apiFetch}
	onunauthorized={() => redirectToAuthentik(page.url.pathname + page.url.search)}
/>
