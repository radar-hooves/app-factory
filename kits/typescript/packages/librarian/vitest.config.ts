import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
	plugins: [svelte()],
	ssr: { noExternal: ['formsnap', 'sveltekit-superforms', 'bits-ui', 'runed', 'svelte-toolbelt'] },
	test: {
		globals: true,
		environment: 'jsdom',
		setupFiles: ['src/test/setup.ts'],
		// A component whose OWN behaviour needs no consuming app to exercise
		// (a conditional render, a derived value) is pinned here; a claim about
		// real layout, CSS or the network stays a consumer's harness.
		passWithNoTests: true,
		include: ['src/**/*.{test,spec}.{js,ts}']
	},
	resolve: {
		conditions: ['browser'],
		alias: {
			'$app/state': resolve(import.meta.dirname, '../ui/src/test/stubs/app-state.ts'),
			'$app/navigation': resolve(import.meta.dirname, '../ui/src/test/stubs/app-navigation.ts'),
			'$app/forms': resolve(import.meta.dirname, '../ui/src/test/stubs/app-forms.ts')
		}
	}
});
