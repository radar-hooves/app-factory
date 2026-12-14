import type { Component } from 'svelte';

// The app's own list: each key an `api/<domain>/dashboards.py` declares with `declare_component`
// maps to the Svelte card that draws it. Pass it to `<Dashboard components={dashboardComponents} ...>`
// from `@poodle64/ui/dashboard`. The backend test `test_dashboard_components.py` fails for a declared
// key that is not written here as a string.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each card takes its own component's config
export const dashboardComponents: Record<string, Component<{ config: any }>> = {};
